# StaySphere Backend (`PgBackend`) — Remaining Production Roadmap

## Completed & Live (90 Swagger Endpoints)
- **Foundation & Security:** Auth (`/auth/*` with Argon2id + refresh token rotation + lockout), PostgreSQL 16 RLS (`staysphere_app`, `staysphere_auth`, `staysphere_platform`), Global Guards & Sanitized Exception Filter.
- **Root Platform Owner (`/platform/*`):** Bootstrap, Dashboard + SaaS Revenue, Tenants CRUD & Status, Global Tenant Access via `TenantGuard` + automatic `platform_audit_logs`, Subscription Plans & `plan_features`, Subscriptions & SaaS Invoices/Payments, Platform Users, Platform Roles & Permissions, Global Settings/Branding/Modules.
- **Organization, RBAC & Inventory:** Tenant Profile/Settings/Subscription/Members (`POST /tenant/members`), Custom Roles & Property-Scoped Assignments, Designations, Properties/Buildings/Floors/Rooms/Beds, Metadata Dynamic Dropdowns (`/metadata/options`).
- **Residents, Finance & Operations:** Residents + KYC Docs + Agreements, Bed-wise Bookings, Transactional Bed Allocations (`23P01`), Checkout Settlement, Dual-Scope Invoices (`RESIDENT` & `ROOM`), Payments/Refunds/Credit Notes/Deposits, Vendors & Expenses, Complaints, Gate Passes, Visitors, Assets & Repairs, Utility Meters & Rates, Mess, Housekeeping, Laundry, Kitchen Stock, Staff Attendance & Leaves, Approvals, Notifications, Reports & Announcements.

---

## Remaining Backend Work (To 100% Production Readiness)

### Sprint 1 — Payment Webhooks & Electricity Auto-Split Billing
1. **Payment Gateway Webhooks (`POST /api/v1/finance/payments/webhooks`):**
   - Razorpay / Cashfree HMAC signature verification.
   - Store & deduplicate in `webhook_events` (`UNIQUE (gateway, event_id)`) for replay protection.
   - Automatically mark `payments` as `SUCCESS` and allocate to invoices inside a transaction.
2. **Electricity Bill Generation & Auto-Split (`POST /api/v1/operations/utilities/electricity-bills`):**
   - Read `meter_readings` + `electricity_rates` for the billing month.
   - Support both `ROOM_INVOICE` (single `ROOM`-scoped invoice) and `RESIDENT_SHARES` (split across active bed occupants in that room) in `electricity_bills` + `electricity_bill_shares`.
3. **Resident Fee Assignments (`POST/GET /api/v1/finance/resident-fee-assignments`):**
   - Link `resident_fee_assignments` (`override_amount`, `effective_from`, `effective_to`) for recurring monthly rent calculation.

### Sprint 2 — S3 Signed URLs, Agreement Signing & Remaining Operation Transitions
4. **S3-Compatible Object Storage Integration (`FilesController`):**
   - Generate real S3/MinIO pre-signed upload (`PUT`) and download (`GET`) URLs for `attachments` (enforcing tenant & property ownership).
5. **Agreement Signing & Asset Transfers:**
   - `PATCH /api/v1/residents/agreements/:agreementId/sign` (transitions `DRAFT -> SIGNED` with `signed_at` & `attachment_id`).
   - `POST /api/v1/operations/assets/:id/transfer` (records `asset_transfers` cross-property move + snapshot).
   - `POST /api/v1/operations/complaints/:id/assign` (`complaint_assignments`) & `PATCH /api/v1/operations/assets/repairs/:id/status`.
   - `PATCH /api/v1/operations/housekeeping/:id/status`, `PATCH /api/v1/operations/laundry/:id/status`, `PATCH /api/v1/operations/staff/leaves/:id/status`.

### Sprint 3 — Redis + BullMQ Background Jobs & Notification Dispatchers
6. **Monthly Recurring Rent Billing Job (`background_jobs`):**
   - BullMQ cron job using `dedupe_key` (`rent:<residentId>:<YYYY-MM>`) to auto-generate monthly `RESIDENT` invoices from `resident_fee_assignments`.
7. **Operational Alerts & Subscription Lifecycle Jobs:**
   - Overdue invoice payment reminders, gate-pass late-return alerts, and subscription grace-period/expiry transitions.
8. **Notification Channels:**
   - Dispatchers for FCM Push, Email, SMS, and WhatsApp checking `notification_preferences` consent before sending.

### Sprint 4 — Security Hardening, Audit Completeness & E2E Test Suite
9. **Tenant Audit Trail (`audit_logs`):**
   - Automatic `audit_logs` recording on sensitive mutations (role/permission changes, checkout, refunds, credit notes, rent updates).
10. **MFA (TOTP) for Privileged Accounts:**
    - Support `users.mfa_enabled` verification for Root Platform Owner and Organization Owners (SRS 2.2 & 10.1).
11. **Automated Jest + Supertest E2E Security & Concurrency Tests:**
    - Tenant A attempting to access/mutate Tenant B (RLS + Guard verification).
    - Property A manager attempting to access Property B.
    - Concurrent bed allocation race test (only 1 succeeds, 2nd fails with `409` / `23P01`).
    - Immediate rejection after permission revocation.
    - Payment webhook replay & idempotency verification.
