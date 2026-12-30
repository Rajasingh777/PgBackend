import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { DatabaseService } from '../../database/database.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly db: DatabaseService) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Public minimal health check (no internal details exposed)',
  })
  async check() {
    let ok = true;
    try {
      await this.db.withPlatform(async (client) => {
        await client.query('SELECT 1');
      });
    } catch {
      ok = false;
    }

    return {
      status: ok ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
    };
  }
}
