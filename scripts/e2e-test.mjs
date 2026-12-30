import assert from 'node:assert/strict';

const BASE = process.env.API_BASE || 'http://localhost:3000/api/v1';

async function req(path, { method = 'GET', token, tenantId, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (tenantId) headers['x-tenant-id'] = tenantId;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  return { status: res.status, json };
}

async function run() {
  let passed = 0;
  const pass = (name) => {
    passed++;
    console.log(`PASS [${passed}]: ${name}`);
  };

  // 1. Invalid password -> 401
  const badLogin = await req('/auth/login', {
    method: 'POST',
    body: { identifier: 'root@staysphere.in', password: 'wrongpassword' },
  });
  assert.equal(badLogin.status, 401);
  pass('Invalid login rejected with 401');

  // 2. Root Owner login + Global org access + Audit log
  const rootLogin = await req('/auth/login', {
    method: 'POST',
    body: { identifier: 'root@staysphere.in', password: '12345678' },
  });
  assert.equal(rootLogin.status, 201);
  assert.equal(rootLogin.json.data.user.isRoot, true);
  const rootToken = rootLogin.json.data.accessToken;
  pass('Root Owner login verified');

  const tenants = await req('/platform/tenants', { token: rootToken });
  const urbanStay = tenants.json.data.find((t) => t.slug === 'urban-stay');
  const royalLiving = tenants.json.data.find((t) => t.slug === 'royal-living');
  assert.ok(urbanStay && royalLiving, 'Seeded tenants must exist');

  const rootOrgProps = await req('/properties', {
    token: rootToken,
    tenantId: urbanStay.id,
  });
  assert.equal(rootOrgProps.status, 200);
  assert.ok(rootOrgProps.json.data.length >= 1);
  pass('Root Owner accessed Urban Stay properties globally');

  const orgAudit = await req('/tenant/audit-logs', {
    token: rootToken,
    tenantId: urbanStay.id,
  });
  assert.equal(orgAudit.status, 200);
  pass('Organization audit_logs endpoint verified');

  // 3. Cross-tenant isolation: Royal Living owner cannot access Urban Stay
  const royalLogin = await req('/auth/login', {
    method: 'POST',
    body: { identifier: 'owner@royalliving.in', password: 'OwnerPass@123' },
  });
  assert.equal(royalLogin.status, 201);
  const crossTenant = await req('/properties', {
    token: royalLogin.json.data.accessToken,
    tenantId: urbanStay.id,
  });
  assert.equal(crossTenant.status, 403);
  pass('Cross-tenant access blocked (403 Forbidden)');

  // 4. Property-scoped RBAC: Rahul (Sector 62 Manager) cannot access Sector 18
  const rahulLogin = await req('/auth/login', {
    method: 'POST',
    body: { identifier: 'rahul.mgr@urbanstay.in', password: 'StaffPass@123' },
  });
  assert.equal(rahulLogin.status, 201);
  const rahulToken = rahulLogin.json.data.accessToken;
  const ownerLogin = await req('/auth/login', {
    method: 'POST',
    body: { identifier: 'owner@urbanstay.in', password: 'OwnerPass@123' },
  });
  const ownerToken = ownerLogin.json.data.accessToken;

  const allProps = await req('/properties', {
    token: ownerToken,
    tenantId: urbanStay.id,
  });
  const sector18 = allProps.json.data.find((p) => p.code === 'URB-N18');
  const blockedProp = await req(`/properties/${sector18.id}`, {
    token: rahulToken,
    tenantId: urbanStay.id,
  });
  assert.equal(blockedProp.status, 403);
  pass('Property-level RBAC scope blocked unauthorized property (403)');

  // 5. Double-booking bed prevention (23P01 -> 409 Conflict)
  const sector62 = allProps.json.data.find((p) => p.code === 'URB-N62');
  const beds = await req(`/properties/${sector62.id}/beds`, {
    token: ownerToken,
    tenantId: urbanStay.id,
  });
  const occupiedBed = beds.json.data.find((b) => b.is_occupied);
  const residents = await req(`/residents?propertyId=${sector62.id}`, {
    token: ownerToken,
    tenantId: urbanStay.id,
  });
  const unallocatedRes = residents.json.data.find((r) => !r.bed_id);
  const doubleBook = await req('/allocations', {
    method: 'POST',
    token: ownerToken,
    tenantId: urbanStay.id,
    body: {
      propertyId: sector62.id,
      residentId: unallocatedRes.id,
      bedId: occupiedBed.id,
      startDate: '2027-02-01',
      status: 'ACTIVE',
    },
  });
  assert.equal(doubleBook.status, 409);
  pass('Concurrent/double bed booking blocked with 409 Conflict');

  // 6. Expense self-approval blocked (approved_by <> submitted_by)
  const cats = await req('/expenses/categories', {
    token: ownerToken,
    tenantId: urbanStay.id,
  });
  const newExp = await req('/expenses', {
    method: 'POST',
    token: ownerToken,
    tenantId: urbanStay.id,
    body: {
      propertyId: sector62.id,
      categoryId: cats.json.data[0].id,
      amount: 500,
      expenseDate: '2027-01-12',
      description: 'E2E self-approve test',
    },
  });
  assert.equal(newExp.status, 201);
  const selfApprove = await req(`/expenses/${newExp.json.data.id}/approve`, {
    method: 'PATCH',
    token: ownerToken,
    tenantId: urbanStay.id,
    body: { approvalStatus: 'APPROVED' },
  });
  assert.equal(selfApprove.status, 400);
  pass('Expense self-approval blocked by DB constraint (400)');

  // 7. Full Property CRUD + Search/Status Filter
  const code = `E2E-${Date.now().toString().slice(-4)}`;
  const createdProp = await req('/properties', {
    method: 'POST',
    token: ownerToken,
    tenantId: urbanStay.id,
    body: {
      code,
      name: 'E2E Temp PG',
      propertyType: 'BOYS_PG',
      address: 'Test Addr',
      city: 'Noida',
      state: 'UP',
      pincode: '201301',
    },
  });
  assert.equal(createdProp.status, 201);
  const propId = createdProp.json.data.id;

  const updatedProp = await req(`/properties/${propId}`, {
    method: 'PATCH',
    token: ownerToken,
    tenantId: urbanStay.id,
    body: { name: 'E2E Updated PG' },
  });
  assert.equal(updatedProp.status, 200);
  assert.equal(updatedProp.json.data.name, 'E2E Updated PG');

  const filtered = await req(`/properties?search=${code}&status=ACTIVE`, {
    token: ownerToken,
    tenantId: urbanStay.id,
  });
  assert.equal(filtered.json.data.length, 1);

  const archived = await req(`/properties/${propId}`, {
    method: 'DELETE',
    token: ownerToken,
    tenantId: urbanStay.id,
  });
  assert.equal(archived.status, 200);
  assert.equal(archived.json.data.status, 'ARCHIVED');
  pass('Property Create -> Update -> Filter -> Archive CRUD verified');

  // 8. Metadata dynamic dropdowns check (JWT required)
  const unauthMeta = await req('/metadata/options');
  assert.equal(unauthMeta.status, 401);
  const meta = await req('/metadata/options', { token: ownerToken });
  assert.equal(meta.status, 200);
  assert.ok(meta.json.data.propertyTypes.length >= 5);
  pass('Metadata dynamic dropdowns JWT protection verified');

  console.log(`\nALL ${passed} E2E TEST CASES PASSED!`);
}

run().catch((err) => {
  console.error('E2E TEST FAILED:', err);
  process.exit(1);
});
