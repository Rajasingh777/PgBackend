import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../../common/decorators/current-user.decorator';
import { AuditService } from '../../database/audit.service';
import { DatabaseService } from '../../database/database.service';
import {
  ApproveExpenseDto,
  CreateExpenseCategoryDto,
  CreateExpenseDto,
  CreateVendorDto,
  RecordVendorPaymentDto,
  UpdateVendorDto,
} from './dto/expenses.dto';

@Injectable()
export class ExpensesService {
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

  async createVendor(tenantId: string, dto: CreateVendorDto) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO vendors (tenant_id, name, phone) VALUES ($1, $2, $3) RETURNING *`,
        [tenantId, dto.name, dto.phone ?? null],
      );
      return res.rows[0];
    });
  }

  async listVendors(tenantId: string, search?: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const q = search ? `%${search}%` : null;
      const res = await client.query(
        `SELECT * FROM vendors
         WHERE tenant_id = $1
           AND ($2::text IS NULL OR name ILIKE $2 OR phone ILIKE $2)
         ORDER BY name`,
        [tenantId, q],
      );
      return res.rows;
    });
  }

  async updateVendor(tenantId: string, vendorId: string, dto: UpdateVendorDto) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE vendors
         SET name = coalesce($3, name),
             phone = coalesce($4, phone)
         WHERE tenant_id = $1 AND id = $2
         RETURNING *`,
        [tenantId, vendorId, dto.name ?? null, dto.phone ?? null],
      );
      if (res.rows.length === 0) throw new NotFoundException('Vendor not found');
      return res.rows[0];
    });
  }

  async createCategory(tenantId: string, dto: CreateExpenseCategoryDto) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO expense_categories (tenant_id, name) VALUES ($1, $2) RETURNING *`,
        [tenantId, dto.name],
      );
      return res.rows[0];
    });
  }

  async listCategories(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT * FROM expense_categories WHERE tenant_id = $1 ORDER BY name`,
        [tenantId],
      );
      return res.rows;
    });
  }

  async listExpenses(
    tenant: TenantContext,
    propertyId?: string,
    filters?: { approvalStatus?: string; search?: string },
  ) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    const search = filters?.search ? `%${filters.search}%` : null;
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT e.*, ec.name AS category_name, v.name AS vendor_name
         FROM expenses e
         JOIN expense_categories ec ON ec.id = e.category_id
         LEFT JOIN vendors v ON v.id = e.vendor_id
         WHERE e.tenant_id = $1
           AND ($2::uuid IS NULL OR e.property_id = $2)
           AND ($3::uuid[] IS NULL OR e.property_id = ANY($3::uuid[]))
           AND ($4::text IS NULL OR e.approval_status = $4)
           AND ($5::text IS NULL OR e.description ILIKE $5 OR ec.name ILIKE $5 OR v.name ILIKE $5)
         ORDER BY e.expense_date DESC`,
        [
          tenant.tenantId,
          propertyId ?? null,
          tenant.propertyIds,
          filters?.approvalStatus ?? null,
          search,
        ],
      );
      return res.rows;
    });
  }

  async createExpense(
    tenant: TenantContext,
    actorId: string,
    dto: CreateExpenseDto,
  ) {
    this.assertPropertyScope(tenant, dto.propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO expenses (tenant_id, property_id, category_id, vendor_id, amount, expense_date, description, submitted_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.categoryId,
          dto.vendorId ?? null,
          dto.amount.toFixed(2),
          dto.expenseDate,
          dto.description ?? null,
          actorId,
        ],
      );
      return res.rows[0];
    });
  }

  async approveExpense(
    tenant: TenantContext,
    expenseId: string,
    actorId: string,
    dto: ApproveExpenseDto,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const cur = await client.query<{ property_id: string }>(
        `SELECT property_id FROM expenses WHERE id = $1 AND tenant_id = $2`,
        [expenseId, tenant.tenantId],
      );
      if (cur.rows.length === 0) throw new NotFoundException('Expense not found');
      this.assertPropertyScope(tenant, cur.rows[0].property_id);

      // DB CHECK (approved_by <> submitted_by) prevents self-approval
      const res = await client.query(
        `UPDATE expenses
         SET approval_status = $1, approved_by = $2, approved_at = now()
         WHERE id = $3 AND tenant_id = $4
         RETURNING *`,
        [dto.approvalStatus, actorId, expenseId, tenant.tenantId],
      );
      await this.audit.log(client, {
        tenantId: tenant.tenantId,
        propertyId: cur.rows[0].property_id,
        actorId,
        action: `expense.${dto.approvalStatus.toLowerCase()}`,
        resourceType: 'expenses',
        resourceId: expenseId,
        oldValues: { approval_status: 'PENDING' },
        newValues: { approval_status: dto.approvalStatus },
      });
      return res.rows[0];
    });
  }

  async recordVendorPayment(tenantId: string, dto: RecordVendorPaymentDto) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO vendor_payments (tenant_id, expense_id, amount, paid_on, reference, idempotency_key)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          tenantId,
          dto.expenseId,
          dto.amount.toFixed(2),
          dto.paidOn,
          dto.reference ?? null,
          dto.idempotencyKey,
        ],
      );
      await this.audit.log(client, {
        tenantId,
        action: 'expense.vendor_payment.record',
        resourceType: 'vendor_payments',
        resourceId: res.rows[0].id,
        newValues: { expenseId: dto.expenseId, amount: dto.amount, reference: dto.reference ?? null },
      });
      return res.rows[0];
    });
  }
}
