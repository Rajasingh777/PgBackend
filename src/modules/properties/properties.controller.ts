import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentTenant,
  TenantContext,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import {
  CreateBedDto,
  CreateBuildingDto,
  CreateFloorDto,
  CreatePropertyDto,
  CreateRoomDto,
} from './dto/properties.dto';
import { PropertiesService } from './properties.service';

@ApiTags('Properties, Buildings, Floors, Rooms & Beds')
@ApiBearerAuth('JWT-auth')
@ApiHeader({
  name: 'x-tenant-id',
  description: 'Organization (Tenant) UUID — enforced via PostgreSQL RLS',
  required: true,
})
@UseGuards(TenantGuard, PermissionsGuard)
@Controller('properties')
export class PropertiesController {
  constructor(private readonly propertiesService: PropertiesService) {}

  @Get()
  @RequirePermissions('property.view')
  @ApiOperation({
    summary: 'List authorized properties in the organization',
    description:
      'Required permission: `property.view`. Scoped to user’s assigned `propertyIds` (or all organization properties for owners / tenant-wide roles).',
  })
  listProperties(@CurrentTenant() tenant: TenantContext) {
    return this.propertiesService.listProperties(tenant);
  }

  @Post()
  @RequirePermissions('property.create')
  @ApiOperation({
    summary: 'Create a property',
    description:
      'Required permission: `property.create`. SRS 4.4 & 8.5 Rules: Enforces active organization subscription and `property_limit`. Property code must be unique within the organization.',
  })
  createProperty(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreatePropertyDto,
  ) {
    return this.propertiesService.createProperty(tenant.tenantId, dto);
  }

  @Get(':propertyId')
  @RequirePermissions('property.view')
  @ApiOperation({
    summary: 'Get property details',
    description:
      'Required permission: `property.view`. Enforces property-level access scope on `:propertyId`.',
  })
  getProperty(
    @CurrentTenant() tenant: TenantContext,
    @Param('propertyId', ParseUUIDPipe) propertyId: string,
  ) {
    return this.propertiesService.getProperty(tenant.tenantId, propertyId);
  }

  @Post(':propertyId/buildings')
  @RequirePermissions('room.create')
  @ApiOperation({
    summary: 'Create a building inside a property',
    description:
      'Required permission: `room.create`. Enforces property scope and composite tenant+property FK.',
  })
  createBuilding(
    @CurrentTenant() tenant: TenantContext,
    @Param('propertyId', ParseUUIDPipe) propertyId: string,
    @Body() dto: CreateBuildingDto,
  ) {
    return this.propertiesService.createBuilding(
      tenant.tenantId,
      propertyId,
      dto,
    );
  }

  @Get(':propertyId/buildings')
  @RequirePermissions('room.view')
  @ApiOperation({
    summary: 'List buildings in a property',
    description: 'Required permission: `room.view`.',
  })
  listBuildings(
    @CurrentTenant() tenant: TenantContext,
    @Param('propertyId', ParseUUIDPipe) propertyId: string,
  ) {
    return this.propertiesService.listBuildings(tenant.tenantId, propertyId);
  }

  @Post(':propertyId/buildings/:buildingId/floors')
  @RequirePermissions('room.create')
  @ApiOperation({
    summary: 'Create a floor inside a building',
    description:
      'Required permission: `room.create`. Enforces unique floor_number per building.',
  })
  createFloor(
    @CurrentTenant() tenant: TenantContext,
    @Param('propertyId', ParseUUIDPipe) propertyId: string,
    @Param('buildingId', ParseUUIDPipe) buildingId: string,
    @Body() dto: CreateFloorDto,
  ) {
    return this.propertiesService.createFloor(
      tenant.tenantId,
      propertyId,
      buildingId,
      dto,
    );
  }

  @Get(':propertyId/buildings/:buildingId/floors')
  @RequirePermissions('room.view')
  @ApiOperation({
    summary: 'List floors in a building',
    description: 'Required permission: `room.view`.',
  })
  listFloors(
    @CurrentTenant() tenant: TenantContext,
    @Param('propertyId', ParseUUIDPipe) propertyId: string,
    @Param('buildingId', ParseUUIDPipe) buildingId: string,
  ) {
    return this.propertiesService.listFloors(
      tenant.tenantId,
      propertyId,
      buildingId,
    );
  }

  @Post(':propertyId/rooms')
  @RequirePermissions('room.create')
  @ApiOperation({
    summary: 'Create a room in a property',
    description:
      'Required permission: `room.create`. Enforces `sharing_capacity` (1..50), `base_rent >= 0`, and unique `room_number` per floor.',
  })
  createRoom(
    @CurrentTenant() tenant: TenantContext,
    @Param('propertyId', ParseUUIDPipe) propertyId: string,
    @Body() dto: CreateRoomDto,
  ) {
    return this.propertiesService.createRoom(tenant.tenantId, propertyId, dto);
  }

  @Get(':propertyId/rooms')
  @RequirePermissions('room.view')
  @ApiOperation({
    summary: 'List rooms in a property',
    description: 'Required permission: `room.view`.',
  })
  listRooms(
    @CurrentTenant() tenant: TenantContext,
    @Param('propertyId', ParseUUIDPipe) propertyId: string,
  ) {
    return this.propertiesService.listRooms(tenant.tenantId, propertyId);
  }

  @Post(':propertyId/rooms/:roomId/beds')
  @RequirePermissions('room.create')
  @ApiOperation({
    summary: 'Create a bed in a room',
    description:
      'Required permission: `room.create`. Enforces BOTH organization subscription `bed_limit` AND PostgreSQL trigger `check_bed_capacity` (cannot exceed room `sharing_capacity`).',
  })
  createBed(
    @CurrentTenant() tenant: TenantContext,
    @Param('propertyId', ParseUUIDPipe) propertyId: string,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body() dto: CreateBedDto,
  ) {
    return this.propertiesService.createBed(
      tenant.tenantId,
      propertyId,
      roomId,
      dto,
    );
  }

  @Get(':propertyId/beds')
  @RequirePermissions('room.view')
  @ApiOperation({
    summary: 'List all beds and occupancy status in a property',
    description:
      'Required permission: `room.view`. Shows live `is_occupied` derived from active `bed_allocations`.',
  })
  listBeds(
    @CurrentTenant() tenant: TenantContext,
    @Param('propertyId', ParseUUIDPipe) propertyId: string,
  ) {
    return this.propertiesService.listBeds(tenant.tenantId, propertyId);
  }
}
