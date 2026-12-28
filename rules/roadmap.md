# StaySphere — UI-Aligned Backend & Frontend Roadmap

## Already Built & Ready (57 Endpoints)
- **Foundation:** Auth (`/auth/*`), Root Platform Owner (`/platform/*`), Organization/Tenant (`/tenant/*`), Custom RBAC (`/roles/*`, `/permissions/*`), Properties/Buildings/Floors/Rooms/Beds (`/properties/*`).
- **Core Operations & Finance:** Residents/Bookings/Allocations/Checkout (`/residents/*`, `/bookings`, `/allocations`), Dual-scope Invoices/Payments/Refunds/Credit Notes/Deposits (`/finance/*`), Vendors/Expenses (`/expenses/*`), Complaints/Gate Passes/Visitors/Assets/Meter Readings/Mess/Staff (`/operations/*`), Reports & Announcements (`/reports/*`).

---

## Remaining Backend Roadmap (In UI Build Sequence)

### Sprint A — Resident Onboarding & Room Operations (Web + Resident App)
1. **Attachments & Signed URLs (`/files`):** Upload/download metadata in `attachments` for IDs, agreements, expense bills, and complaint photos.
2. **Resident Documents & Agreements (`/residents/:id/documents`, `/residents/:id/agreements`):** KYC document upload/verification (`resident_documents`) and digital agreement versioning/signing (`resident_agreements`).
3. **Resident Self-Service & Mobile Endpoints (`/operations/gate-passes`, `/operations/visitors`, `/operations/complaints`):** List endpoints (`GET` for gate passes, visitor logs, mess menus, housekeeping, laundry) so Resident & Staff UIs can render tables/lists cleanly.

### Sprint B — Utilities, Asset Repairs & Daily Staff Operations (Property Manager UI + Staff App)
4. **Electricity Rates, Meters & Auto-Split Billing (`/operations/utilities/*`):** Manage `electricity_rates`, `utility_meters`, and generate `electricity_bills` (`ROOM_INVOICE` vs `RESIDENT_SHARES`) + `electricity_bill_shares` linked to `invoices`.
5. **Asset Repairs & Transfers (`/operations/assets/repairs`, `/operations/assets/transfers`):** Full repair lifecycle (`REQUESTED -> APPROVED -> IN_PROGRESS -> COMPLETED`) and cross-property asset transfers.
6. **Housekeeping, Laundry, Kitchen Stock & Leave (`/operations/housekeeping`, `/operations/laundry`, `/operations/kitchen`, `/operations/staff/leaves`):** Complete operational coverage for Staff App & Warden UI.

### Sprint C — Payments Automation, Approvals & SaaS Billing (Finance & Owner UI)
7. **Payment Gateway Webhooks (`/finance/payments/webhooks`):** Razorpay/Cashfree signature verification + `webhook_events` replay protection.
8. **Multi-Step Approval Engine (`/approvals/*`):** Configurable `approval_workflows`, `approval_steps`, `approval_requests` (e.g., expenses > ₹5,000 manager, > ₹20,000 owner, deposit refunds).
9. **Organization SaaS Billing (`/platform/subscriptions/*`, `/tenant/subscription/invoices`):** `subscription_invoices` & `subscription_payments` for plan upgrades/renewals.

### Sprint D — Notifications, Background Jobs & Production Hardening
10. **Notifications & Preferences (`/notifications/*`):** `notification_templates`, `notifications`, `notification_preferences` (Push/Email/SMS/WhatsApp).
11. **BullMQ Background Jobs:** Monthly recurring rent invoice generation & overdue payment reminders (`background_jobs`).
12. **E2E & Security Test Suite:** Automated Jest + Supertest tests for Tenant A vs Tenant B isolation, bed double-booking concurrency (`23P01`), revoked permissions, and checkout settlement.
