import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { TenantContext } from '../../common/decorators/current-user.decorator';
import { AuditService } from '../../database/audit.service';
import { DatabaseService } from '../../database/database.service';
import {
  CreateCreditNoteDto,
  CreateFeePlanDto,
  CreateFeeTypeDto,
  CreateInvoiceDto,
  CreateRefundDto,
  DepositTransactionDto,
  RecordPaymentDto,
} from './dto/finance.dto';

@Injectable()
export class FinanceService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly configService: ConfigService,
  ) {}

  private assertPropertyScope(tenant: TenantContext, propertyId: string) {
    if (
      tenant.propertyIds !== null &&
      !tenant.propertyIds.includes(propertyId)
    ) {
      throw new ForbiddenException('You do not have access to this property');
    }
  }

  async createFeeType(tenantId: string, dto: CreateFeeTypeDto) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO fee_types (tenant_id, code, name) VALUES ($1, $2, $3) RETURNING *`,
        [tenantId, dto.code, dto.name],
      );
      return res.rows[0];
    });
  }

  async listFeeTypes(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT * FROM fee_types WHERE tenant_id = $1 ORDER BY code`,
        [tenantId],
      );
      return res.rows;
    });
  }

  async createFeePlan(tenant: TenantContext, dto: CreateFeePlanDto) {
    this.assertPropertyScope(tenant, dto.propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO fee_plans (tenant_id, property_id, fee_type_id, name, amount, frequency)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.feeTypeId,
          dto.name,
          dto.amount,
          dto.frequency,
        ],
      );
      return res.rows[0];
    });
  }

  async listFeePlans(tenant: TenantContext, propertyId?: string) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT fp.*, ft.code AS fee_type_code, ft.name AS fee_type_name
         FROM fee_plans fp
         JOIN fee_types ft ON ft.id = fp.fee_type_id
         WHERE fp.tenant_id = $1
           AND ($2::uuid IS NULL OR fp.property_id = $2)
           AND ($3::uuid[] IS NULL OR fp.property_id = ANY($3::uuid[]))
         ORDER BY fp.name`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds],
      );
      return res.rows;
    });
  }

  async listInvoices(
    tenant: TenantContext,
    propertyId?: string,
    filters?: { billingScope?: string; status?: string; search?: string },
  ) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    const search = filters?.search ? `%${filters.search}%` : null;
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT i.*, coalesce(ib.outstanding, 0) AS outstanding,
                r.full_name AS resident_name, rm.room_number
         FROM invoices i
         LEFT JOIN invoice_balances ib ON ib.invoice_id = i.id
         LEFT JOIN residents r ON r.id = i.resident_id
         LEFT JOIN rooms rm ON rm.id = i.room_id
         WHERE i.tenant_id = $1
           AND ($2::uuid IS NULL OR i.property_id = $2)
           AND ($3::uuid[] IS NULL OR i.property_id = ANY($3::uuid[]))
           AND ($4::text IS NULL OR i.billing_scope = $4)
           AND ($5::text IS NULL OR i.status = $5)
           AND ($6::text IS NULL OR i.invoice_no ILIKE $6 OR r.full_name ILIKE $6)
         ORDER BY i.created_at DESC`,
        [
          tenant.tenantId,
          propertyId ?? null,
          tenant.propertyIds,
          filters?.billingScope ?? null,
          filters?.status ?? null,
          search,
        ],
      );
      return res.rows;
    });
  }

  async listPayments(tenant: TenantContext, propertyId?: string) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT p.*, r.full_name AS resident_name, r.phone AS resident_phone
         FROM payments p
         JOIN residents r ON r.id = p.resident_id
         WHERE p.tenant_id = $1
           AND ($2::uuid IS NULL OR p.property_id = $2)
           AND ($3::uuid[] IS NULL OR p.property_id = ANY($3::uuid[]))
         ORDER BY p.created_at DESC`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds],
      );
      return res.rows;
    });
  }

  async createAndIssueInvoice(
    tenant: TenantContext,
    actorId: string,
    dto: CreateInvoiceDto,
  ) {
    this.assertPropertyScope(tenant, dto.propertyId);
    if (dto.billingScope === 'RESIDENT' && !dto.residentId) {
      throw new BadRequestException(
        'residentId is required for RESIDENT billingScope',
      );
    }
    if (dto.billingScope === 'ROOM' && (!dto.roomId || dto.residentId)) {
      throw new BadRequestException(
        'roomId is required and residentId must be omitted for ROOM billingScope',
      );
    }

    const total = dto.items.reduce((acc, item) => acc + item.amount, 0);
    if (total < 0) {
      throw new BadRequestException('Invoice total cannot be negative');
    }

    return this.db.withTenant(tenant.tenantId, async (client) => {
      // DB trigger guard_invoice requires initial status = DRAFT
      const invRes = await client.query<{ id: string }>(
        `INSERT INTO invoices (tenant_id, property_id, billing_scope, resident_id, room_id, invoice_no, billing_key, period_start, period_end, issue_date, due_date, total_amount, status, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'DRAFT', $13)
         RETURNING id`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.billingScope,
          dto.residentId ?? null,
          dto.roomId ?? null,
          dto.invoiceNo,
          dto.billingKey ?? null,
          dto.periodStart ?? null,
          dto.periodEnd ?? null,
          dto.issueDate,
          dto.dueDate,
          total.toFixed(2),
          actorId,
        ],
      );
      const invoiceId = invRes.rows[0].id;

      for (const item of dto.items) {
        await client.query(
          `INSERT INTO invoice_items (tenant_id, invoice_id, fee_type_id, description, quantity, unit_rate, amount)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            tenant.tenantId,
            invoiceId,
            item.feeTypeId,
            item.description,
            item.quantity,
            item.unitRate,
            item.amount.toFixed(2),
          ],
        );
      }

      // Transition DRAFT -> ISSUED (trigger validates total matches items)
      const issued = await client.query(
        `UPDATE invoices SET status = 'ISSUED' WHERE id = $1 RETURNING *`,
        [invoiceId],
      );

      // Append-only ledger debit entry for Accounts Receivable
      if (total > 0) {
        await client.query(
          `INSERT INTO financial_ledger (tenant_id, property_id, entry_date, account, debit, credit, source_type, source_id)
           VALUES ($1, $2, $3, 'ACCOUNTS_RECEIVABLE', $4, 0, 'INVOICE', $5)`,
          [
            tenant.tenantId,
            dto.propertyId,
            dto.issueDate,
            total.toFixed(2),
            invoiceId,
          ],
        );
      }

      await this.audit.log(client, {
        tenantId: tenant.tenantId,
        propertyId: dto.propertyId,
        actorId,
        action: 'finance.invoice.issue',
        resourceType: 'invoices',
        resourceId: invoiceId,
        newValues: { invoiceNo: dto.invoiceNo, billingScope: dto.billingScope, totalAmount: total },
      });

      return issued.rows[0];
    });
  }

  async recordPayment(
    tenant: TenantContext,
    actorId: string,
    dto: RecordPaymentDto,
  ) {
    this.assertPropertyScope(tenant, dto.propertyId);

    return this.db.withTenant(tenant.tenantId, async (client) => {
      // Idempotency check
      const existing = await client.query(
        `SELECT * FROM payments WHERE tenant_id = $1 AND idempotency_key = $2`,
        [tenant.tenantId, dto.idempotencyKey],
      );
      if (existing.rows.length > 0) {
        return existing.rows[0];
      }

      const payRes = await client.query<{ id: string }>(
        `INSERT INTO payments (tenant_id, property_id, resident_id, amount, method, gateway, gateway_payment_id, idempotency_key, status, paid_at, recorded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'SUCCESS', now(), $9)
         RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.residentId,
          dto.amount.toFixed(2),
          dto.method,
          dto.gateway ?? null,
          dto.gatewayPaymentId ?? null,
          dto.idempotencyKey,
          actorId,
        ],
      );
      const payment = payRes.rows[0];

      if (dto.invoiceId) {
        await client.query(
          `INSERT INTO payment_allocations (tenant_id, payment_id, invoice_id, amount)
           VALUES ($1, $2, $3, $4)`,
          [tenant.tenantId, payment.id, dto.invoiceId, dto.amount.toFixed(2)],
        );
      }

      await client.query(
        `INSERT INTO financial_ledger (tenant_id, property_id, entry_date, account, debit, credit, source_type, source_id)
         VALUES ($1, $2, current_date, 'CASH_BANK', $3, 0, 'PAYMENT', $4)`,
        [tenant.tenantId, dto.propertyId, dto.amount.toFixed(2), payment.id],
      );

      await this.audit.log(client, {
        tenantId: tenant.tenantId,
        propertyId: dto.propertyId,
        actorId,
        action: 'finance.payment.record',
        resourceType: 'payments',
        resourceId: payment.id,
        newValues: { residentId: dto.residentId, amount: dto.amount, method: dto.method, invoiceId: dto.invoiceId ?? null },
      });

      return payment;
    });
  }

  async createRefund(
    tenant: TenantContext,
    actorId: string,
    dto: CreateRefundDto,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO refunds (tenant_id, payment_id, amount, reason, idempotency_key, status, approved_by)
         VALUES ($1, $2, $3, $4, $5, 'SUCCESS', $6)
         RETURNING *`,
        [
          tenant.tenantId,
          dto.paymentId,
          dto.amount.toFixed(2),
          dto.reason,
          dto.idempotencyKey,
          actorId,
        ],
      );
      await this.audit.log(client, {
        tenantId: tenant.tenantId,
        actorId,
        action: 'finance.refund.create',
        resourceType: 'refunds',
        resourceId: res.rows[0].id,
        newValues: { paymentId: dto.paymentId, amount: dto.amount, reason: dto.reason },
      });
      return res.rows[0];
    });
  }

  async createCreditNote(
    tenant: TenantContext,
    actorId: string,
    dto: CreateCreditNoteDto,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO credit_notes (tenant_id, invoice_id, note_no, amount, reason, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          tenant.tenantId,
          dto.invoiceId,
          dto.noteNo,
          dto.amount.toFixed(2),
          dto.reason,
          actorId,
        ],
      );
      await this.audit.log(client, {
        tenantId: tenant.tenantId,
        actorId,
        action: 'finance.credit_note.create',
        resourceType: 'credit_notes',
        resourceId: res.rows[0].id,
        newValues: { invoiceId: dto.invoiceId, amount: dto.amount, reason: dto.reason },
      });
      return res.rows[0];
    });
  }

  async handlePaymentWebhook(
    gateway: string,
    eventId: string,
    signature: string | undefined,
    payload: Record<string, unknown>,
  ) {
    const secret = this.configService.get<string>('PAYMENT_WEBHOOK_SECRET');
    let signatureVerified = false;
    if (secret) {
      if (!signature) {
        throw new UnauthorizedException('Missing webhook signature');
      }
      const expected = createHmac('sha256', secret)
        .update(JSON.stringify(payload))
        .digest('hex');
      const sigBuf = Buffer.from(signature);
      const expBuf = Buffer.from(expected);
      if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
        throw new UnauthorizedException('Invalid webhook signature');
      }
      signatureVerified = true;
    }

    return this.db.withPlatform(async (client) => {
      const dup = await client.query(
        `SELECT id, processed_at FROM webhook_events WHERE gateway = $1 AND event_id = $2`,
        [gateway, eventId],
      );
      if (dup.rows.length > 0) {
        return { duplicate: true, eventId, processedAt: dup.rows[0].processed_at };
      }

      const evt = await client.query<{ id: string }>(
        `INSERT INTO webhook_events (gateway, event_id, payload, signature_verified, processed_at)
         VALUES ($1, $2, $3::jsonb, $4, now())
         RETURNING id`,
        [gateway, eventId, JSON.stringify(payload), signatureVerified],
      );

      const gatewayPaymentId = payload.gatewayPaymentId as string | undefined;
      if (gatewayPaymentId) {
        await client.query(
          `UPDATE payments
           SET status = 'SUCCESS', paid_at = coalesce(paid_at, now())
           WHERE gateway = $1 AND gateway_payment_id = $2 AND status = 'PENDING'`,
          [gateway, gatewayPaymentId],
        );
      }

      return { received: true, webhookEventId: evt.rows[0].id, eventId };
    });
  }

  async recordDepositTransaction(
    tenant: TenantContext,
    actorId: string,
    dto: DepositTransactionDto,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      let accRes = await client.query<{ id: string }>(
        `SELECT id FROM deposit_accounts WHERE tenant_id = $1 AND resident_id = $2`,
        [tenant.tenantId, dto.residentId],
      );

      let accountId = accRes.rows[0]?.id;
      if (!accountId) {
        if (dto.txnType !== 'COLLECT') {
          throw new NotFoundException('Deposit account not found for resident');
        }
        const createdAcc = await client.query<{ id: string }>(
          `INSERT INTO deposit_accounts (tenant_id, resident_id, required_amount)
           VALUES ($1, $2, $3) RETURNING id`,
          [
            tenant.tenantId,
            dto.residentId,
            (dto.requiredAmount ?? dto.amount).toFixed(2),
          ],
        );
        accountId = createdAcc.rows[0].id;
      }

      const txn = await client.query(
        `INSERT INTO deposit_transactions (tenant_id, deposit_account_id, txn_type, amount, note, idempotency_key, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [
          tenant.tenantId,
          accountId,
          dto.txnType,
          dto.amount.toFixed(2),
          dto.note ?? null,
          dto.idempotencyKey,
          actorId,
        ],
      );
      await this.audit.log(client, {
        tenantId: tenant.tenantId,
        actorId,
        action: `finance.deposit.${dto.txnType.toLowerCase()}`,
        resourceType: 'deposit_transactions',
        resourceId: txn.rows[0].id,
        newValues: { residentId: dto.residentId, txnType: dto.txnType, amount: dto.amount },
      });
      return txn.rows[0];
    });
  }

  async getDepositBalance(tenantId: string, residentId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT da.id, da.resident_id, da.required_amount,
                coalesce(sum(CASE WHEN dt.txn_type = 'COLLECT' THEN dt.amount ELSE -dt.amount END), 0)::numeric(12,2) AS current_balance
         FROM deposit_accounts da
         LEFT JOIN deposit_transactions dt ON dt.deposit_account_id = da.id
         WHERE da.tenant_id = $1 AND da.resident_id = $2
         GROUP BY da.id`,
        [tenantId, residentId],
      );
      return res.rows[0] ?? null;
    });
  }
}
