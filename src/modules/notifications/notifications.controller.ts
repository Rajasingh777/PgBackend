import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Put, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { IsBoolean, IsIn } from 'class-validator';
import {
  AuthUser,
  CurrentTenant,
  CurrentUser,
  TenantContext,
} from '../../common/decorators/current-user.decorator';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { DatabaseService } from '../../database/database.service';

class UpdateNotifPrefDto {
  @ApiProperty({ enum: ['PUSH', 'EMAIL', 'SMS', 'WHATSAPP'] })
  @IsIn(['PUSH', 'EMAIL', 'SMS', 'WHATSAPP'])
  channel!: string;

  @ApiProperty({ example: true })
  @IsBoolean()
  enabled!: boolean;
}

@ApiTags('Notifications')
@ApiBearerAuth('JWT-auth')
@ApiHeader({ name: 'x-tenant-id', required: true })
@UseGuards(TenantGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly db: DatabaseService) {}

  @Get()
  @ApiOperation({ summary: 'List notifications for current user' })
  listMine(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT * FROM notifications WHERE tenant_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT 50`,
        [tenant.tenantId, user.userId],
      );
      return res.rows;
    });
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark a notification as READ' })
  markRead(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `UPDATE notifications SET status = 'READ' WHERE id = $1 AND tenant_id = $2 AND user_id = $3 RETURNING *`,
        [id, tenant.tenantId, user.userId],
      );
      return res.rows[0] ?? null;
    });
  }

  @Put('preferences')
  @ApiOperation({ summary: 'Update notification channel preference & consent' })
  updatePref(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateNotifPrefDto,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO notification_preferences (tenant_id, user_id, channel, enabled, consented_at)
         VALUES ($1, $2, $3, $4, now())
         ON CONFLICT (tenant_id, user_id, channel) DO UPDATE SET enabled = EXCLUDED.enabled, consented_at = now()
         RETURNING *`,
        [tenant.tenantId, user.userId, dto.channel, dto.enabled],
      );
      return res.rows[0];
    });
  }
}
