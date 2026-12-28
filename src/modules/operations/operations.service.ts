import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/decorators/current-user.decorator';
import { DatabaseService } from '../../database/database.service';
import {
  CreateAssetDto,
  CreateAssetRepairDto,
  CreateComplaintDto,
  CreateElectricityRateDto,
  CreateEmployeeDto,
  CreateGatePassDto,
  CreateHousekeepingTaskDto,
  CreateKitchenItemDto,
  CreateLaundryRequestDto,
  CreateLeaveRequestDto,
  CreateMessMenuDto,
  CreateMeterReadingDto,
  CreateStockTxnDto,
  CreateUtilityMeterDto,
  LogVisitorDto,
  MarkAttendanceDto,
  UpdateComplaintStatusDto,
  UpdateGatePassStatusDto,
} from './dto/operations.dto';

@Injectable()
export class OperationsService {
  constructor(private readonly db: DatabaseService) {}

  private assertPropertyScope(tenant: TenantContext, propertyId: string) {
    if (
      tenant.propertyIds !== null &&
      !tenant.propertyIds.includes(propertyId)
    ) {
      throw new ForbiddenException('You do not have access to this property');
    }
  }

  // ---- Complaints ----
  async listComplaints(tenant: TenantContext, propertyId?: string) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT * FROM complaints
         WHERE tenant_id = $1
           AND ($2::uuid IS NULL OR property_id = $2)
           AND ($3::uuid[] IS NULL OR property_id = ANY($3::uuid[]))
         ORDER BY created_at DESC`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds],
      );
      return res.rows;
    });
  }

  async createComplaint(tenant: TenantContext, dto: CreateComplaintDto) {
    this.assertPropertyScope(tenant, dto.propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO complaints (tenant_id, property_id, resident_id, room_id, category, title, description, priority)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.residentId ?? null,
          dto.roomId ?? null,
          dto.category,
          dto.title,
          dto.description ?? null,
          dto.priority ?? 'MEDIUM',
        ],
      );
      return res.rows[0];
    });
  }

  async updateComplaintStatus(
    tenant: TenantContext,
    complaintId: string,
    actorId: string,
    dto: UpdateComplaintStatusDto,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const cur = await client.query<{ property_id: string; status: string }>(
        `SELECT property_id, status FROM complaints WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
        [complaintId, tenant.tenantId],
      );
      if (cur.rows.length === 0) {
        throw new NotFoundException('Complaint not found');
      }
      this.assertPropertyScope(tenant, cur.rows[0].property_id);

      const updated = await client.query(
        `UPDATE complaints SET status = $1 WHERE id = $2 RETURNING *`,
        [dto.status, complaintId],
      );

      await client.query(
        `INSERT INTO complaint_comments (tenant_id, complaint_id, author_id, old_status, new_status, body)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          tenant.tenantId,
          complaintId,
          actorId,
          cur.rows[0].status,
          dto.status,
          dto.comment,
        ],
      );
      return updated.rows[0];
    });
  }

  // ---- Gate Passes & Visitors ----
  async createGatePass(tenant: TenantContext, dto: CreateGatePassDto) {
    this.assertPropertyScope(tenant, dto.propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO gate_passes (tenant_id, property_id, resident_id, reason, exit_at, expected_return_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.residentId,
          dto.reason,
          dto.exitAt,
          dto.expectedReturnAt,
        ],
      );
      return res.rows[0];
    });
  }

  async updateGatePassStatus(
    tenant: TenantContext,
    gatePassId: string,
    actorId: string,
    dto: UpdateGatePassStatusDto,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `UPDATE gate_passes
         SET status = $1,
             approved_by = CASE WHEN $1 IN ('APPROVED','REJECTED') THEN $2 ELSE approved_by END,
             verified_by = CASE WHEN $1 IN ('EXITED','RETURNED') THEN $2 ELSE verified_by END,
             returned_at = CASE WHEN $1 = 'RETURNED' THEN now() ELSE returned_at END
         WHERE id = $3 AND tenant_id = $4
         RETURNING *`,
        [dto.status, actorId, gatePassId, tenant.tenantId],
      );
      if (res.rows.length === 0) {
        throw new NotFoundException('Gate pass not found');
      }
      return res.rows[0];
    });
  }

  async logVisitor(
    tenant: TenantContext,
    actorId: string,
    dto: LogVisitorDto,
  ) {
    this.assertPropertyScope(tenant, dto.propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const visRes = await client.query<{ id: string }>(
        `INSERT INTO visitors (tenant_id, name, phone) VALUES ($1, $2, $3) RETURNING id`,
        [tenant.tenantId, dto.visitorName, dto.visitorPhone ?? null],
      );
      const res = await client.query(
        `INSERT INTO visitor_logs (tenant_id, property_id, visitor_id, resident_id, purpose, entry_at, verified_by)
         VALUES ($1, $2, $3, $4, $5, now(), $6)
         RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          visRes.rows[0].id,
          dto.residentId,
          dto.purpose ?? null,
          actorId,
        ],
      );
      return res.rows[0];
    });
  }

  // ---- Assets ----
  async createAsset(tenant: TenantContext, dto: CreateAssetDto) {
    this.assertPropertyScope(tenant, dto.propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      let cat = await client.query<{ id: string }>(
        `SELECT id FROM asset_categories WHERE tenant_id = $1 AND name = $2`,
        [tenant.tenantId, dto.categoryName],
      );
      if (cat.rows.length === 0) {
        cat = await client.query<{ id: string }>(
          `INSERT INTO asset_categories (tenant_id, name) VALUES ($1, $2) RETURNING id`,
          [tenant.tenantId, dto.categoryName],
        );
      }

      const res = await client.query(
        `INSERT INTO assets (tenant_id, property_id, room_id, category_id, asset_code, name, purchase_cost)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.roomId ?? null,
          cat.rows[0].id,
          dto.assetCode,
          dto.name,
          dto.purchaseCost ?? null,
        ],
      );
      return res.rows[0];
    });
  }

  async listAssets(tenant: TenantContext, propertyId?: string) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT a.*, ac.name AS category_name
         FROM assets a
         JOIN asset_categories ac ON ac.id = a.category_id
         WHERE a.tenant_id = $1
           AND ($2::uuid IS NULL OR a.property_id = $2)
           AND ($3::uuid[] IS NULL OR a.property_id = ANY($3::uuid[]))
         ORDER BY a.asset_code`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds],
      );
      return res.rows;
    });
  }

  // ---- Utilities ----
  async recordMeterReading(
    tenant: TenantContext,
    actorId: string,
    dto: CreateMeterReadingDto,
  ) {
    this.assertPropertyScope(tenant, dto.propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO meter_readings (tenant_id, property_id, meter_id, billing_month, previous_reading, current_reading, read_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.meterId,
          dto.billingMonth,
          dto.previousReading,
          dto.currentReading,
          actorId,
        ],
      );
      return res.rows[0];
    });
  }

  // ---- Mess ----
  async upsertMessMenu(tenant: TenantContext, dto: CreateMessMenuDto) {
    this.assertPropertyScope(tenant, dto.propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO mess_menus (tenant_id, property_id, menu_date, meal, items)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (property_id, menu_date, meal) DO UPDATE SET items = EXCLUDED.items
         RETURNING *`,
        [tenant.tenantId, dto.propertyId, dto.menuDate, dto.meal, dto.items],
      );
      return res.rows[0];
    });
  }

  // ---- Staff & Attendance ----
  async createEmployee(tenantId: string, dto: CreateEmployeeDto) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO employees (tenant_id, employee_code, full_name, phone, monthly_salary)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [
          tenantId,
          dto.employeeCode,
          dto.fullName,
          dto.phone ?? null,
          dto.monthlySalary ?? null,
        ],
      );
      return res.rows[0];
    });
  }

  async markAttendance(tenantId: string, dto: MarkAttendanceDto) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO attendance (tenant_id, employee_id, work_date, status, check_in)
         VALUES ($1, $2, $3, $4, now())
         ON CONFLICT (employee_id, work_date) DO UPDATE SET status = EXCLUDED.status
         RETURNING *`,
        [tenantId, dto.employeeId, dto.workDate, dto.status],
      );
      return res.rows[0];
    });
  }

  // ---- List & Additional Operational Endpoints ----
  async listGatePasses(tenant: TenantContext, propertyId?: string) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT gp.*, r.full_name AS resident_name
         FROM gate_passes gp
         JOIN residents r ON r.id = gp.resident_id
         WHERE gp.tenant_id = $1
           AND ($2::uuid IS NULL OR gp.property_id = $2)
           AND ($3::uuid[] IS NULL OR gp.property_id = ANY($3::uuid[]))
         ORDER BY gp.exit_at DESC`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds],
      );
      return res.rows;
    });
  }

  async listVisitors(tenant: TenantContext, propertyId?: string) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT vl.*, v.name AS visitor_name, v.phone AS visitor_phone, r.full_name AS resident_name
         FROM visitor_logs vl
         JOIN visitors v ON v.id = vl.visitor_id
         JOIN residents r ON r.id = vl.resident_id
         WHERE vl.tenant_id = $1
           AND ($2::uuid IS NULL OR vl.property_id = $2)
           AND ($3::uuid[] IS NULL OR vl.property_id = ANY($3::uuid[]))
         ORDER BY vl.entry_at DESC`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds],
      );
      return res.rows;
    });
  }

  async listMessMenus(tenant: TenantContext, propertyId?: string) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT * FROM mess_menus
         WHERE tenant_id = $1
           AND ($2::uuid IS NULL OR property_id = $2)
           AND ($3::uuid[] IS NULL OR property_id = ANY($3::uuid[]))
         ORDER BY menu_date DESC`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds],
      );
      return res.rows;
    });
  }

  async listEmployees(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT * FROM employees WHERE tenant_id = $1 ORDER BY employee_code`,
        [tenantId],
      );
      return res.rows;
    });
  }

  async listAssetCategories(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT * FROM asset_categories WHERE tenant_id = $1 ORDER BY name`,
        [tenantId],
      );
      return res.rows;
    });
  }

  async createAssetRepair(tenant: TenantContext, dto: CreateAssetRepairDto) {
    this.assertPropertyScope(tenant, dto.propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO asset_repairs (tenant_id, property_id, asset_id, description, estimate)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.assetId,
          dto.description,
          dto.estimate ?? null,
        ],
      );
      return res.rows[0];
    });
  }

  async listAssetRepairs(tenant: TenantContext, propertyId?: string) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT ar.*, a.asset_code, a.name AS asset_name
         FROM asset_repairs ar
         JOIN assets a ON a.id = ar.asset_id
         WHERE ar.tenant_id = $1
           AND ($2::uuid IS NULL OR ar.property_id = $2)
           AND ($3::uuid[] IS NULL OR ar.property_id = ANY($3::uuid[]))`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds],
      );
      return res.rows;
    });
  }

  async createHousekeepingTask(
    tenant: TenantContext,
    dto: CreateHousekeepingTaskDto,
  ) {
    this.assertPropertyScope(tenant, dto.propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO housekeeping_tasks (tenant_id, property_id, room_id, task_name, scheduled_at, assigned_to)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.roomId ?? null,
          dto.taskName,
          dto.scheduledAt,
          dto.assignedTo ?? null,
        ],
      );
      return res.rows[0];
    });
  }

  async listHousekeepingTasks(tenant: TenantContext, propertyId?: string) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT * FROM housekeeping_tasks
         WHERE tenant_id = $1
           AND ($2::uuid IS NULL OR property_id = $2)
           AND ($3::uuid[] IS NULL OR property_id = ANY($3::uuid[]))
         ORDER BY scheduled_at DESC`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds],
      );
      return res.rows;
    });
  }

  async createLaundryRequest(
    tenant: TenantContext,
    dto: CreateLaundryRequestDto,
  ) {
    this.assertPropertyScope(tenant, dto.propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO laundry_requests (tenant_id, property_id, resident_id, items, charge)
         VALUES ($1, $2, $3, $4::jsonb, $5) RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.residentId,
          JSON.stringify(dto.items),
          dto.charge ?? 0,
        ],
      );
      return res.rows[0];
    });
  }

  async listLaundryRequests(tenant: TenantContext, propertyId?: string) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT lr.*, r.full_name AS resident_name
         FROM laundry_requests lr
         JOIN residents r ON r.id = lr.resident_id
         WHERE lr.tenant_id = $1
           AND ($2::uuid IS NULL OR lr.property_id = $2)
           AND ($3::uuid[] IS NULL OR lr.property_id = ANY($3::uuid[]))
         ORDER BY lr.created_at DESC`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds],
      );
      return res.rows;
    });
  }

  async createKitchenItem(tenant: TenantContext, dto: CreateKitchenItemDto) {
    this.assertPropertyScope(tenant, dto.propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO kitchen_items (tenant_id, property_id, name, unit)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [tenant.tenantId, dto.propertyId, dto.name, dto.unit],
      );
      return res.rows[0];
    });
  }

  async listKitchenItems(tenant: TenantContext, propertyId?: string) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT * FROM kitchen_items
         WHERE tenant_id = $1
           AND ($2::uuid IS NULL OR property_id = $2)
           AND ($3::uuid[] IS NULL OR property_id = ANY($3::uuid[]))
         ORDER BY name`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds],
      );
      return res.rows;
    });
  }

  async recordStockTxn(tenant: TenantContext, dto: CreateStockTxnDto) {
    this.assertPropertyScope(tenant, dto.propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO stock_transactions (tenant_id, property_id, item_id, txn_type, quantity, unit_cost)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.itemId,
          dto.txnType,
          dto.quantity,
          dto.unitCost ?? null,
        ],
      );
      return res.rows[0];
    });
  }

  async createUtilityMeter(tenant: TenantContext, dto: CreateUtilityMeterDto) {
    this.assertPropertyScope(tenant, dto.propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO utility_meters (tenant_id, property_id, room_id, meter_type, meter_number, installed_on)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.roomId ?? null,
          dto.meterType,
          dto.meterNumber,
          dto.installedOn,
        ],
      );
      return res.rows[0];
    });
  }

  async listUtilityMeters(tenant: TenantContext, propertyId?: string) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT * FROM utility_meters
         WHERE tenant_id = $1
           AND ($2::uuid IS NULL OR property_id = $2)
           AND ($3::uuid[] IS NULL OR property_id = ANY($3::uuid[]))
         ORDER BY meter_number`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds],
      );
      return res.rows;
    });
  }

  async createElectricityRate(
    tenant: TenantContext,
    dto: CreateElectricityRateDto,
  ) {
    this.assertPropertyScope(tenant, dto.propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO electricity_rates (tenant_id, property_id, effective_month, rate_per_unit)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [tenant.tenantId, dto.propertyId, dto.effectiveMonth, dto.ratePerUnit],
      );
      return res.rows[0];
    });
  }

  async createLeaveRequest(tenantId: string, dto: CreateLeaveRequestDto) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO leave_requests (tenant_id, employee_id, from_date, to_date, reason)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [
          tenantId,
          dto.employeeId,
          dto.fromDate,
          dto.toDate,
          dto.reason ?? null,
        ],
      );
      return res.rows[0];
    });
  }

  async listLeaveRequests(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT lr.*, e.full_name, e.employee_code
         FROM leave_requests lr
         JOIN employees e ON e.id = lr.employee_id
         WHERE lr.tenant_id = $1
         ORDER BY lr.from_date DESC`,
        [tenantId],
      );
      return res.rows;
    });
  }
}
