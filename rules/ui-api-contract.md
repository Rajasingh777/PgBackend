# StaySphere — Exact UI Request & Response Field Contract

**Global Rules:**
- **Base URL:** `http://localhost:3000/api/v1`
- **Response Wrapper:** `{ success: boolean, statusCode: number, message: string, data: T | null, errors: unknown }`
- **Request Bodies:** `camelCase`
- **Response Objects (from PostgreSQL):** `snake_case`
- **Tenant Header:** `x-tenant-id: <tenant_uuid>` (required on all `/tenant/*`, `/roles/*`, `/designations`, `/properties/*`, `/files/*`, `/residents/*`, `/bookings`, `/allocations`, `/finance/*`, `/expenses/*`, `/operations/*`, `/approvals/*`, `/notifications/*`, `/reports/*`)

---

## 1. Auth (`/auth/*`)
- **POST `/auth/login`**
  - Body: `{ identifier, password }`
  - Response `data`: `{ accessToken, refreshToken, user: { id, email, phone, isPlatformUser, isRoot } }`
- **POST `/auth/register`**
  - Body: `{ email, phone?, fullName, password }`
- **GET `/auth/me`**
  - Response `data`: `{ user: { id, email, phone, status, full_name, avatar_key }, memberships: [{ tenant_id, is_owner, status }], platformUser: { id, is_root, status } | null }`

## 2. Root Platform Owner (`/platform/*`)
- **GET `/platform/dashboard`**
  - Response `data`: `{ total_tenants, active_tenants, total_properties, total_beds, total_residents, total_subscription_revenue }`
- **GET `/platform/tenants`**
  - Response `data[]`: `{ id, name, slug, status, created_at, plan_code, subscription_status, property_count }`
- **POST `/platform/tenants`**
  - Body: `{ name, slug, ownerEmail, ownerFullName, ownerPhone?, ownerPassword, planCode, subscriptionStatus, reason }`
- **PATCH `/platform/tenants/:tenantId/status`**
  - Body: `{ status, reason }`
- **GET/PUT `/platform/tenants/:tenantId/modules`**
  - PUT Body: `{ modules: Record<string, boolean>, reason }`
- **GET/POST `/platform/subscription-plans`**
  - POST Body: `{ code, name, monthlyPrice?, isActive?, reason }`
- **PUT `/platform/subscription-plans/:planId/features`**
  - Body: `{ features: [{ featureKey, enabled, limitValue? }], reason }`
- **GET `/platform/subscriptions`**
  - Response `data[]`: `{ id, tenant_id, plan_id, status, starts_at, ends_at, tenant_name, tenant_slug, plan_code, plan_name }`
- **GET/POST `/platform/users`**
  - POST Body: `{ email, fullName, password, roleName?, reason }`
  - GET `data[]`: `{ id, user_id, is_root, status, created_at, email, full_name, roles: string[] }`
- **GET/PUT `/platform/settings`**
  - PUT Body: `{ key, value: object, reason }`
- **GET `/platform/audit-logs`**
  - Response `data[]`: `{ id, platform_user_id, tenant_id, action, resource_type, resource_id, reason, request_id, ip, created_at }`

## 3. Organization, Context, Members & RBAC
- **GET `/tenant/context`**
  - Response `data`: `{ tenant: { id, name, slug, status, timezone, currency, settings }, isOwner, permissions: string[], enabledModules: Record<string, boolean>, properties: [{ id, code, name, property_type, city, status }] }`
- **GET/PATCH `/tenant/profile`** -> PATCH Body: `{ name? }`
- **GET/PATCH `/tenant/settings`** -> PATCH Body: `{ timezone?, currency?, agreementRequired?, settings? }`
- **GET `/tenant/subscription`**
  - Response `data`: `{ subscription: { id, status, starts_at, ends_at, plan_code, plan_name, monthly_price, currency }, usage: { properties_used, beds_used, members_used } }`
- **GET/POST `/tenant/members`**
  - GET `data[]`: `{ membership_id, user_id, is_owner, status, created_at, email, phone, full_name }`
  - POST Body: `{ email, fullName, phone?, password }`
- **GET/POST `/roles`**, **PUT `/roles/:roleId/permissions`**, **POST `/roles/assign`**, **GET `/roles/assignments`**
  - POST `/roles` Body: `{ name }` -> `{ id, name, is_system_role }`
  - PUT `/roles/:roleId/permissions` Body: `{ permissionKeys: string[] }`
  - POST `/roles/assign` Body: `{ membershipId, roleId, propertyId? }`
- **GET/POST `/designations`** -> POST Body: `{ name }`

## 4. Properties, Buildings, Floors, Rooms & Beds (`/properties/*`)
- **GET/POST `/properties`**
  - POST Body: `{ code, name, propertyType, address, city, state, pincode, contactPhone?, bedCapacityLimit? }`
  - GET `data[]`: `{ id, code, name, property_type, address, city, state, pincode, contact_phone, bed_capacity_limit, status, created_at }`
- **GET/POST `/properties/:propertyId/buildings`** -> POST Body: `{ name }`
- **GET/POST `/properties/:propertyId/buildings/:buildingId/floors`** -> POST Body: `{ floorNumber }`
- **GET/POST `/properties/:propertyId/rooms`**
  - POST Body: `{ buildingId, floorId, roomNumber, category?, sharingCapacity, baseRent, isAc?, hasAttachedBath? }`
  - GET `data[]`: `{ id, property_id, building_id, floor_id, room_number, category, sharing_capacity, base_rent, is_ac, has_attached_bath, status, building_name, floor_number }`
- **GET `/properties/:propertyId/beds`** & **POST `/properties/:propertyId/rooms/:roomId/beds`**
  - POST Body: `{ bedNumber }`
  - GET `data[]`: `{ id, property_id, room_id, bed_number, status, room_number, is_occupied }`

## 5. Residents, Documents, Agreements, Bookings, Allocations & Checkout
- **GET/POST `/residents`**
  - POST Body: `{ propertyId, fullName, phone, email?, dateOfBirth?, guardianName?, guardianPhone?, occupation?, employerOrCollege? }`
  - GET `data[]`: `{ id, property_id, full_name, phone, email, occupation, employer_or_college, status, created_at, bed_id, bed_number, room_number }`
- **PATCH `/residents/:id/status`** -> Body: `{ status }`
- **POST `/files/attachments`** -> Body: `{ fileName, mimeType, sizeBytes }` -> `{ id, storage_key, file_name, ... }`
- **GET/POST `/residents/:id/documents`** -> POST Body: `{ documentType, maskedNumber?, attachmentId }`
- **GET/POST `/residents/:id/agreements`** -> POST Body: `{ startDate, endDate?, attachmentId? }`
- **GET/POST `/bookings`** -> POST Body: `{ propertyId, residentId, bedId, expectedCheckIn, expectedCheckOut? }`
- **POST `/allocations`** -> Body: `{ propertyId, residentId, bedId, bookingId?, startDate, endDate?, status: 'HELD'|'ACTIVE', holdExpiresAt? }`
- **POST `/residents/:id/checkout`** -> Body: `{ endDate, damageCharges? }`

## 6. Finance & Expenses (`/finance/*`, `/expenses/*`)
- **GET/POST `/finance/fee-types`** -> POST Body: `{ code, name }`
- **GET/POST `/finance/fee-plans`** -> POST Body: `{ propertyId, feeTypeId, name, amount, frequency }`
- **GET/POST `/finance/invoices`**
  - POST Body: `{ propertyId, billingScope: 'RESIDENT'|'ROOM', residentId?, roomId?, invoiceNo, billingKey?, periodStart?, periodEnd?, issueDate, dueDate, items: [{ feeTypeId, description, quantity, unitRate, amount }] }`
  - GET `data[]`: `{ id, property_id, billing_scope, resident_id, room_id, invoice_no, issue_date, due_date, total_amount, status, outstanding }`
- **POST `/finance/payments`** -> Body: `{ propertyId, residentId, amount, method, gateway?, gatewayPaymentId?, idempotencyKey, invoiceId? }`
- **POST `/finance/refunds`** -> Body: `{ paymentId, amount, reason, idempotencyKey }`
- **POST `/finance/credit-notes`** -> Body: `{ invoiceId, noteNo, amount, reason }`
- **GET `/finance/deposits/:residentId`** & **POST `/finance/deposits/transactions`** -> POST Body: `{ residentId, requiredAmount?, txnType: 'COLLECT'|'DEDUCT'|'REFUND', amount, note?, idempotencyKey }`
- **GET/POST `/expenses/vendors`** -> POST Body: `{ name, phone? }`
- **GET/POST `/expenses/categories`** -> POST Body: `{ name }`
- **GET/POST `/expenses`** -> POST Body: `{ propertyId, categoryId, vendorId?, amount, expenseDate, description? }`
- **PATCH `/expenses/:id/approve`** -> Body: `{ approvalStatus: 'APPROVED'|'REJECTED' }`
- **POST `/expenses/vendor-payments`** -> Body: `{ expenseId, amount, paidOn, reference?, idempotencyKey }`

## 7. Operations, Approvals, Notifications & Reports
- **GET/POST `/operations/complaints`** -> POST Body: `{ propertyId, residentId?, roomId?, category, title, description?, priority? }`
- **PATCH `/operations/complaints/:id/status`** -> Body: `{ status, comment }`
- **GET/POST `/operations/gate-passes`** -> POST Body: `{ propertyId, residentId, reason, exitAt, expectedReturnAt }`
- **PATCH `/operations/gate-passes/:id/status`** -> Body: `{ status }`
- **GET `/operations/visitors`** & **POST `/operations/visitors/log`** -> POST Body: `{ propertyId, residentId, visitorName, visitorPhone?, purpose? }`
- **GET/POST `/operations/assets`**, **GET `/operations/assets/categories`**, **GET/POST `/operations/assets/repairs`**
- **GET/POST `/operations/utilities/meters`**, **POST `/operations/utilities/rates`**, **POST `/operations/utilities/meter-readings`**
- **GET/POST `/operations/mess/menus`** -> POST Body: `{ propertyId, menuDate, meal, items }`
- **GET/POST `/operations/housekeeping`**, **GET/POST `/operations/laundry`**, **GET/POST `/operations/kitchen/items`**, **POST `/operations/kitchen/transactions`**
- **GET/POST `/operations/staff/employees`**, **POST `/operations/staff/attendance`**, **GET/POST `/operations/staff/leaves`**
- **GET/POST `/approvals/workflows`**, **GET/POST `/approvals/requests`**, **PATCH `/approvals/requests/:id/decide`**
- **GET `/notifications`**, **PATCH `/notifications/:id/read`**, **PUT `/notifications/preferences`**
- **GET `/reports/overview`** -> `{ total_properties, total_beds, occupied_beds, total_collected, total_outstanding, total_approved_expenses, open_complaints }`
- **GET/POST `/reports/announcements`** -> POST Body: `{ propertyId?, title, body }`
