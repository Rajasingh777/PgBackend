import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { TenantContext } from '../../common/decorators/current-user.decorator';
import { DatabaseService } from '../../database/database.service';
import {
  AddResidentDocumentDto,
  AllocateBedDto,
  CheckoutResidentDto,
  CreateAgreementDto,
  CreateBookingDto,
  CreateResidentDto,
  TransferBedDto,
  UpdateBookingStatusDto,
  UpdateResidentStatusDto,
} from './dto/residents.dto';

@Injectable()
export class ResidentsService {
  constructor(private readonly db: DatabaseService) {}

  private assertPropertyScope(tenant: TenantContext, propertyId: string) {
    if (
      tenant.propertyIds !== null &&
      !tenant.propertyIds.includes(propertyId)
    ) {
      throw new ForbiddenException('You do not have access to this property');
    }
  }

  async listResidents(
    tenant: TenantContext,
    propertyId?: string,
    filters?: { search?: string; status?: string },
  ) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    const search = filters?.search ? `%${filters.search}%` : null;

    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT r.id, r.property_id, r.full_name, r.phone, r.email, r.occupation,
                r.employer_or_college, r.status, r.created_at,
                ba.bed_id, b.bed_number, rm.room_number
         FROM residents r
         LEFT JOIN bed_allocations ba ON ba.resident_id = r.id AND ba.status = 'ACTIVE'
         LEFT JOIN beds b ON b.id = ba.bed_id
         LEFT JOIN rooms rm ON rm.id = b.room_id
         WHERE r.tenant_id = $1
           AND r.deleted_at IS NULL
           AND ($2::uuid IS NULL OR r.property_id = $2)
           AND ($3::uuid[] IS NULL OR r.property_id = ANY($3::uuid[]))
           AND ($4::text IS NULL OR r.status = $4)
           AND ($5::text IS NULL OR r.full_name ILIKE $5 OR r.phone ILIKE $5 OR r.email::text ILIKE $5)
         ORDER BY r.created_at DESC`,
        [
          tenant.tenantId,
          propertyId ?? null,
          tenant.propertyIds,
          filters?.status ?? null,
          search,
        ],
      );
      return res.rows;
    });
  }

  async updateResident(
    tenant: TenantContext,
    residentId: string,
    dto: Partial<CreateResidentDto>,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const cur = await client.query<{ property_id: string }>(
        `SELECT property_id FROM residents WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL`,
        [residentId, tenant.tenantId],
      );
      if (cur.rows.length === 0) throw new NotFoundException('Resident not found');
      this.assertPropertyScope(tenant, cur.rows[0].property_id);

      const res = await client.query(
        `UPDATE residents
         SET full_name = coalesce($3, full_name),
             phone = coalesce($4, phone),
             email = coalesce($5, email),
             guardian_name = coalesce($6, guardian_name),
             guardian_phone = coalesce($7, guardian_phone),
             occupation = coalesce($8, occupation),
             employer_or_college = coalesce($9, employer_or_college)
         WHERE tenant_id = $1 AND id = $2
         RETURNING *`,
        [
          tenant.tenantId,
          residentId,
          dto.fullName ?? null,
          dto.phone ?? null,
          dto.email ?? null,
          dto.guardianName ?? null,
          dto.guardianPhone ?? null,
          dto.occupation ?? null,
          dto.employerOrCollege ?? null,
        ],
      );
      return res.rows[0];
    });
  }




  async createResident(
    tenant: TenantContext,
    actorId: string,
    dto: CreateResidentDto,
  ) {
    this.assertPropertyScope(tenant, dto.propertyId);

    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query<{ id: string }>(
        `INSERT INTO residents (tenant_id, property_id, full_name, phone, email, date_of_birth, guardian_name, guardian_phone, occupation, employer_or_college)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.fullName,
          dto.phone,
          dto.email ?? null,
          dto.dateOfBirth ?? null,
          dto.guardianName ?? null,
          dto.guardianPhone ?? null,
          dto.occupation ?? null,
          dto.employerOrCollege ?? null,
        ],
      );

      await client.query(
        `INSERT INTO resident_status_history (tenant_id, resident_id, old_status, new_status, changed_by)
         VALUES ($1, $2, NULL, 'ENQUIRY', $3)`,
        [tenant.tenantId, res.rows[0].id, actorId],
      );

      return res.rows[0];
    });
  }




  async updateStatus(
    tenant: TenantContext,
    residentId: string,
    actorId: string,
    dto: UpdateResidentStatusDto,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const cur = await client.query<{ property_id: string; status: string }>(
        `SELECT property_id, status FROM residents WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL FOR UPDATE`,
        [residentId, tenant.tenantId],
      );
      if (cur.rows.length === 0) {
        throw new NotFoundException('Resident not found');
      }
      this.assertPropertyScope(tenant, cur.rows[0].property_id);

      const res = await client.query(
        `UPDATE residents SET status = $1 WHERE id = $2 RETURNING *`,
        [dto.status, residentId],
      );

      await client.query(
        `INSERT INTO resident_status_history (tenant_id, resident_id, old_status, new_status, changed_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [tenant.tenantId, residentId, cur.rows[0].status, dto.status, actorId],
      );

      return res.rows[0];
    });
  }




  async createBooking(
    tenant: TenantContext,
    actorId: string,
    dto: CreateBookingDto,
  ) {
    this.assertPropertyScope(tenant, dto.propertyId);

    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO resident_bookings (tenant_id, property_id, resident_id, bed_id, expected_check_in, expected_check_out, status, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, 'CONFIRMED', $7)
         RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.residentId,
          dto.bedId,
          dto.expectedCheckIn,
          dto.expectedCheckOut ?? null,
          actorId,
        ],
      );

      await client.query(
        `UPDATE residents SET status = 'BOOKED' WHERE id = $1 AND status = 'ENQUIRY'`,
        [dto.residentId],
      );

      return res.rows[0];
    });
  }




  async listBookings(tenant: TenantContext, propertyId?: string) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);

    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT rb.*, r.full_name AS resident_name, b.bed_number, rm.room_number
         FROM resident_bookings rb
         JOIN residents r ON r.id = rb.resident_id
         JOIN beds b ON b.id = rb.bed_id
         JOIN rooms rm ON rm.id = b.room_id
         WHERE rb.tenant_id = $1
           AND ($2::uuid IS NULL OR rb.property_id = $2)
           AND ($3::uuid[] IS NULL OR rb.property_id = ANY($3::uuid[]))
         ORDER BY rb.created_at DESC`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds],
      );
      return res.rows;
    });
  }

  async allocateBed(
    tenant: TenantContext,
    actorId: string,
    dto: AllocateBedDto,
  ) {
    this.assertPropertyScope(tenant, dto.propertyId);

    return this.db.withTenant(tenant.tenantId, async (client) => {
      // DB enforces: check_bed_usable trigger + no_bed_overlap (23P01) + no_resident_overlap (23P01)
      const res = await client.query(
        `INSERT INTO bed_allocations (tenant_id, property_id, resident_id, bed_id, booking_id, start_date, end_date, status, hold_expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.residentId,
          dto.bedId,
          dto.bookingId ?? null,
          dto.startDate,
          dto.endDate ?? null,
          dto.status,
          dto.holdExpiresAt ?? null,
        ],
      );

      if (dto.bookingId) {
        await client.query(
          `UPDATE resident_bookings SET status = 'CONVERTED' WHERE id = $1 AND tenant_id = $2`,
          [dto.bookingId, tenant.tenantId],
        );
      }

      if (dto.status === 'ACTIVE') {
        const prev = await client.query<{ status: string }>(
          `SELECT status FROM residents WHERE id = $1`,
          [dto.residentId],
        );
        await client.query(
          `UPDATE residents SET status = 'ACTIVE' WHERE id = $1`,
          [dto.residentId],
        );
        await client.query(
          `INSERT INTO resident_status_history (tenant_id, resident_id, old_status, new_status, changed_by)
           VALUES ($1, $2, $3, 'ACTIVE', $4)`,
          [
            tenant.tenantId,
            dto.residentId,
            prev.rows[0]?.status ?? null,
            actorId,
          ],
        );
      }

      return res.rows[0];
    });
  }




  async checkout(
    tenant: TenantContext,
    residentId: string,
    actorId: string,
    dto: CheckoutResidentDto,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const resRow = await client.query<{
        id: string;
        property_id: string;
        status: string;
      }>(
        `SELECT id, property_id, status FROM residents WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
        [residentId, tenant.tenantId],
      );
      if (resRow.rows.length === 0) {
        throw new NotFoundException('Resident not found');
      }
      this.assertPropertyScope(tenant, resRow.rows[0].property_id);

      const duesRes = await client.query<{ total_outstanding: string }>(
        `SELECT coalesce(sum(ib.outstanding), 0)::numeric(12,2) AS total_outstanding
         FROM invoice_balances ib
         JOIN invoices i ON i.id = ib.invoice_id
         WHERE i.tenant_id = $1 AND i.resident_id = $2`,
        [tenant.tenantId, residentId],
      );
      const pendingDues = Number(duesRes.rows[0]?.total_outstanding ?? 0);

      const depRes = await client.query<{
        id: string;
        balance: string;
      }>(
        `SELECT da.id,
                coalesce(sum(CASE WHEN dt.txn_type = 'COLLECT' THEN dt.amount ELSE -dt.amount END), 0)::numeric(12,2) AS balance
         FROM deposit_accounts da
         LEFT JOIN deposit_transactions dt ON dt.deposit_account_id = da.id
         WHERE da.tenant_id = $1 AND da.resident_id = $2
         GROUP BY da.id`,
        [tenant.tenantId, residentId],
      );

      const depositBalance = Number(depRes.rows[0]?.balance ?? 0);
      const damageCharges = dto.damageCharges ?? 0;
      const totalDeductions = pendingDues + damageCharges;

      if (totalDeductions > depositBalance) {
        throw new BadRequestException(
          `Outstanding dues + damages (${totalDeductions.toFixed(2)}) exceed deposit balance (${depositBalance.toFixed(2)}). Collect dues before checkout.`,
        );
      }

      if (depRes.rows[0] && totalDeductions > 0) {
        await client.query(
          `INSERT INTO deposit_transactions (tenant_id, deposit_account_id, txn_type, amount, note, idempotency_key, created_by)
           VALUES ($1, $2, 'DEDUCT', $3, 'Checkout settlement deduction', $4, $5)`,
          [
            tenant.tenantId,
            depRes.rows[0].id,
            totalDeductions,
            `checkout-deduct:${residentId}:${uuidv4()}`,
            actorId,
          ],
        );
      }

      const refundAmount = depositBalance - totalDeductions;
      if (depRes.rows[0] && refundAmount > 0) {
        await client.query(
          `INSERT INTO deposit_transactions (tenant_id, deposit_account_id, txn_type, amount, note, idempotency_key, created_by)
           VALUES ($1, $2, 'REFUND', $3, 'Checkout deposit refund', $4, $5)`,
          [
            tenant.tenantId,
            depRes.rows[0].id,
            refundAmount,
            `checkout-refund:${residentId}:${uuidv4()}`,
            actorId,
          ],
        );
      }

      await client.query(
        `UPDATE bed_allocations
         SET status = 'ENDED', end_date = $1
         WHERE tenant_id = $2 AND resident_id = $3 AND status = 'ACTIVE'`,
        [dto.endDate, tenant.tenantId, residentId],
      );

      await client.query(
        `UPDATE residents SET status = 'CHECKED_OUT' WHERE id = $1`,
        [residentId],
      );

      await client.query(
        `INSERT INTO resident_status_history (tenant_id, resident_id, old_status, new_status, changed_by)
         VALUES ($1, $2, $3, 'CHECKED_OUT', $4)`,
        [tenant.tenantId, residentId, resRow.rows[0].status, actorId],
      );

      return {
        residentId,
        status: 'CHECKED_OUT',
        depositBalance,
        pendingDues,
        damageCharges,
        refundAmount,
      };
    });
  }

  async addDocument(
    tenant: TenantContext,
    residentId: string,
    dto: AddResidentDocumentDto,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO resident_documents (tenant_id, resident_id, document_type, masked_number, attachment_id)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [
          tenant.tenantId,
          residentId,
          dto.documentType,
          dto.maskedNumber ?? null,
          dto.attachmentId,
        ],
      );
      return res.rows[0];
    });
  }




  async listDocuments(tenantId: string, residentId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT rd.*, a.file_name, a.mime_type, a.storage_key
         FROM resident_documents rd
         JOIN attachments a ON a.id = rd.attachment_id
         WHERE rd.tenant_id = $1 AND rd.resident_id = $2`,
        [tenantId, residentId],
      );
      return res.rows;
    });
  }

  async verifyDocument(tenantId: string, docId: string, actorId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE resident_documents SET verified_at = now(), verified_by = $1
         WHERE id = $2 AND tenant_id = $3 RETURNING *`,
        [actorId, docId, tenantId],
      );
      return res.rows[0] ?? null;
    });
  }

  async createAgreement(
    tenantId: string,
    residentId: string,
    dto: CreateAgreementDto,
  ) {
    return this.db.withTenant(tenantId, async (client) => {
      const vRes = await client.query<{ next_ver: number }>(
        `SELECT coalesce(max(version), 0) + 1 AS next_ver FROM resident_agreements WHERE resident_id = $1`,
        [residentId],
      );
      const res = await client.query(
        `INSERT INTO resident_agreements (tenant_id, resident_id, version, start_date, end_date, attachment_id, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'DRAFT')
         RETURNING *`,
        [
          tenantId,
          residentId,
          vRes.rows[0].next_ver,
          dto.startDate,
          dto.endDate ?? null,
          dto.attachmentId ?? null,
        ],
      );
      return res.rows[0];
    });
  }




  async listAgreements(tenantId: string, residentId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT * FROM resident_agreements WHERE tenant_id = $1 AND resident_id = $2 ORDER BY version DESC`,
        [tenantId, residentId],
      );
      return res.rows;
    });
  }

  async updateBookingStatus(
    tenant: TenantContext,
    bookingId: string,
    dto: UpdateBookingStatusDto,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const cur = await client.query<{ property_id: string }>(
        `SELECT property_id FROM resident_bookings WHERE tenant_id = $1 AND id = $2`,
        [tenant.tenantId, bookingId],
      );
      if (cur.rows.length === 0) throw new NotFoundException('Booking not found');
      this.assertPropertyScope(tenant, cur.rows[0].property_id);

      const res = await client.query(
        `UPDATE resident_bookings SET status = $3 WHERE tenant_id = $1 AND id = $2 RETURNING *`,
        [tenant.tenantId, bookingId, dto.status],
      );
      return res.rows[0];
    });
  }



  async getResident(tenant: TenantContext, residentId: string) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT r.*, ba.id AS allocation_id, ba.bed_id, ba.start_date, b.bed_number, rm.room_number
         FROM residents r
         LEFT JOIN bed_allocations ba ON ba.resident_id = r.id AND ba.status = 'ACTIVE'
         LEFT JOIN beds b ON b.id = ba.bed_id
         LEFT JOIN rooms rm ON rm.id = b.room_id
         WHERE r.tenant_id = $1 AND r.id = $2 AND r.deleted_at IS NULL`,
        [tenant.tenantId, residentId],
      );
      if (res.rows.length === 0) throw new NotFoundException('Resident not found');
      this.assertPropertyScope(tenant, res.rows[0].property_id);

      const history = await client.query(
        `SELECT * FROM resident_status_history WHERE tenant_id = $1 AND resident_id = $2 ORDER BY changed_at DESC`,
        [tenant.tenantId, residentId],
      );
      return { ...res.rows[0], status_history: history.rows };
    });
  }

  async archiveResident(
    tenant: TenantContext,
    residentId: string,
    actorId: string,
  ) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const cur = await client.query<{ property_id: string; status: string }>(
        `SELECT property_id, status FROM residents WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL`,
        [residentId, tenant.tenantId],
      );
      if (cur.rows.length === 0) throw new NotFoundException('Resident not found');
      this.assertPropertyScope(tenant, cur.rows[0].property_id);

      const res = await client.query(
        `UPDATE residents SET status = 'ARCHIVED', deleted_at = now()
         WHERE tenant_id = $1 AND id = $2 RETURNING id, status, deleted_at`,
        [tenant.tenantId, residentId],
      );
      await client.query(
        `INSERT INTO resident_status_history (tenant_id, resident_id, old_status, new_status, changed_by)
         VALUES ($1, $2, $3, 'ARCHIVED', $4)`,
        [tenant.tenantId, residentId, cur.rows[0].status, actorId],
      );
      return res.rows[0];
    });
  }

  async listAllocations(
    tenant: TenantContext,
    propertyId?: string,
    status?: string,
  ) {
    if (propertyId) this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT ba.*, r.full_name AS resident_name, r.phone AS resident_phone,
                b.bed_number, rm.room_number
         FROM bed_allocations ba
         JOIN residents r ON r.id = ba.resident_id
         JOIN beds b ON b.id = ba.bed_id
         JOIN rooms rm ON rm.id = b.room_id
         WHERE ba.tenant_id = $1
           AND ($2::uuid IS NULL OR ba.property_id = $2)
           AND ($3::uuid[] IS NULL OR ba.property_id = ANY($3::uuid[]))
           AND ($4::text IS NULL OR ba.status = $4)
         ORDER BY ba.created_at DESC`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds, status ?? null],
      );
      return res.rows;
    });
  }

  async transferBed(tenant: TenantContext, dto: TransferBedDto) {
    this.assertPropertyScope(tenant, dto.propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const ended = await client.query(
        `UPDATE bed_allocations
         SET status = 'ENDED', end_date = $3
         WHERE tenant_id = $1 AND resident_id = $2 AND status = 'ACTIVE'
         RETURNING id`,
        [tenant.tenantId, dto.residentId, dto.transferDate],
      );
      if (ended.rows.length === 0) {
        throw new BadRequestException('No active bed allocation found for resident');
      }

      const next = await client.query(
        `INSERT INTO bed_allocations (tenant_id, property_id, resident_id, bed_id, start_date, status)
         VALUES ($1, $2, $3, $4, $5, 'ACTIVE')
         RETURNING *`,
        [
          tenant.tenantId,
          dto.propertyId,
          dto.residentId,
          dto.newBedId,
          dto.transferDate,
        ],
      );
      return next.rows[0];
    });
  }
}
