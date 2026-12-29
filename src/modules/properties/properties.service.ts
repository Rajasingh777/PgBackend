import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TenantContext } from '../../common/decorators/current-user.decorator';
import { DatabaseService } from '../../database/database.service';
import {
  CreateBedDto,
  CreateBuildingDto,
  CreateFloorDto,
  CreatePropertyDto,
  CreateRoomDto,
  UpdateBedDto,
  UpdatePropertyDto,
  UpdateRoomDto,
} from './dto/properties.dto';

@Injectable()
export class PropertiesService {
  constructor(private readonly db: DatabaseService) {}

  async listProperties(
    tenant: TenantContext,
    filters?: { search?: string; status?: string },
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const search = filters?.search ? `%${filters.search}%` : null;
      const res = await client.query(
        `SELECT id, code, name, property_type, address, city, state, pincode, contact_phone, bed_capacity_limit, status, created_at
         FROM properties
         WHERE tenant_id = $1
           AND deleted_at IS NULL
           AND ($2::uuid[] IS NULL OR id = ANY($2::uuid[]))
           AND ($3::text IS NULL OR status = $3)
           AND ($4::text IS NULL OR name ILIKE $4 OR code ILIKE $4 OR city ILIKE $4)
         ORDER BY created_at DESC`,
        [tenant.tenantId, tenant.propertyIds, filters?.status ?? null, search],
      );
      return res.rows;
    });
  }

  async updateProperty(
    tenantId: string,
    propertyId: string,
    dto: UpdatePropertyDto,
  ) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE properties
         SET name = coalesce($3, name),
             address = coalesce($4, address),
             city = coalesce($5, city),
             state = coalesce($6, state),
             pincode = coalesce($7, pincode),
             contact_phone = coalesce($8, contact_phone),
             status = coalesce($9, status)
         WHERE tenant_id = $1 AND id = $2 AND deleted_at IS NULL
         RETURNING *`,
        [
          tenantId,
          propertyId,
          dto.name ?? null,
          dto.address ?? null,
          dto.city ?? null,
          dto.state ?? null,
          dto.pincode ?? null,
          dto.contactPhone ?? null,
          dto.status ?? null,
        ],
      );
      if (res.rows.length === 0) throw new NotFoundException('Property not found');
      return res.rows[0];
    });
  }

  async archiveProperty(tenantId: string, propertyId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE properties SET status = 'ARCHIVED', deleted_at = now()
         WHERE tenant_id = $1 AND id = $2 AND deleted_at IS NULL
         RETURNING id, status, deleted_at`,
        [tenantId, propertyId],
      );
      if (res.rows.length === 0) throw new NotFoundException('Property not found');
      return res.rows[0];
    });
  }

  async getProperty(tenantId: string, propertyId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT id, code, name, property_type, address, city, state, pincode, contact_phone, bed_capacity_limit, status, created_at
         FROM properties
         WHERE tenant_id = $1 AND id = $2 AND deleted_at IS NULL`,
        [tenantId, propertyId],
      );
      if (res.rows.length === 0) {
        throw new NotFoundException('Property not found');
      }
      return res.rows[0];
    });
  }

  async createProperty(tenantId: string, dto: CreatePropertyDto) {
    return this.db.withTenant(tenantId, async (client) => {
      // Enforce subscription property_limit (SRS 4.4 / 8.5)
      const limitRes = await client.query<{
        limit_value: string | null;
        used: number;
      }>(
        `SELECT pf.limit_value,
                (SELECT count(*)::int FROM properties p WHERE p.tenant_id = $1 AND p.deleted_at IS NULL) AS used
         FROM subscriptions s
         LEFT JOIN plan_features pf ON pf.plan_id = s.plan_id AND pf.feature_key = 'property_limit'
         WHERE s.tenant_id = $1 AND s.status IN ('TRIAL', 'ACTIVE', 'GRACE_PERIOD')
         LIMIT 1`,
        [tenantId],
      );

      const row = limitRes.rows[0];
      if (!row) {
        throw new ForbiddenException(
          'No active organization subscription found',
        );
      }
      if (row.limit_value !== null && row.used >= Number(row.limit_value)) {
        throw new ForbiddenException(
          `Subscription property limit (${row.limit_value}) reached. Upgrade your plan.`,
        );
      }

      const res = await client.query(
        `INSERT INTO properties (tenant_id, code, name, property_type, address, city, state, pincode, contact_phone, bed_capacity_limit)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id, code, name, property_type, address, city, state, pincode, contact_phone, bed_capacity_limit, status, created_at`,
        [
          tenantId,
          dto.code,
          dto.name,
          dto.propertyType,
          dto.address,
          dto.city,
          dto.state,
          dto.pincode,
          dto.contactPhone ?? null,
          dto.bedCapacityLimit ?? null,
        ],
      );
      return res.rows[0];
    });
  }

  async createBuilding(
    tenantId: string,
    propertyId: string,
    dto: CreateBuildingDto,
  ) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO buildings (tenant_id, property_id, name)
         VALUES ($1, $2, $3)
         RETURNING id, property_id, name`,
        [tenantId, propertyId, dto.name],
      );
      return res.rows[0];
    });
  }

  async listBuildings(tenantId: string, propertyId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT id, property_id, name FROM buildings WHERE tenant_id = $1 AND property_id = $2 ORDER BY name`,
        [tenantId, propertyId],
      );
      return res.rows;
    });
  }

  async updateBuilding(
    tenantId: string,
    propertyId: string,
    buildingId: string,
    name: string,
  ) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE buildings SET name = $4 WHERE tenant_id = $1 AND property_id = $2 AND id = $3 RETURNING *`,
        [tenantId, propertyId, buildingId, name],
      );
      if (res.rows.length === 0) throw new NotFoundException('Building not found');
      return res.rows[0];
    });
  }

  async createFloor(
    tenantId: string,
    propertyId: string,
    buildingId: string,
    dto: CreateFloorDto,
  ) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO floors (tenant_id, property_id, building_id, floor_number)
         VALUES ($1, $2, $3, $4)
         RETURNING id, property_id, building_id, floor_number`,
        [tenantId, propertyId, buildingId, dto.floorNumber],
      );
      return res.rows[0];
    });
  }

  async listFloors(tenantId: string, propertyId: string, buildingId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT id, property_id, building_id, floor_number
         FROM floors
         WHERE tenant_id = $1 AND property_id = $2 AND building_id = $3
         ORDER BY floor_number`,
        [tenantId, propertyId, buildingId],
      );
      return res.rows;
    });
  }

  async createRoom(tenantId: string, propertyId: string, dto: CreateRoomDto) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO rooms (tenant_id, property_id, building_id, floor_id, room_number, category, sharing_capacity, base_rent, is_ac, has_attached_bath)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id, property_id, building_id, floor_id, room_number, category, sharing_capacity, base_rent, is_ac, has_attached_bath, status`,
        [
          tenantId,
          propertyId,
          dto.buildingId,
          dto.floorId,
          dto.roomNumber,
          dto.category ?? null,
          dto.sharingCapacity,
          dto.baseRent,
          dto.isAc ?? false,
          dto.hasAttachedBath ?? false,
        ],
      );
      return res.rows[0];
    });
  }

  async listRooms(tenantId: string, propertyId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT r.id, r.property_id, r.building_id, r.floor_id, r.room_number, r.category,
                r.sharing_capacity, r.base_rent, r.is_ac, r.has_attached_bath, r.status,
                b.name AS building_name, f.floor_number
         FROM rooms r
         JOIN buildings b ON b.id = r.building_id
         JOIN floors f ON f.id = r.floor_id
         WHERE r.tenant_id = $1 AND r.property_id = $2
         ORDER BY b.name, f.floor_number, r.room_number`,
        [tenantId, propertyId],
      );
      return res.rows;
    });
  }

  async createBed(
    tenantId: string,
    propertyId: string,
    roomId: string,
    dto: CreateBedDto,
  ) {
    return this.db.withTenant(tenantId, async (client) => {
      // Enforce subscription bed_limit
      const limitRes = await client.query<{
        limit_value: string | null;
        used: number;
      }>(
        `SELECT pf.limit_value,
                (SELECT count(*)::int FROM beds b WHERE b.tenant_id = $1 AND b.status <> 'RETIRED') AS used
         FROM subscriptions s
         LEFT JOIN plan_features pf ON pf.plan_id = s.plan_id AND pf.feature_key = 'bed_limit'
         WHERE s.tenant_id = $1 AND s.status IN ('TRIAL', 'ACTIVE', 'GRACE_PERIOD')
         LIMIT 1`,
        [tenantId],
      );
      const row = limitRes.rows[0];
      if (!row) {
        throw new ForbiddenException(
          'No active organization subscription found',
        );
      }
      if (row.limit_value !== null && row.used >= Number(row.limit_value)) {
        throw new ForbiddenException(
          `Subscription bed limit (${row.limit_value}) reached. Upgrade your plan.`,
        );
      }

      const res = await client.query(
        `INSERT INTO beds (tenant_id, property_id, room_id, bed_number)
         VALUES ($1, $2, $3, $4)
         RETURNING id, property_id, room_id, bed_number, status`,
        [tenantId, propertyId, roomId, dto.bedNumber],
      );
      return res.rows[0];
    });
  }

  async listBeds(tenantId: string, propertyId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT b.id, b.property_id, b.room_id, b.bed_number, b.status,
                r.room_number,
                EXISTS (
                  SELECT 1 FROM bed_allocations ba
                  WHERE ba.bed_id = b.id AND ba.status = 'ACTIVE'
                ) AS is_occupied
         FROM beds b
         JOIN rooms r ON r.id = b.room_id
         WHERE b.tenant_id = $1 AND b.property_id = $2
         ORDER BY r.room_number, b.bed_number`,
        [tenantId, propertyId],
      );
      return res.rows;
    });
  }

  async updateRoom(
    tenantId: string,
    propertyId: string,
    roomId: string,
    dto: UpdateRoomDto,
  ) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE rooms
         SET category = coalesce($4, category),
             base_rent = coalesce($5, base_rent),
             is_ac = coalesce($6, is_ac),
             has_attached_bath = coalesce($7, has_attached_bath),
             status = coalesce($8, status)
         WHERE tenant_id = $1 AND property_id = $2 AND id = $3
         RETURNING *`,
        [
          tenantId,
          propertyId,
          roomId,
          dto.category ?? null,
          dto.baseRent ?? null,
          dto.isAc ?? null,
          dto.hasAttachedBath ?? null,
          dto.status ?? null,
        ],
      );
      if (res.rows.length === 0) throw new NotFoundException('Room not found');
      return res.rows[0];
    });
  }

  async updateBed(
    tenantId: string,
    propertyId: string,
    bedId: string,
    dto: UpdateBedDto,
  ) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE beds SET status = coalesce($4, status)
         WHERE tenant_id = $1 AND property_id = $2 AND id = $3
         RETURNING *`,
        [tenantId, propertyId, bedId, dto.status ?? null],
      );
      if (res.rows.length === 0) throw new NotFoundException('Bed not found');
      return res.rows[0];
    });
  }
}
