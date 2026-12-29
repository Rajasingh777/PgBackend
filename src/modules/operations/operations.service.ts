import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { TenantContext } from '../../common/decorators/current-user.decorator';
import { AuditService } from '../../database/audit.service';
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
  GenerateElectricityBillDto,
  LogVisitorDto,
  MarkAttendanceDto,
  UpdateComplaintStatusDto,
  UpdateGatePassStatusDto,
} from './dto/operations.dto';

@Injectable()
export class OperationsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private assertPropertyScope(tenant: TenantContext, propertyId: string) {
    if (
      tenant.propertyIds !== null &&
      !tenant.propertyIds.includes(propertyId)
    ) {
      throw new ForbiddenException('You do not have access to this property');
    }
  }

  // ---- Complaints ----
  async listComplaints(
    tenant: TenantContext,
    propertyId?: string,
    filters?: { status?: string; priority?: string; category?: string; search?: string },
  ) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    const search = filters?.search ? `%${filters.search}%` : null;
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT c.*, r.full_name AS resident_name, rm.room_number
         FROM complaints c
         LEFT JOIN residents r ON r.id = c.resident_id
         LEFT JOIN rooms rm ON rm.id = c.room_id
         WHERE c.tenant_id = $1
           AND ($2::uuid IS NULL OR c.property_id = $2)
           AND ($3::uuid[] IS NULL OR c.property_id = ANY($3::uuid[]))
           AND ($4::text IS NULL OR c.status = $4)
           AND ($5::text IS NULL OR c.priority = $5)
           AND ($6::text IS NULL OR c.category = $6)
           AND ($7::text IS NULL OR c.title ILIKE $7 OR c.description ILIKE $7)
         ORDER BY c.created_at DESC`,
        [
          tenant.tenantId,
          propertyId ?? null,
          tenant.propertyIds,
          filters?.status ?? null,
          filters?.priority ?? null,
          filters?.category ?? null,
          search,
        ],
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
      if (dto.status === 'APPROVED' || dto.status === 'REJECTED') {
        await this.audit.log(client, {
          tenantId: tenant.tenantId,
          propertyId: res.rows[0].property_id,
          actorId,
          action: `gate_pass.${dto.status.toLowerCase()}`,
          resourceType: 'gate_passes',
          resourceId: gatePassId,
          newValues: { status: dto.status },
        });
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
        `INSERT INTO employees (tenant_id, membership_id, designation_id, employee_code, full_name, phone, joined_on, monthly_salary)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          tenantId,
          dto.membershipId ?? null,
          dto.designationId ?? null,
          dto.employeeCode,
          dto.fullName,
          dto.phone ?? null,
          dto.joinedOn ?? null,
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
        `SELECT e.*, d.name AS designation_name
         FROM employees e
         LEFT JOIN designations d ON d.id = e.designation_id
         WHERE e.tenant_id = $1
         ORDER BY e.employee_code`,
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


  async markVisitorExit(tenantId: string, logId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE visitor_logs SET exit_at = now() WHERE id = $1 AND tenant_id = $2 RETURNING *`,
        [logId, tenantId],
      );
      if (res.rows.length === 0) throw new NotFoundException('Visitor log not found');
      return res.rows[0];
    });
  }

  async updateHousekeepingStatus(
    tenantId: string,
    taskId: string,
    status: string,
  ) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE housekeeping_tasks
         SET status = $3, completed_at = CASE WHEN $3 = 'DONE' THEN now() ELSE completed_at END
         WHERE tenant_id = $1 AND id = $2 RETURNING *`,
        [tenantId, taskId, status],
      );
      if (res.rows.length === 0) throw new NotFoundException('Task not found');
      return res.rows[0];
    });
  }

  async updateLaundryStatus(
    tenantId: string,
    requestId: string,
    status: string,
  ) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE laundry_requests SET status = $3 WHERE tenant_id = $1 AND id = $2 RETURNING *`,
        [tenantId, requestId, status],
      );
      if (res.rows.length === 0) throw new NotFoundException('Laundry request not found');
      return res.rows[0];
    });
  }

  async listElectricityRates(tenant: TenantContext, propertyId?: string) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT * FROM electricity_rates
         WHERE tenant_id = $1
           AND ($2::uuid IS NULL OR property_id = $2)
           AND ($3::uuid[] IS NULL OR property_id = ANY($3::uuid[]))
         ORDER BY effective_month DESC`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds],
      );
      return res.rows;
    });
  }


  async listMeterReadings(tenant: TenantContext, propertyId?: string) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT mr.*, um.meter_number, um.meter_type
         FROM meter_readings mr
         JOIN utility_meters um ON um.id = mr.meter_id
         WHERE mr.tenant_id = $1
           AND ($2::uuid IS NULL OR mr.property_id = $2)
           AND ($3::uuid[] IS NULL OR mr.property_id = ANY($3::uuid[]))
         ORDER BY mr.billing_month DESC`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds],
      );
      return res.rows;
    });
  }


  async listAttendance(tenantId: string, workDate?: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT a.*, e.employee_code, e.full_name
         FROM attendance a
         JOIN employees e ON e.id = a.employee_id
         WHERE a.tenant_id = $1 AND ($2::date IS NULL OR a.work_date = $2)
         ORDER BY a.work_date DESC, e.employee_code`,
        [tenantId, workDate ?? null],
      );
      return res.rows;
    });
  }


  async updateLeaveStatus(
    tenantId: string,
    leaveId: string,
    status: string,
  ) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE leave_requests SET status = $3 WHERE tenant_id = $1 AND id = $2 RETURNING *`,
        [tenantId, leaveId, status],
      );
      if (res.rows.length === 0) throw new NotFoundException('Leave request not found');
      return res.rows[0];
    });
  }

  async listElectricityBills(tenant: TenantContext, propertyId?: string) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT eb.*, r.room_number
         FROM electricity_bills eb
         JOIN rooms r ON r.id = eb.room_id
         WHERE eb.tenant_id = $1
           AND ($2::uuid IS NULL OR eb.property_id = $2)
           AND ($3::uuid[] IS NULL OR eb.property_id = ANY($3::uuid[]))
         ORDER BY eb.created_at DESC`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds],
      );
      return res.rows;
    });
  }

  async getComplaintDetails(tenant: TenantContext, complaintId: string) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT * FROM complaints WHERE tenant_id = $1 AND id = $2`,
        [tenant.tenantId, complaintId],
      );
      if (res.rows.length === 0) throw new NotFoundException('Complaint not found');
      this.assertPropertyScope(tenant, res.rows[0].property_id);

      const comments = await client.query(
        `SELECT cc.*, up.full_name AS author_name
         FROM complaint_comments cc
         LEFT JOIN user_profiles up ON up.user_id = cc.author_id
         WHERE cc.tenant_id = $1 AND cc.complaint_id = $2
         ORDER BY cc.created_at ASC`,
        [tenant.tenantId, complaintId],
      );
      return { ...res.rows[0], comments: comments.rows };
    });
  }

  async updateEmployee(
    tenantId: string,
    employeeId: string,
    dto: { fullName?: string; phone?: string; monthlySalary?: number; status?: string },
  ) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE employees
         SET full_name = coalesce($3, full_name),
             phone = coalesce($4, phone),
             monthly_salary = coalesce($5, monthly_salary),
             status = coalesce($6, status)
         WHERE tenant_id = $1 AND id = $2 RETURNING *`,
        [
          tenantId,
          employeeId,
          dto.fullName ?? null,
          dto.phone ?? null,
          dto.monthlySalary ?? null,
          dto.status ?? null,
        ],
      );
      if (res.rows.length === 0) throw new NotFoundException('Employee not found');
      return res.rows[0];
    });
  }

  async generateElectricityBill(
    tenant: TenantContext,
    actorId: string,
    dto: GenerateElectricityBillDto,
  ) {
    this.assertPropertyScope(tenant, dto.propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const rdRes = await client.query<{
        units: string;
        billing_month: string;
      }>(
        `SELECT units, billing_month FROM meter_readings WHERE id = $1 AND tenant_id = $2 AND property_id = $3`,
        [dto.readingId, tenant.tenantId, dto.propertyId],
      );
      if (rdRes.rows.length === 0) {
        throw new NotFoundException('Meter reading not found');
      }
      const units = Number(rdRes.rows[0].units);
      const billingMonth = rdRes.rows[0].billing_month;

      const rateRes = await client.query<{ rate_per_unit: string }>(
        `SELECT rate_per_unit FROM electricity_rates
         WHERE tenant_id = $1 AND property_id = $2 AND effective_month <= $3
         ORDER BY effective_month DESC LIMIT 1`,
        [tenant.tenantId, dto.propertyId, billingMonth],
      );
      if (rateRes.rows.length === 0) {
        throw new BadRequestException('No electricity rate configured for this property/month');
      }
      const rate = Number(rateRes.rows[0].rate_per_unit);
      const totalAmount = Math.round(units * rate * 100) / 100;

      // Ensure ELECTRICITY fee_type exists
      let ftRes = await client.query<{ id: string }>(
        `SELECT id FROM fee_types WHERE tenant_id = $1 AND code = 'ELECTRICITY'`,
        [tenant.tenantId],
      );
      if (ftRes.rows.length === 0) {
        ftRes = await client.query<{ id: string }>(
          `INSERT INTO fee_types (tenant_id, code, name) VALUES ($1, 'ELECTRICITY', 'Electricity Charge') RETURNING id`,
          [tenant.tenantId],
        );
      }
      const feeTypeId = ftRes.rows[0].id;

      const billRes = await client.query<{ id: string }>(
        `INSERT INTO electricity_bills (tenant_id, property_id, room_id, reading_id, split_mode, units_snapshot, rate_snapshot, total_amount)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.roomId,
          dto.readingId,
          dto.splitMode,
          units,
          rate,
          totalAmount.toFixed(2),
        ],
      );
      const billId = billRes.rows[0].id;

      if (dto.splitMode === 'ROOM_INVOICE') {
        const inv = await client.query<{ id: string }>(
          `INSERT INTO invoices (tenant_id, property_id, billing_scope, room_id, invoice_no, issue_date, due_date, total_amount, status, created_by)
           VALUES ($1, $2, 'ROOM', $3, $4, current_date, $5, $6, 'DRAFT', $7) RETURNING id`,
          [
            tenant.tenantId,
            dto.propertyId,
            dto.roomId,
            `ELC-${uuidv4().slice(0, 8).toUpperCase()}`,
            dto.dueDate,
            totalAmount.toFixed(2),
            actorId,
          ],
        );
        await client.query(
          `INSERT INTO invoice_items (tenant_id, invoice_id, fee_type_id, description, quantity, unit_rate, amount)
           VALUES ($1, $2, $3, 'Room Electricity Bill', $4, $5, $6)`,
          [tenant.tenantId, inv.rows[0].id, feeTypeId, units, rate, totalAmount.toFixed(2)],
        );
        await client.query(`UPDATE invoices SET status = 'ISSUED' WHERE id = $1`, [
          inv.rows[0].id,
        ]);
        await client.query(
          `INSERT INTO electricity_bill_shares (tenant_id, property_id, bill_id, resident_id, invoice_id, amount)
           VALUES ($1, $2, $3, NULL, $4, $5)`,
          [tenant.tenantId, dto.propertyId, billId, inv.rows[0].id, totalAmount.toFixed(2)],
        );
      } else {
        const occRes = await client.query<{ resident_id: string }>(
          `SELECT ba.resident_id
           FROM bed_allocations ba
           JOIN beds b ON b.id = ba.bed_id
           WHERE ba.tenant_id = $1 AND b.room_id = $2 AND ba.status = 'ACTIVE'`,
          [tenant.tenantId, dto.roomId],
        );
        if (occRes.rows.length === 0) {
          throw new BadRequestException('No active residents in this room to split bill');
        }
        const count = occRes.rows.length;
        const baseShare = Math.floor((totalAmount / count) * 100) / 100;
        let remaining = totalAmount;

        for (let i = 0; i < count; i++) {
          const share =
            i === count - 1
              ? Math.round(remaining * 100) / 100
              : baseShare;
          remaining -= share;

          const inv = await client.query<{ id: string }>(
            `INSERT INTO invoices (tenant_id, property_id, billing_scope, resident_id, invoice_no, issue_date, due_date, total_amount, status, created_by)
             VALUES ($1, $2, 'RESIDENT', $3, $4, current_date, $5, $6, 'DRAFT', $7) RETURNING id`,
            [
              tenant.tenantId,
              dto.propertyId,
              occRes.rows[i].resident_id,
              `ELC-${uuidv4().slice(0, 8).toUpperCase()}`,
              dto.dueDate,
              share.toFixed(2),
              actorId,
            ],
          );
          await client.query(
            `INSERT INTO invoice_items (tenant_id, invoice_id, fee_type_id, description, quantity, unit_rate, amount)
             VALUES ($1, $2, $3, 'Electricity Share', 1, $4, $4)`,
            [tenant.tenantId, inv.rows[0].id, feeTypeId, share.toFixed(2)],
          );
          await client.query(`UPDATE invoices SET status = 'ISSUED' WHERE id = $1`, [
            inv.rows[0].id,
          ]);
          await client.query(
            `INSERT INTO electricity_bill_shares (tenant_id, property_id, bill_id, resident_id, invoice_id, amount)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              tenant.tenantId,
              dto.propertyId,
              billId,
              occRes.rows[i].resident_id,
              inv.rows[0].id,
              share.toFixed(2),
            ],
          );
        }
      }

      return billRes.rows[0];
    });
  }
}
