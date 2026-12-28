import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { DatabaseService } from '../../database/database.service';
import { LoginDto, RefreshTokenDto, RegisterDto } from './dto/auth.dto';
import { JwtPayload } from './jwt.strategy';

@Injectable()
export class AuthService {
  constructor(
    private readonly db: DatabaseService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) { }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async register(dto: RegisterDto, ip?: string) {
    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });

    const user = await this.db.withAuth(async (client) => {
      const existing = await client.query(
        `SELECT id FROM users WHERE email = $1 OR ($2::text IS NOT NULL AND phone = $2)`,
        [dto.email, dto.phone ?? null],
      );
      if (existing.rows.length > 0) {
        throw new ConflictException('Email or phone already registered');
      }

      const res = await client.query<{
        id: string;
        email: string | null;
        phone: string | null;
      }>(
        `INSERT INTO users (email, phone, password_hash, status, email_verified_at)
         VALUES ($1, $2, $3, 'ACTIVE', now())
         RETURNING id, email, phone`,
        [dto.email, dto.phone ?? null, passwordHash],
      );
      const created = res.rows[0];

      await client.query(
        `INSERT INTO user_profiles (user_id, full_name) VALUES ($1, $2)`,
        [created.id, dto.fullName],
      );

      return created;
    });

    return this.issueTokens(user.id, user.email, user.phone, ip);
  }

  async login(dto: LoginDto, ip?: string) {
    const userRow = await this.db.withAuth(async (client) => {
      const res = await client.query<{
        id: string;
        email: string | null;
        phone: string | null;
        password_hash: string | null;
        status: string;
        failed_login_count: number;
        locked_until: Date | null;
      }>(
        `SELECT id, email, phone, password_hash, status, failed_login_count, locked_until
         FROM users
         WHERE email = $1 OR phone = $1`,
        [dto.identifier],
      );

      const user = res.rows[0];
      if (!user || !user.password_hash) {
        throw new UnauthorizedException('Invalid credentials');
      }

      if (user.status === 'DISABLED' || user.status === 'LOCKED') {
        throw new UnauthorizedException(`Account is ${user.status}`);
      }

      if (user.locked_until && new Date(user.locked_until) > new Date()) {
        throw new UnauthorizedException('Account temporarily locked. Try later.');
      }

      const valid = await argon2.verify(user.password_hash, dto.password);
      if (!valid) {
        const nextCount = user.failed_login_count + 1;
        const lockUntil =
          nextCount >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
        await client.query(
          `UPDATE users SET failed_login_count = $1, locked_until = $2 WHERE id = $3`,
          [nextCount, lockUntil, user.id],
        );
        throw new UnauthorizedException('Invalid credentials');
      }

      await client.query(
        `UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = $1`,
        [user.id],
      );

      return user;
    });

    return this.issueTokens(userRow.id, userRow.email, userRow.phone, ip);
  }

  async refresh(dto: RefreshTokenDto, ip?: string) {
    let decoded: { sub: string; familyId: string };
    try {
      decoded = await this.jwtService.verifyAsync(dto.refreshToken, {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const tokenHash = this.hashToken(dto.refreshToken);

    const sessionUser = await this.db.withAuth(async (client) => {
      const sessRes = await client.query<{
        id: string;
        user_id: string;
        family_id: string;
        revoked_at: Date | null;
        expires_at: Date;
      }>(
        `SELECT id, user_id, family_id, revoked_at, expires_at
         FROM user_sessions
         WHERE refresh_token_hash = $1`,
        [tokenHash],
      );

      const session = sessRes.rows[0];
      if (!session) {
        throw new UnauthorizedException('Session not found');
      }

      // Refresh token reuse detection -> revoke entire family
      if (session.revoked_at !== null) {
        await client.query(
          `UPDATE user_sessions SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL`,
          [session.family_id],
        );
        throw new UnauthorizedException('Refresh token reuse detected');
      }

      if (new Date(session.expires_at) < new Date()) {
        throw new UnauthorizedException('Refresh token expired');
      }

      await client.query(
        `UPDATE user_sessions SET revoked_at = now() WHERE id = $1`,
        [session.id],
      );

      const userRes = await client.query<{
        id: string;
        email: string | null;
        phone: string | null;
      }>(`SELECT id, email, phone FROM users WHERE id = $1`, [
        session.user_id,
      ]);

      return { user: userRes.rows[0], familyId: session.family_id };
    });

    return this.issueTokens(
      sessionUser.user.id,
      sessionUser.user.email,
      sessionUser.user.phone,
      ip,
      sessionUser.familyId,
    );
  }

  async logout(refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);
    await this.db.withAuth(async (client) => {
      await client.query(
        `UPDATE user_sessions SET revoked_at = now() WHERE refresh_token_hash = $1 AND revoked_at IS NULL`,
        [tokenHash],
      );
    });
    return { loggedOut: true };
  }

  async me(userId: string) {
    const profile = await this.db.withAuth(async (client) => {
      const userRes = await client.query(
        `SELECT u.id, u.email, u.phone, u.status, p.full_name, p.avatar_key
         FROM users u
         LEFT JOIN user_profiles p ON p.user_id = u.id
         WHERE u.id = $1`,
        [userId],
      );
      const memberships = await client.query(
        `SELECT tenant_id, is_owner, status FROM tenant_memberships WHERE user_id = $1 AND status = 'ACTIVE'`,
        [userId],
      );
      return {
        user: userRes.rows[0] ?? null,
        memberships: memberships.rows,
      };
    });

    const platform = await this.db.withPlatform(async (client) => {
      const res = await client.query(
        `SELECT id, is_root, status FROM platform_users WHERE user_id = $1 AND status = 'ACTIVE'`,
        [userId],
      );
      return res.rows[0] ?? null;
    });

    return {
      ...profile,
      platformUser: platform,
    };
  }

  private async issueTokens(
    userId: string,
    email: string | null,
    phone: string | null,
    ip?: string,
    existingFamilyId?: string,
  ) {
    const platformInfo = await this.db.withPlatform(async (client) => {
      const res = await client.query<{ id: string; is_root: boolean }>(
        `SELECT id, is_root FROM platform_users WHERE user_id = $1 AND status = 'ACTIVE'`,
        [userId],
      );
      return res.rows[0] ?? null;
    });

    const payload: JwtPayload = {
      sub: userId,
      email,
      phone,
      isPlatformUser: Boolean(platformInfo),
      platformUserId: platformInfo?.id,
      isRoot: platformInfo?.is_root,
    };

    const familyId = existingFamilyId ?? uuidv4();
    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: this.configService.get<string>('JWT_ACCESS_EXPIRES_IN', '15m'),
    });

    const refreshToken = await this.jwtService.signAsync(
      { sub: userId, familyId, jti: uuidv4() },
      {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
        expiresIn: this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '7d'),
      },
    );

    const refreshHash = this.hashToken(refreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await this.db.withAuth(async (client) => {
      await client.query(
        `INSERT INTO user_sessions (user_id, family_id, refresh_token_hash, ip, expires_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [userId, familyId, refreshHash, ip ?? null, expiresAt],
      );
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: userId,
        email,
        phone,
        isPlatformUser: payload.isPlatformUser,
        isRoot: payload.isRoot ?? false,
      },
    };
  }
}
