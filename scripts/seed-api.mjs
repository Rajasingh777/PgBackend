const BASE = 'http://localhost:3000/api/v1';

async function api(path, { method = 'GET', token, tenantId, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (tenantId) headers['x-tenant-id'] = tenantId;

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(`${method} ${path} failed (${res.status}): ${JSON.stringify(json)}`);
  }
  return json.data;
}

async function main() {
  console.log('1. Seeding RBAC permissions...');
  await api('/permissions/seed', { method: 'POST' });

  console.log('2. Logging in as Root Platform Owner...');
  const rootAuth = await api('/auth/login', {
    method: 'POST',
    body: { identifier: 'root@staysphere.in', password: '12345678' },
  });
  const rootToken = rootAuth.accessToken;

  console.log('3. Setting global platform branding & modules...');
  await api('/platform/settings', {
    method: 'PUT',
    token: rootToken,
    body: {
      key: 'branding',
      value: { appName: 'StaySphere', primaryColor: '#2563EB', supportEmail: 'support@staysphere.in' },
      reason: 'Initial platform branding',
    },
  });
  await api('/platform/settings', {
    method: 'PUT',
    token: rootToken,
    body: {
      key: 'global_modules',
      value: { mess: true, utilities: true, gatePass: true, assets: true, approvals: true },
      reason: 'Enable core SaaS modules',
    },
  });

  console.log('4. Creating 2 platform support users...');
  for (const [email, name, role] of [
    ['support1@staysphere.in', 'Priya Support', 'Support Escalation'],
    ['ops.platform@staysphere.in', 'Rohan Platform Ops', 'Platform Operations'],
  ]) {
    await api('/platform/users', {
      method: 'POST',
      token: rootToken,
      body: { email, fullName: name, password: 'SupportPass@123', roleName: role, reason: 'Platform team onboarding' },
    });
  }

  console.log('5. Creating 4 Organizations (Tenants)...');
  const orgDefs = [
    { name: 'Urban Stay', slug: 'urban-stay', ownerEmail: 'owner@urbanstay.in', ownerFullName: 'Amit Verma', ownerPhone: '+919811001101', planCode: 'BUSINESS' },
    { name: 'Royal Living', slug: 'royal-living', ownerEmail: 'owner@royalliving.in', ownerFullName: 'Rajeshwari Singh', ownerPhone: '+919811001102', planCode: 'GROWTH' },
    { name: 'Metro Nest Co-Living', slug: 'metro-nest', ownerEmail: 'owner@metronest.in', ownerFullName: 'Siddharth Jain', ownerPhone: '+919811001103', planCode: 'STARTER' },
    { name: 'Campus Haven Hostels', slug: 'campus-haven', ownerEmail: 'owner@campushaven.in', ownerFullName: 'Neha Kapoor', ownerPhone: '+919811001104', planCode: 'BUSINESS' },
  ];

  const createdTenants = [];
  for (const org of orgDefs) {
    const t = await api('/platform/tenants', {
      method: 'POST',
      token: rootToken,
      body: {
        ...org,
        ownerPassword: 'OwnerPass@123',
        subscriptionStatus: 'ACTIVE',
        reason: `Onboard ${org.name}`,
      },
    });
    createdTenants.push(t);
  }
  const urbanStayId = createdTenants[0].tenantId;

  console.log('6. Logging in as Urban Stay Owner...');
  const ownerAuth = await api('/auth/login', {
    method: 'POST',
    body: { identifier: 'owner@urbanstay.in', password: 'OwnerPass@123' },
  });
  const ownerToken = ownerAuth.accessToken;

  console.log('7. Creating 4 Properties in Urban Stay...');
  const props = [];
  for (const p of [
    { code: 'URB-N62', name: 'Urban Stay Sector 62', propertyType: 'BOYS_PG', address: 'B-42, Sector 62', city: 'Noida', state: 'Uttar Pradesh', pincode: '201301', contactPhone: '+919811220001', bedCapacityLimit: 120 },
    { code: 'URB-N18', name: 'Urban Stay Sector 18', propertyType: 'GIRLS_PG', address: 'C-14, Sector 18', city: 'Noida', state: 'Uttar Pradesh', pincode: '201301', contactPhone: '+919811220002', bedCapacityLimit: 100 },
    { code: 'URB-GGN', name: 'Urban Stay CyberHub', propertyType: 'COLIVING', address: 'DLF Phase 3, U-Block', city: 'Gurgaon', state: 'Haryana', pincode: '122002', contactPhone: '+919811220003', bedCapacityLimit: 150 },
    { code: 'URB-GN', name: 'Urban Stay Knowledge Park', propertyType: 'STUDENT', address: 'Plot 19, KP-III', city: 'Greater Noida', state: 'Uttar Pradesh', pincode: '201306', contactPhone: '+919811220004', bedCapacityLimit: 130 },
  ]) {
    props.push(await api('/properties', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: p }));
  }
  const prop1 = props[0];

  console.log('8. Creating Custom Roles, Members, and Property-Scoped Assignments...');
  const roleManager = await api('/roles', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { name: 'Property Manager' } });
  const roleFinance = await api('/roles', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { name: 'Finance Manager' } });
  const roleWarden = await api('/roles', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { name: 'Warden' } });
  await api('/roles', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { name: 'Maintenance Staff' } });

  await api(`/roles/${roleManager.id}/permissions`, {
    method: 'PUT', token: ownerToken, tenantId: urbanStayId,
    body: { permissionKeys: ['dashboard.view', 'property.view', 'room.view', 'room.create', 'room.assign', 'resident.view', 'resident.create', 'resident.update', 'complaint.view', 'complaint.resolve', 'expense.create'] },
  });
  await api(`/roles/${roleFinance.id}/permissions`, {
    method: 'PUT', token: ownerToken, tenantId: urbanStayId,
    body: { permissionKeys: ['dashboard.view', 'fee.view', 'fee.create', 'fee.collect', 'fee.refund', 'fee.approve', 'expense.view', 'expense.approve'] },
  });
  await api(`/roles/${roleWarden.id}/permissions`, {
    method: 'PUT', token: ownerToken, tenantId: urbanStayId,
    body: { permissionKeys: ['dashboard.view', 'resident.view', 'complaint.view', 'complaint.resolve'] },
  });

  const mem1 = await api('/tenant/members', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { email: 'rahul.mgr@urbanstay.in', fullName: 'Rahul Sharma', phone: '+919870001111', password: 'StaffPass@123' } });
  const mem2 = await api('/tenant/members', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { email: 'amit.fin@urbanstay.in', fullName: 'Amit Gupta', phone: '+919870002222', password: 'StaffPass@123' } });
  const mem3 = await api('/tenant/members', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { email: 'neha.warden@urbanstay.in', fullName: 'Neha Verma', phone: '+919870003333', password: 'StaffPass@123' } });

  await api('/roles/assign', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { membershipId: mem1.membership_id, roleId: roleManager.id, propertyId: prop1.id } });
  await api('/roles/assign', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { membershipId: mem2.membership_id, roleId: roleFinance.id } });
  await api('/roles/assign', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { membershipId: mem3.membership_id, roleId: roleWarden.id, propertyId: prop1.id } });

  console.log('9. Creating Buildings, Floors, Rooms & Beds in Urban Stay Sector 62...');
  const bldgA = await api(`/properties/${prop1.id}/buildings`, { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { name: 'Block A' } });
  const floor1 = await api(`/properties/${prop1.id}/buildings/${bldgA.id}/floors`, { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { floorNumber: 1 } });
  const floor2 = await api(`/properties/${prop1.id}/buildings/${bldgA.id}/floors`, { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { floorNumber: 2 } });

  const rooms = [];
  for (const [fId, num, cat, cap, rent] of [
    [floor1.id, '101', 'Twin AC', 2, 10500],
    [floor1.id, '102', 'Twin Non-AC', 2, 8500],
    [floor2.id, '201', 'Single AC', 1, 16000],
    [floor2.id, '202', 'Triple AC', 3, 7500],
  ]) {
    rooms.push(await api(`/properties/${prop1.id}/rooms`, {
      method: 'POST', token: ownerToken, tenantId: urbanStayId,
      body: { buildingId: bldgA.id, floorId: fId, roomNumber: num, category: cat, sharingCapacity: cap, baseRent: rent, isAc: cat.includes('AC'), hasAttachedBath: true },
    }));
  }

  const beds = [];
  for (const r of rooms) {
    for (let i = 1; i <= r.sharing_capacity; i++) {
      beds.push(await api(`/properties/${prop1.id}/rooms/${r.id}/beds`, {
        method: 'POST', token: ownerToken, tenantId: urbanStayId,
        body: { bedNumber: `${r.room_number}-${String.fromCharCode(64 + i)}` },
      }));
    }
  }

  console.log('10. Onboarding 5 Residents, 4 Bookings, and 4 Bed Allocations...');
  const residents = [];
  for (const resData of [
    { fullName: 'Aman Gupta', phone: '+919910001001', email: 'aman@gmail.com', guardianName: 'Rajesh Gupta', guardianPhone: '+919910009001', occupation: 'Software Engineer', employerOrCollege: 'TCS Noida' },
    { fullName: 'Karan Malhotra', phone: '+919910001002', email: 'karan@gmail.com', guardianName: 'Vijay Malhotra', guardianPhone: '+919910009002', occupation: 'Product Analyst', employerOrCollege: 'Paytm' },
    { fullName: 'Vikram Singh', phone: '+919910001003', email: 'vikram@gmail.com', guardianName: 'Mahendra Singh', guardianPhone: '+919910009003', occupation: 'B.Tech Student', employerOrCollege: 'JIIT Noida' },
    { fullName: 'Rohan Mehta', phone: '+919910001004', email: 'rohan@gmail.com', guardianName: 'Suresh Mehta', guardianPhone: '+919910009004', occupation: 'QA Engineer', employerOrCollege: 'Infosys' },
    { fullName: 'Arjun Nair', phone: '+919910001005', email: 'arjun@gmail.com', guardianName: 'Mohan Nair', guardianPhone: '+919910009005', occupation: 'MBA Student', employerOrCollege: 'Symbiosis Noida' },
  ]) {
    residents.push(await api('/residents', {
      method: 'POST', token: ownerToken, tenantId: urbanStayId,
      body: { propertyId: prop1.id, ...resData },
    }));
  }

  for (let i = 0; i < 4; i++) {
    const booking = await api('/bookings', {
      method: 'POST', token: ownerToken, tenantId: urbanStayId,
      body: { propertyId: prop1.id, residentId: residents[i].id, bedId: beds[i].id, expectedCheckIn: '2027-01-01', expectedCheckOut: '2027-12-31' },
    });
    await api('/allocations', {
      method: 'POST', token: ownerToken, tenantId: urbanStayId,
      body: { propertyId: prop1.id, residentId: residents[i].id, bedId: beds[i].id, bookingId: booking.id, startDate: '2027-01-01', status: 'ACTIVE' },
    });
  }

  console.log('11. Creating Fee Types, Fee Plans, Dual-Scope Invoices, Payments & Deposits...');
  const ftRent = await api('/finance/fee-types', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { code: 'RENT', name: 'Monthly Rent' } });
  const ftElec = await api('/finance/fee-types', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { code: 'ELECTRICITY', name: 'Electricity Charge' } });
  await api('/finance/fee-types', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { code: 'FOOD', name: 'Mess / Food Plan' } });
  await api('/finance/fee-types', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { code: 'LAUNDRY', name: 'Laundry Service' } });

  await api('/finance/fee-plans', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { propertyId: prop1.id, feeTypeId: ftRent.id, name: 'Twin AC Monthly Rent', amount: 10500, frequency: 'MONTHLY' } });

  const invoices = [];
  for (let i = 0; i < 3; i++) {
    invoices.push(await api('/finance/invoices', {
      method: 'POST', token: ownerToken, tenantId: urbanStayId,
      body: {
        propertyId: prop1.id, billingScope: 'RESIDENT', residentId: residents[i].id,
        invoiceNo: `INV-2027-00${i + 1}`, billingKey: `rent:${residents[i].id}:2027-01`,
        periodStart: '2027-01-01', periodEnd: '2027-01-31', issueDate: '2027-01-01', dueDate: '2027-01-05',
        items: [{ feeTypeId: ftRent.id, description: 'January 2027 Rent', quantity: 1, unitRate: 10500, amount: 10500 }],
      },
    }));
  }
  // Room-wise invoice!
  invoices.push(await api('/finance/invoices', {
    method: 'POST', token: ownerToken, tenantId: urbanStayId,
    body: {
      propertyId: prop1.id, billingScope: 'ROOM', roomId: rooms[0].id,
      invoiceNo: 'INV-2027-ROOM-101', billingKey: `elec:${rooms[0].id}:2027-01`,
      periodStart: '2027-01-01', periodEnd: '2027-01-31', issueDate: '2027-01-01', dueDate: '2027-01-05',
      items: [{ feeTypeId: ftElec.id, description: 'Room 101 Electricity Bill', quantity: 150, unitRate: 9, amount: 1350 }],
    },
  }));

  for (let i = 0; i < 3; i++) {
    await api('/finance/payments', {
      method: 'POST', token: ownerToken, tenantId: urbanStayId,
      body: {
        propertyId: prop1.id, residentId: residents[i].id, amount: i === 2 ? 5000 : 10500,
        method: i === 0 ? 'UPI' : i === 1 ? 'GATEWAY' : 'CASH',
        gateway: i === 1 ? 'razorpay' : undefined,
        gatewayPaymentId: i === 1 ? 'pay_rzp_demo_102' : undefined,
        idempotencyKey: `pay-seed-2027-00${i + 1}`,
        invoiceId: invoices[i].id,
      },
    });
    await api('/finance/deposits/transactions', {
      method: 'POST', token: ownerToken, tenantId: urbanStayId,
      body: {
        residentId: residents[i].id, requiredAmount: 10500, txnType: 'COLLECT', amount: 10500,
        note: 'Security deposit collected at onboarding', idempotencyKey: `dep-seed-00${i + 1}`,
      },
    });
  }

  console.log('12. Creating Vendors, Expense Categories, Expenses & Operations...');
  const v1 = await api('/expenses/vendors', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { name: 'Noida Electricals', phone: '+919811113301' } });
  const v2 = await api('/expenses/vendors', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { name: 'FreshMart Groceries', phone: '+919811113302' } });
  await api('/expenses/vendors', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { name: 'AquaPure RO Services', phone: '+919811113303' } });

  const ec1 = await api('/expenses/categories', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { name: 'Electricity' } });
  const ec2 = await api('/expenses/categories', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { name: 'Grocery' } });
  const ec3 = await api('/expenses/categories', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { name: 'Maintenance' } });

  const exp1 = await api('/expenses', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { propertyId: prop1.id, categoryId: ec1.id, vendorId: v1.id, amount: 4500, expenseDate: '2027-01-05', description: 'DG Diesel & Inverter Check' } });
  await api('/expenses', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { propertyId: prop1.id, categoryId: ec2.id, vendorId: v2.id, amount: 12800, expenseDate: '2027-01-06', description: 'Weekly Kitchen Ration' } });
  await api('/expenses', { method: 'POST', token: ownerToken, tenantId: urbanStayId, body: { propertyId: prop1.id, categoryId: ec3.id, vendorId: v1.id, amount: 1800, expenseDate: '2027-01-07', description: 'Corridor LED Replacement' } });

  // Finance Manager approves owner's expense (approved_by <> submitted_by!)
  const finAuth = await api('/auth/login', { method: 'POST', body: { identifier: 'amit.fin@urbanstay.in', password: 'StaffPass@123' } });
  await api(`/expenses/${exp1.id}/approve`, { method: 'PATCH', token: finAuth.accessToken, tenantId: urbanStayId, body: { approvalStatus: 'APPROVED' } });

  for (const [cat, title, prio] of [
    ['WIFI', 'Slow Wi-Fi on 1st floor', 'HIGH'],
    ['PLUMBING', 'Bathroom tap leaking in Room 102', 'MEDIUM'],
    ['AC', 'AC cooling low in Room 101', 'HIGH'],
    ['HOUSEKEEPING', 'Deep cleaning requested for Room 201', 'LOW'],
  ]) {
    await api('/operations/complaints', {
      method: 'POST', token: ownerToken, tenantId: urbanStayId,
      body: { propertyId: prop1.id, residentId: residents[0].id, roomId: rooms[0].id, category: cat, title, priority: prio },
    });
  }

  for (let i = 0; i < 4; i++) {
    await api('/operations/gate-passes', {
      method: 'POST', token: ownerToken, tenantId: urbanStayId,
      body: { propertyId: prop1.id, residentId: residents[i].id, reason: 'Weekend family visit', exitAt: '2027-01-15T18:00:00Z', expectedReturnAt: '2027-01-17T20:00:00Z' },
    });
    await api('/operations/visitors/log', {
      method: 'POST', token: ownerToken, tenantId: urbanStayId,
      body: { propertyId: prop1.id, residentId: residents[i].id, visitorName: `Visitor ${i + 1}`, visitorPhone: `+91982200100${i}`, purpose: 'Parent / Friend visit' },
    });
    await api('/operations/assets', {
      method: 'POST', token: ownerToken, tenantId: urbanStayId,
      body: { propertyId: prop1.id, roomId: rooms[i].id, categoryName: 'Air Conditioner', assetCode: `AST-AC-10${i + 1}`, name: `Daikin 1.5T AC #${i + 1}`, purchaseCost: 36000 },
    });
  }

  for (const [meal, items] of [
    ['BREAKFAST', 'Aloo Paratha, Curd, Tea'],
    ['LUNCH', 'Dal Makhani, Jeera Rice, 4 Roti, Salad'],
    ['SNACKS', 'Samosa, Green Chutney, Coffee'],
    ['DINNER', 'Paneer Butter Masala, Tandoori Roti, Gulab Jamun'],
  ]) {
    await api('/operations/mess/menus', {
      method: 'POST', token: ownerToken, tenantId: urbanStayId,
      body: { propertyId: prop1.id, menuDate: '2027-01-10', meal, items },
    });
  }

  for (const [code, name, phone, sal] of [
    ['EMP-001', 'Ramesh Yadav', '+919833001001', 18000],
    ['EMP-002', 'Suresh Kumar', '+919833001002', 20000],
    ['EMP-003', 'Mahesh Cook', '+919833001003', 22000],
    ['EMP-004', 'Dinesh Guard', '+919833001004', 16000],
  ]) {
    const emp = await api('/operations/staff/employees', {
      method: 'POST', token: ownerToken, tenantId: urbanStayId,
      body: { employeeCode: code, fullName: name, phone, monthlySalary: sal },
    });
    await api('/operations/staff/attendance', {
      method: 'POST', token: ownerToken, tenantId: urbanStayId,
      body: { employeeId: emp.id, workDate: '2027-01-10', status: 'PRESENT' },
    });
  }

  for (const [title, body] of [
    ['Welcome to Urban Stay Sector 62', 'Biometric gate access is now active from 6 AM to 11 PM.'],
    ['Sunday Special Lunch', 'Chole Bhature & Lassi will be served this Sunday from 12:30 PM.'],
    ['Monthly Rent Reminder', 'Please clear January 2027 dues by 5th January via UPI or App.'],
  ]) {
    await api('/reports/announcements', {
      method: 'POST', token: ownerToken, tenantId: urbanStayId,
      body: { propertyId: prop1.id, title, body },
    });
  }

  const overview = await api(`/reports/overview?propertyId=${prop1.id}`, { token: ownerToken, tenantId: urbanStayId });
  console.log('13. Property Overview Report:', overview);

  const rootDash = await api('/platform/dashboard', { token: rootToken });
  console.log('14. Root Platform Dashboard:', rootDash);

  console.log('✅ All APIs hit and seeded successfully!');
}

main().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});
