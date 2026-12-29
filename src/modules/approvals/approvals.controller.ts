import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsNumber, IsString, IsUUID, Min } from 'class-validator';
import {
  AuthUser,
  CurrentTenant,
  CurrentUser,
  TenantContext,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { AuditService } from '../../database/audit.service';
import { DatabaseService } from '../../database/database.service';

class CreateWorkflowDto {
  @ApiProperty({ example: 'EXPENSE' })
  @IsString()
  @IsNotEmpty()
  entityType!: string;

  @ApiProperty({ example: 5000 })
  @IsNumber()
  @Min(0)
  minAmount!: number;
}

class CreateApprovalRequestDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  workflowId!: string;

  @ApiProperty({ example: 'EXPENSE' })
  @IsString()
  @IsNotEmpty()
  entityType!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  entityId!: string;
}

class DecideApprovalDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED'] })
  @IsIn(['APPROVED', 'REJECTED'])
  decision!: 'APPROVED' | 'REJECTED';
}

@ApiTags('Approvals')
@ApiBearerAuth('JWT-auth')
@ApiHeader({ name: 'x-tenant-id', required: true })
@UseGuards(TenantGuard, PermissionsGuard)
@Controller('approvals')
export class ApprovalsController {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  @Get('workflows')
  @RequirePermissions('dashboard.view')
  @ApiOperation({ summary: 'List organization approval workflows' })
  listWorkflows(@CurrentTenant() tenant: TenantContext) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT * FROM approval_workflows WHERE tenant_id = $1 ORDER BY entity_type, min_amount`,
        [tenant.tenantId],
      );
      return res.rows;
    });
  }

  @Post('workflows')
  @RequirePermissions('tenant.settings.update')
  @ApiOperation({ summary: 'Create an approval workflow threshold' })
  createWorkflow(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateWorkflowDto,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO approval_workflows (tenant_id, entity_type, min_amount)
         VALUES ($1, $2, $3) RETURNING *`,
        [tenant.tenantId, dto.entityType, dto.minAmount],
      );
      return res.rows[0];
    });
  }

  @Get('requests')
  @RequirePermissions('dashboard.view')
  @ApiOperation({ summary: 'List approval requests with workflow & requester details' })
  listRequests(@CurrentTenant() tenant: TenantContext) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT ar.*, aw.min_amount, up.full_name AS requested_by_name
         FROM approval_requests ar
         JOIN approval_workflows aw ON aw.id = ar.workflow_id
         LEFT JOIN user_profiles up ON up.user_id = ar.requested_by
         WHERE ar.tenant_id = $1`,
        [tenant.tenantId],
      );
      return res.rows;
    });
  }

  @Post('requests')
  @RequirePermissions('dashboard.view')
  @ApiOperation({ summary: 'Submit an approval request' })
  createRequest(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateApprovalRequestDto,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO approval_requests (tenant_id, workflow_id, entity_type, entity_id, requested_by)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [
          tenant.tenantId,
          dto.workflowId,
          dto.entityType,
          dto.entityId,
          user.userId,
        ],
      );
      return res.rows[0];
    });
  }

  @Patch('requests/:id/decide')
  @RequirePermissions('expense.approve')
  @ApiOperation({ summary: 'Approve or reject an approval request' })
  decide(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecideApprovalDto,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const decisionEntry = JSON.stringify([
        { by: user.userId, decision: dto.decision, at: new Date().toISOString() },
      ]);
      const res = await client.query(
        `UPDATE approval_requests
         SET status = $1, decisions = decisions || $2::jsonb
         WHERE id = $3 AND tenant_id = $4 RETURNING *`,
        [dto.decision, decisionEntry, id, tenant.tenantId],
      );
      if (res.rows[0]) {
        await this.audit.log(client, {
          tenantId: tenant.tenantId,
          actorId: user.userId,
          action: `approval.${dto.decision.toLowerCase()}`,
          resourceType: 'approval_requests',
          resourceId: id,
          newValues: { decision: dto.decision },
        });
      }
      return res.rows[0] ?? null;
    });
  }
}
