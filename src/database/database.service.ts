import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool, PoolClient } from 'pg';

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly pool: Pool;

  constructor(private readonly configService: ConfigService) {
    const useSsl =
      this.configService.get<string>('DATABASE_SSL', 'false') === 'true';
    this.pool = new Pool({
      connectionString: this.configService.getOrThrow<string>('DATABASE_URL'),
      max: process.env.VERCEL ? 5 : 20,
      idleTimeoutMillis: 30000,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    });
  }

  async onModuleInit() {
    const client = await this.pool.connect();
    try {
      await client.query('SELECT 1');
    } finally {
      client.release();
    }
  }

  async onModuleDestroy() {
    await this.pool.end();
  }

  /**
   * Executes callback inside a transaction with `staysphere_auth` role
   * for login, registration, and session token rotation.
   */
  async withAuth<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    return this.runInTransaction(async (client) => {
      await client.query('SET LOCAL ROLE staysphere_auth');
      return fn(client);
    });
  }

  /**
   * Executes callback inside a transaction with `staysphere_app` role
   * and `app.tenant_id` set for strict PostgreSQL Row Level Security.
   */
  async withTenant<T>(
    tenantId: string,
    fn: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    return this.runInTransaction(async (client) => {
      await client.query('SET LOCAL ROLE staysphere_app');
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [
        tenantId,
      ]);
      return fn(client);
    });
  }

  /**
   * Executes callback inside a transaction with `staysphere_platform` role
   * (BYPASSRLS) for Root Platform Owner global operations.
   */
  async withPlatform<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    return this.runInTransaction(async (client) => {
      await client.query('SET LOCAL ROLE staysphere_platform');
      return fn(client);
    });
  }

  private async runInTransaction<T>(
    fn: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
