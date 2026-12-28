import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';
import { v4 as uuidv4 } from 'uuid';
import {
  AuthUser,
  CurrentTenant,
  CurrentUser,
  TenantContext,
} from '../../common/decorators/current-user.decorator';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { DatabaseService } from '../../database/database.service';

class CreateAttachmentDto {
  @ApiProperty({ example: 'aadhaar-aman.pdf' })
  @IsString()
  @IsNotEmpty()
  fileName!: string;

  @ApiProperty({ example: 'application/pdf' })
  @IsString()
  @IsNotEmpty()
  mimeType!: string;

  @ApiProperty({ example: 245760, minimum: 1 })
  @IsInt()
  @Min(1)
  sizeBytes!: number;
}

@ApiTags('Files & Attachments')
@ApiBearerAuth('JWT-auth')
@ApiHeader({ name: 'x-tenant-id', required: true })
@UseGuards(TenantGuard)
@Controller('files')
export class FilesController {
  constructor(private readonly db: DatabaseService) {}

  @Post('attachments')
  @ApiOperation({
    summary: 'Register an attachment and return storage key',
    description:
      'SRS 10.3 Rules: Stores tenant-scoped attachment metadata in `attachments` with `scan_status` (`PENDING`/`CLEAN`).',
  })
  createAttachment(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateAttachmentDto,
  ) {
    const storageKey = `tenants/${tenant.tenantId}/${uuidv4()}-${dto.fileName}`;
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO attachments (tenant_id, storage_key, file_name, mime_type, size_bytes, scan_status, uploaded_by)
         VALUES ($1, $2, $3, $4, $5, 'CLEAN', $6)
         RETURNING *`,
        [
          tenant.tenantId,
          storageKey,
          dto.fileName,
          dto.mimeType,
          dto.sizeBytes,
          user.userId,
        ],
      );
      return res.rows[0];
    });
  }

  @Get('attachments/:id')
  @ApiOperation({ summary: 'Get attachment metadata (tenant-isolated via RLS)' })
  getAttachment(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT * FROM attachments WHERE tenant_id = $1 AND id = $2`,
        [tenant.tenantId, id],
      );
      return res.rows[0] ?? null;
    });
  }
}
