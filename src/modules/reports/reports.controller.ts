import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';
import {
  CurrentTenant,
  TenantContext,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { ReportsService } from './reports.service';

class CreateAnnouncementDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  propertyId?: string;

  @ApiProperty({ example: 'Water Tank Cleaning Tomorrow' })
  @IsString()
  @IsNotEmpty()
  title!: string;

  @ApiProperty({ example: 'Water supply will be paused from 10 AM to 12 PM.' })
  @IsString()
  @IsNotEmpty()
  body!: string;
}

@ApiTags('Reports & Announcements')
@ApiBearerAuth('JWT-auth')
@ApiHeader({
  name: 'x-tenant-id',
  description: 'Organization (Tenant) UUID — enforced via PostgreSQL RLS',
  required: true,
})
@UseGuards(TenantGuard, PermissionsGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('overview')
  @RequirePermissions('dashboard.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({
    summary: 'Organization & Property Analytics Overview',
    description:
      'Required permission: `dashboard.view`. SRS Module 16 Rules: Returns occupancy, revenue collected, outstanding dues, approved expenses, and open complaints scoped to authorized properties.',
  })
  getOverview(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.reportsService.getOverview(tenant, propertyId);
  }

  @Get('announcements')
  @RequirePermissions('dashboard.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({ summary: 'List organization and property announcements' })
  listAnnouncements(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.reportsService.listAnnouncements(tenant, propertyId);
  }

  @Post('announcements')
  @RequirePermissions('property.update')
  @ApiOperation({ summary: 'Publish an announcement' })
  createAnnouncement(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateAnnouncementDto,
  ) {
    return this.reportsService.createAnnouncement(
      tenant,
      dto.title,
      dto.body,
      dto.propertyId,
    );
  }
}
