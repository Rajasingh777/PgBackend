import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { AuthService } from './auth.service';
import { LoginDto, RefreshTokenDto, RegisterDto } from './dto/auth.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  @ApiOperation({
    summary: 'Register a new user account',
    description:
      'SRS 10.1 Rules: Uses staysphere_auth DB role. Hashes password with Argon2id. Creates user + user_profiles and issues JWT access token + rotating refresh token session.',
  })
  register(@Body() dto: RegisterDto, @Req() req: Request) {
    return this.authService.register(dto, req.ip);
  }

  @Public()
  @Post('login')
  @ApiOperation({
    summary: 'Login with email or phone + password',
    description:
      'SRS 10.1 Rules: Verifies Argon2id hash. Enforces brute-force lockout (5 failed attempts locks account for 15 minutes). Creates a new user_sessions family for refresh token rotation.',
  })
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.authService.login(dto, req.ip);
  }

  @Public()
  @Post('refresh')
  @ApiOperation({
    summary: 'Rotate refresh token and issue new access token',
    description:
      'SRS 10.1 Rules: Single-use refresh token rotation. Reusing an already-revoked refresh token revokes the entire session family.',
  })
  refresh(@Body() dto: RefreshTokenDto, @Req() req: Request) {
    return this.authService.refresh(dto, req.ip);
  }

  @ApiBearerAuth('JWT-auth')
  @Post('logout')
  @ApiOperation({
    summary: 'Revoke refresh token session',
    description: 'SRS 10.1 Rules: Marks the current refresh token session as revoked immediately.',
  })
  logout(@Body() dto: RefreshTokenDto) {
    return this.authService.logout(dto.refreshToken);
  }

  @ApiBearerAuth('JWT-auth')
  @Get('me')
  @ApiOperation({
    summary: 'Get authenticated user profile and memberships',
    description:
      'Returns user profile, active organization memberships (tenant_memberships), and Root Platform Owner status if applicable. Password hash is never exposed.',
  })
  me(@CurrentUser() user: AuthUser) {
    return this.authService.me(user.userId);
  }
}
