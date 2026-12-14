import fs from 'fs';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

// Force in-memory PostgreSQL (PGlite) for isolated, deterministic tests
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
process.env.PGLITE_DATA_DIR = 'memory://';
process.env.TEST_SEED_PASSWORD = 'TestDevPass123!';

import { createApp } from '../src/app.js';
import { closeDatabase, getPrisma, initDatabase } from '../src/db/index.js';
import { seedDatabaseIfEmpty } from '../src/db/seed.js';

const app = createApp();

let developerToken = '';
let managerToken = '';
let hostelManagerToken = '';
let chefToken = '';
let customerToken = '';

beforeAll(async () => {
  await initDatabase();
  await seedDatabaseIfEmpty(true);
});

afterAll(async () => {
  await closeDatabase();
});

describe('QResto Multi-Property & RBAC Integration Tests', () => {
  it('GET /api/health returns ok with PostgreSQL + Prisma engine', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toContain('Prisma');

    const prisma = await getPrisma();
    const restCount = await prisma.restaurant.count();
    const invCount = await prisma.inventory.count();
    expect(restCount).toBeGreaterThanOrEqual(3);
    expect(invCount).toBeGreaterThanOrEqual(10);
  });

  it('Authenticates Developer (via Login ID), Manager (via MGR ID), Chef (via Email), and Customer', async () => {
    const devRes = await request(app)
      .post('/api/auth/login')
      .send({ identifier: 'DEV-MASTER', password: 'TestDevPass123!', role: 'DEVELOPER' });
    expect(devRes.status).toBe(200);
    expect(devRes.body.user.role).toBe('DEVELOPER');
    developerToken = devRes.body.token;

    const mgrRes = await request(app)
      .post('/api/auth/login')
      .send({ identifier: 'MGR-REST01', password: 'TestDevPass123!', role: 'MANAGER' });
    expect(mgrRes.status).toBe(200);
    expect(mgrRes.body.user.role).toBe('MANAGER');
    expect(mgrRes.body.user.restaurantId).toBe('REST001');
    managerToken = mgrRes.body.token;

    const hostelMgrRes = await request(app)
      .post('/api/auth/login')
      .send({ identifier: 'MGR-HOST01', password: 'TestDevPass123!', role: 'MANAGER' });
    expect(hostelMgrRes.status).toBe(200);
    expect(hostelMgrRes.body.user.restaurantId).toBe('REST002');
    hostelManagerToken = hostelMgrRes.body.token;

    const chefRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'chef@smartserve.ai', password: 'TestDevPass123!', role: 'CHEF' });
    expect(chefRes.status).toBe(200);
    expect(chefRes.body.user.role).toBe('CHEF');
    chefToken = chefRes.body.token;

    const custRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'customer@smartserve.ai', password: 'TestDevPass123!', role: 'CUSTOMER' });
    expect(custRes.status).toBe(200);
    expect(custRes.body.user.role).toBe('CUSTOMER');
    customerToken = custRes.body.token;
  });

  it('Separates Developer & Manager powers and enforces strict single-property isolation', async () => {
    // Public user cannot self-register as MANAGER or DEVELOPER
    const mgrSelfReg = await request(app).post('/api/auth/register').send({
      name: 'Mallory',
      email: 'mallory@evil.com',
      password: 'password123',
      role: 'MANAGER',
      restaurantId: 'REST001',
    });
    expect(mgrSelfReg.status).toBe(400);

    // Manager CANNOT access Developer Console or create properties
    const mgrDevOverview = await request(app)
      .get('/api/developer/overview')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(mgrDevOverview.status).toBe(403);

    const mgrCreateRest = await request(app)
      .post('/api/restaurants')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ name: 'Unauthorized Hotel', type: 'HOTEL' });
    expect(mgrCreateRest.status).toBe(403);

    // Hostel Manager cannot view REST001 analytics, orders, payments, or create REST001 chefs
    const crossAnalytics = await request(app)
      .get('/api/analytics/sales?restaurantId=REST001')
      .set('Authorization', `Bearer ${hostelManagerToken}`);
    expect(crossAnalytics.status).toBe(403);

    const crossOrders = await request(app)
      .get('/api/orders/restaurant/REST001')
      .set('Authorization', `Bearer ${hostelManagerToken}`);
    expect(crossOrders.status).toBe(403);

    const crossPayments = await request(app)
      .get('/api/payments/restaurant/REST001')
      .set('Authorization', `Bearer ${hostelManagerToken}`);
    expect(crossPayments.status).toBe(403);

    const crossChef = await request(app)
      .post('/api/auth/chefs')
      .set('Authorization', `Bearer ${hostelManagerToken}`)
      .send({
        name: 'Rogue Chef',
        email: 'rogue@smartserve.ai',
        password: 'password123',
        restaurantId: 'REST001',
      });
    expect(crossChef.status).toBe(403);

    // Hostel Manager user list excludes REST001 staff & contains no loginId for chefs
    const usersRes = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${hostelManagerToken}`);
    expect(usersRes.status).toBe(200);
    expect(usersRes.body.users.some((u: any) => u.email === 'chef@smartserve.ai')).toBe(false);
    expect(usersRes.body.users.every((u: any) => u.loginId === undefined)).toBe(true);
  });

  it('Enforces Manager-only Chef creation, Chef access request approval, and Chef password reset', async () => {
    // Developer cannot create Chefs directly (Chefs are managed strictly by Property Manager)
    const devCreateChef = await request(app)
      .post('/api/auth/chefs')
      .set('Authorization', `Bearer ${developerToken}`)
      .send({
        name: 'Blocked Dev Chef',
        email: 'devchef@smartserve.ai',
        password: 'password123',
        restaurantId: 'REST001',
      });
    expect(devCreateChef.status).toBe(403);

    // Chef submits self-request for REST001 -> initially PENDING
    const reqRes = await request(app).post('/api/auth/chef-request').send({
      name: 'Chef Arjun',
      email: 'arjun.chef@smartserve.ai',
      password: 'ChefPass123!',
      restaurantId: 'REST001',
      phone: '9999999999',
    });
    expect(reqRes.status).toBe(201);

    // Pending chef cannot log in before Manager accepts
    const blockedLogin = await request(app).post('/api/auth/login').send({
      identifier: 'arjun.chef@smartserve.ai',
      password: 'ChefPass123!',
      role: 'CHEF',
    });
    expect(blockedLogin.status).toBe(403);
    expect(blockedLogin.body.code).toBe('PENDING_APPROVAL');

    // Manager sees pending request and clicks Accept Request (APPROVE)
    const listRes = await request(app)
      .get('/api/auth/users?role=CHEF')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(listRes.status).toBe(200);
    const pendingChef = listRes.body.users.find((u: any) => u.email === 'arjun.chef@smartserve.ai');
    expect(pendingChef).toBeTruthy();
    expect(pendingChef.approvalStatus).toBe('PENDING');

    const approveRes = await request(app)
      .patch(`/api/auth/chefs/${pendingChef.userId}/decision`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ decision: 'APPROVE' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.user.approvalStatus).toBe('APPROVED');

    // Manager resets password & Chef logs in with email + new password
    const resetRes = await request(app)
      .patch(`/api/auth/chefs/${pendingChef.userId}/password`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ newPassword: 'NewChefPass123!' });
    expect(resetRes.status).toBe(200);

    const chefOk = await request(app).post('/api/auth/login').send({
      identifier: 'arjun.chef@smartserve.ai',
      password: 'NewChefPass123!',
      role: 'CHEF',
    });
    expect(chefOk.status).toBe(200);
    expect(chefOk.body.user.role).toBe('CHEF');

    // Clean up test chef
    await request(app)
      .delete(`/api/auth/users/${pendingChef.userId}`)
      .set('Authorization', `Bearer ${managerToken}`);
  });

  it('Blocks customers from Chef and Manager management endpoints', async () => {
    const dishAttempt = await request(app)
      .post('/api/menu/dish')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        restaurantId: 'REST001',
        categoryId: 'CAT003',
        name: 'Hack Dish',
        price: 1,
        prepTimeMinutes: 5,
      });
    expect(dishAttempt.status).toBe(403);

    const analyticsAttempt = await request(app)
      .get('/api/analytics/sales?restaurantId=REST001')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(analyticsAttempt.status).toBe(403);

    const qrAttempt = await request(app)
      .post('/api/qr/generate')
      .set('Authorization', `Bearer ${chefToken}`)
      .send({ restaurantId: 'REST001', targetType: 'TABLE', targetId: 'TABLE99' });
    expect(qrAttempt.status).toBe(403);
  });

  it('Loads live menu with verified QR table identification (/menu/REST001/TABLE05)', async () => {
    const res = await request(app).get('/api/menu/REST001?tableId=TABLE05&scan=1');
    expect(res.status).toBe(200);
    expect(res.body.restaurant.restaurantId).toBe('REST001');
    expect(res.body.location.verified).toBe(true);
    expect(res.body.location.id).toBe('TABLE05');

    const paneer = res.body.dishes.find((d: any) => d.dishId === 'FOOD101');
    expect(paneer).toBeTruthy();
    expect(typeof paneer.id).toBe('number');
  });

  it('Chef updates dish code & price while preserving permanent DB ID and existing order snapshots', async () => {
    const snapOrderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        restaurantId: 'REST001',
        tableOrRoomId: 'TABLE05',
        items: [{ dishId: 'FOOD101', quantity: 1 }],
        paymentMethod: 'CASH',
      });
    expect(snapOrderRes.status).toBe(201);
    const snapOrderId = snapOrderRes.body.order.orderId;

    const beforeMenuRes = await request(app).get('/api/menu/REST001');
    const initialCount = beforeMenuRes.body.dishes.length;
    const paneerBefore = beforeMenuRes.body.dishes.find((d: any) => d.dishId === 'FOOD101');
    const originalDbId = paneerBefore.id;

    const editRes = await request(app)
      .put('/api/menu/dish/FOOD101')
      .set('Authorization', `Bearer ${chefToken}`)
      .send({ dishCode: 'PBM-101', price: 200 });
    expect(editRes.status).toBe(200);
    expect(editRes.body.dish.id).toBe(originalDbId);
    expect(editRes.body.dish.dishId).toBe('PBM-101');
    expect(editRes.body.dish.price).toBe(200);

    const oldOrderRes = await request(app).get(`/api/orders/${snapOrderId}`);
    expect(oldOrderRes.status).toBe(200);
    expect(oldOrderRes.body.order.items[0].dishId).toBe('FOOD101');
    expect(oldOrderRes.body.order.items[0].unitPrice).toBe(180);

    const afterMenuRes = await request(app).get('/api/menu/REST001');
    expect(afterMenuRes.body.dishes.length).toBe(initialCount);

    const restoreCodeRes = await request(app)
      .put('/api/menu/dish/PBM-101')
      .set('Authorization', `Bearer ${chefToken}`)
      .send({ dishCode: 'FOOD101', price: 200 });
    expect(restoreCodeRes.status).toBe(200);
    expect(restoreCodeRes.body.dish.id).toBe(originalDbId);

    const unavailRes = await request(app)
      .put('/api/menu/dish/FOOD101/availability')
      .set('Authorization', `Bearer ${chefToken}`)
      .send({ availability: 'UNAVAILABLE' });
    expect(unavailRes.status).toBe(200);

    const blockedOrder = await request(app).post('/api/orders').send({
      restaurantId: 'REST001',
      tableOrRoomId: 'TABLE05',
      items: [{ dishId: 'FOOD101', quantity: 1 }],
      paymentMethod: 'CASH',
    });
    expect(blockedOrder.status).toBe(400);
    expect(blockedOrder.body.code).toBe('DISH_UNAVAILABLE');

    await request(app)
      .put('/api/menu/dish/FOOD101/availability')
      .set('Authorization', `Bearer ${chefToken}`)
      .send({ availability: 'AVAILABLE', stockQuantity: 40 });
  });

  it('Chef can create and delete a dish', async () => {
    const createRes = await request(app)
      .post('/api/menu/dish')
      .set('Authorization', `Bearer ${chefToken}`)
      .send({
        dishId: 'FOOD999',
        restaurantId: 'REST001',
        categoryId: 'CAT004',
        name: 'Test Samosa Plate',
        description: 'Crispy hot samosas',
        price: 60,
        prepTimeMinutes: 10,
      });
    expect(createRes.status).toBe(201);

    const delRes = await request(app)
      .delete('/api/menu/dish/FOOD999')
      .set('Authorization', `Bearer ${chefToken}`);
    expect(delRes.status).toBe(200);
  });

  it('Restores stock when a Chef cancels/rejects an order and enforces valid transitions', async () => {
    const beforeDish = await request(app).get('/api/menu/dish/FOOD102');
    const stockBefore = beforeDish.body.dish.stockQuantity;

    const orderRes = await request(app).post('/api/orders').send({
      restaurantId: 'REST001',
      tableOrRoomId: 'TABLE05',
      items: [{ dishId: 'FOOD102', quantity: 3 }],
      paymentMethod: 'CASH',
    });
    expect(orderRes.status).toBe(201);
    const orderId = orderRes.body.order.orderId;

    const duringDish = await request(app).get('/api/menu/dish/FOOD102');
    expect(duringDish.body.dish.stockQuantity).toBe(stockBefore - 3);

    const cancelRes = await request(app)
      .put(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${chefToken}`)
      .send({ status: 'CANCELLED' });
    expect(cancelRes.status).toBe(200);

    const afterDish = await request(app).get('/api/menu/dish/FOOD102');
    expect(afterDish.body.dish.stockQuantity).toBe(stockBefore);

    const invalidRes = await request(app)
      .put(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${chefToken}`)
      .send({ status: 'ACCEPTED' });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('Places order transactionally with service charge, prevents duplicates, verifies Razorpay order ID binding, and tracks status', async () => {
    const badTable = await request(app).post('/api/orders').send({
      restaurantId: 'REST001',
      tableOrRoomId: 'INVALID99',
      items: [{ dishId: 'FOOD101', quantity: 1 }],
      paymentMethod: 'CASH',
    });
    expect(badTable.status).toBe(400);

    await request(app)
      .put('/api/restaurants/REST001/settings')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ serviceChargeRate: 5 });

    const payload = {
      restaurantId: 'REST001',
      tableOrRoomId: 'TABLE05',
      customerName: 'Test Diner',
      paymentMethod: 'RAZORPAY',
      idempotencyKey: 'test-idem-key-123',
      items: [{ dishId: 'FOOD101', quantity: 2 }],
    };

    const orderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send(payload);
    expect(orderRes.status).toBe(201);
    expect(orderRes.body.order.subtotal).toBe(400);
    expect(orderRes.body.order.taxAmount).toBe(20);
    expect(orderRes.body.order.serviceChargeAmount).toBe(20);
    expect(orderRes.body.order.totalAmount).toBe(440);
    const orderId = orderRes.body.order.orderId;
    const rpOrderId = orderRes.body.razorpay.razorpayOrderId;

    const dupRes = await request(app).post('/api/orders').send(payload);
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.deduplicated).toBe(true);

    const spoofRes = await request(app)
      .post(`/api/orders/${orderId}/verify-payment`)
      .send({
        razorpayOrderId: 'order_demo_spoofed_123',
        razorpayPaymentId: 'pay_demo_test_001',
        razorpaySignature: 'DEMO_VERIFIED_SIGNATURE',
      });
    expect(spoofRes.status).toBe(400);

    const verifyRes = await request(app)
      .post(`/api/orders/${orderId}/verify-payment`)
      .send({
        razorpayOrderId: rpOrderId,
        razorpayPaymentId: 'pay_demo_test_001',
        razorpaySignature: 'DEMO_VERIFIED_SIGNATURE',
      });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.order.paymentStatus).toBe('PAID');

    const myOrdersRes = await request(app)
      .get('/api/orders/my')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(myOrdersRes.status).toBe(200);
    expect(myOrdersRes.body.orders.some((o: any) => o.orderId === orderId)).toBe(true);

    for (const status of ['ACCEPTED', 'PREPARING', 'READY_TO_SERVE', 'SERVED']) {
      const stRes = await request(app)
        .put(`/api/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${chefToken}`)
        .send({ status });
      expect(stRes.status).toBe(200);
    }

    await request(app)
      .put('/api/restaurants/REST001/settings')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ serviceChargeRate: 0 });
  });

  it('Supports customer reviews, Manager QR bulk generation, payment management, and analytics', async () => {
    const revRes = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        restaurantId: 'REST001',
        dishId: 'FOOD101',
        rating: 5,
        comment: '<b>Superb</b> butter paneer!',
      });
    expect(revRes.status).toBe(201);
    expect(revRes.body.review.comment).toBe('Superb butter paneer!');

    const qrRes = await request(app)
      .post('/api/qr/generate')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        restaurantId: 'REST001',
        targetType: 'ROOM',
        targetId: 'ROOM305',
        targetLabel: 'Room 305',
      });
    expect(qrRes.status).toBe(201);
    expect(qrRes.body.qrCode.targetUrl).toBe('/menu/REST001/ROOM305');

    const bulkQrRes = await request(app)
      .post('/api/qr/generate-all')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ restaurantId: 'REST001' });
    expect(bulkQrRes.status).toBe(201);

    const payListRes = await request(app)
      .get('/api/payments/restaurant/REST001')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(payListRes.status).toBe(200);
    const pendingCash = payListRes.body.payments.find((p: any) => p.status === 'PENDING');
    expect(pendingCash).toBeTruthy();

    const markPaidRes = await request(app)
      .put(`/api/payments/${pendingCash.paymentId}/status`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ status: 'PAID' });
    expect(markPaidRes.status).toBe(200);

    const salesRes = await request(app)
      .get('/api/analytics/sales?restaurantId=REST001')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(salesRes.status).toBe(200);
    expect(salesRes.body.summary.totalOrders).toBeGreaterThanOrEqual(4);

    const astRes = await request(app).post('/api/assistance').send({
      restaurantId: 'REST001',
      tableOrRoomId: 'TABLE05',
      requestType: 'WATER_REFILL',
      message: 'Need two glasses of water',
    });
    expect(astRes.status).toBe(201);
  });

  it('Allows Manager to remove Chef and Customer accounts with tenant isolation', async () => {
    const newChefRes = await request(app)
      .post('/api/auth/chefs')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        name: 'Temp Chef',
        email: 'tempchef@smartserve.ai',
        password: 'password123',
        restaurantId: 'REST001',
      });
    expect(newChefRes.status).toBe(201);
    const tempChefId = newChefRes.body.user.userId;

    const newCustRes = await request(app).post('/api/auth/register').send({
      name: 'Temp Customer',
      email: 'tempcust@smartserve.ai',
      password: 'password123',
      role: 'CUSTOMER',
      restaurantId: 'REST001',
    });
    expect(newCustRes.status).toBe(201);
    const tempCustId = newCustRes.body.user.userId;
    const tempCustToken = newCustRes.body.token;

    const crossDeleteChef = await request(app)
      .delete(`/api/auth/users/${tempChefId}`)
      .set('Authorization', `Bearer ${hostelManagerToken}`);
    expect(crossDeleteChef.status).toBe(403);

    const crossDeleteCust = await request(app)
      .delete(`/api/auth/users/${tempCustId}`)
      .set('Authorization', `Bearer ${hostelManagerToken}`);
    expect(crossDeleteCust.status).toBe(403);

    const delChefRes = await request(app)
      .delete(`/api/auth/users/${tempChefId}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(delChefRes.status).toBe(200);

    const delCustRes = await request(app)
      .delete(`/api/auth/users/${tempCustId}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(delCustRes.status).toBe(200);

    const meAfterDelete = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${tempCustToken}`);
    expect(meAfterDelete.status).toBe(401);
  });

  it('Hardens image uploads, media URLs, and live Razorpay signature verification', async () => {
    const badUrlRes = await request(app)
      .post('/api/menu/dish')
      .set('Authorization', `Bearer ${chefToken}`)
      .send({
        restaurantId: 'REST001',
        categoryId: 'CAT003',
        name: 'Unsafe Dish',
        price: 120,
        prepTimeMinutes: 10,
        imageUrl: 'javascript:alert(1)',
      });
    expect(badUrlRes.status).toBe(400);

    const svgUploadRes = await request(app)
      .post('/api/upload')
      .set('Authorization', `Bearer ${chefToken}`)
      .attach('image', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), {
        filename: 'evil.svg',
        contentType: 'image/svg+xml',
      });
    expect(svgUploadRes.status).toBe(400);

    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const pngUploadRes = await request(app)
      .post('/api/upload')
      .set('Authorization', `Bearer ${chefToken}`)
      .attach('image', pngHeader, {
        filename: 'dish.png',
        contentType: 'image/png',
      });
    expect(pngUploadRes.status).toBe(201);
    const uploadedName = path.basename(pngUploadRes.body.url);
    const uploadedPath = path.resolve(process.cwd(), 'uploads', uploadedName);
    if (fs.existsSync(uploadedPath)) {
      fs.unlinkSync(uploadedPath);
    }

    await request(app)
      .put('/api/restaurants/REST001/settings')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ razorpayKeySecret: 'live_test_secret_123456' });

    const rpOrderRes = await request(app).post('/api/orders').send({
      restaurantId: 'REST001',
      tableOrRoomId: 'TABLE05',
      customerName: 'Security Check',
      paymentMethod: 'RAZORPAY',
      items: [{ dishId: 'FOOD101', quantity: 1 }],
    });
    expect(rpOrderRes.status).toBe(201);

    const bypassAttempt = await request(app)
      .post(`/api/orders/${rpOrderRes.body.order.orderId}/verify-payment`)
      .send({
        razorpayOrderId: rpOrderRes.body.razorpay.razorpayOrderId,
        razorpayPaymentId: 'pay_attempt_001',
        razorpaySignature: 'DEMO_VERIFIED_SIGNATURE',
      });
    expect(bypassAttempt.status).toBe(400);
    expect(bypassAttempt.body.code).toBe('PAYMENT_INVALID');

    await request(app)
      .put('/api/restaurants/REST001/settings')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ razorpayKeySecret: '' });
  });

  it('Supports GPay, Paytm, real scannable QR network info, and customer cancellation before preparing', async () => {
    const netRes = await request(app).get('/api/qr/network-info');
    expect(netRes.status).toBe(200);
    expect(netRes.body.recommendedBaseUrl).toMatch(/^https?:\/\//);

    const qrListRes = await request(app).get('/api/qr/restaurant/REST002');
    expect(qrListRes.status).toBe(200);
    expect(qrListRes.body.qrCodes.length).toBeGreaterThan(0);

    const gpayRes = await request(app).post('/api/orders').send({
      restaurantId: 'REST002',
      tableOrRoomId: 'R2_TABLE01',
      customerName: 'GPay Diner',
      paymentMethod: 'GPAY',
      items: [{ dishId: 'FOOD201', quantity: 1 }],
    });
    expect(gpayRes.status).toBe(201);
    expect(gpayRes.body.order.paymentMethod).toBe('GPAY');
    expect(gpayRes.body.razorpay.upiIntentUrl).toContain('upi://pay?');

    const gpayVerify = await request(app)
      .post(`/api/orders/${gpayRes.body.order.orderId}/verify-payment`)
      .send({
        razorpayOrderId: gpayRes.body.razorpay.razorpayOrderId,
        razorpayPaymentId: 'upi_gpay_ref_98765',
        razorpaySignature: 'DEMO_VERIFIED_SIGNATURE',
      });
    expect(gpayVerify.status).toBe(200);
    expect(gpayVerify.body.order.paymentStatus).toBe('PAID');

    const pendingRes = await request(app).post('/api/orders').send({
      restaurantId: 'REST002',
      tableOrRoomId: 'R2_TABLE01',
      paymentMethod: 'PHONEPE',
      items: [{ dishId: 'FOOD201', quantity: 1 }],
    });
    expect(pendingRes.status).toBe(201);
    const sessionRes = await request(app)
      .post(`/api/orders/${pendingRes.body.order.orderId}/payment-session`)
      .send({
        restaurantId: 'rest002',
        tableOrRoomId: 'r2_table01',
        paymentMethod: 'PAYTM',
      });
    expect(sessionRes.status).toBe(200);
    expect(sessionRes.body.razorpay.paymentMethod).toBe('PAYTM');

    const beforeDish = await request(app).get('/api/menu/dish/FOOD201');
    const stockBefore = beforeDish.body.dish.stockQuantity;
    const paytmRes = await request(app).post('/api/orders').send({
      restaurantId: 'rest002',
      tableOrRoomId: 'r2_table01',
      customerName: 'Paytm Diner',
      paymentMethod: 'PAYTM',
      items: [{ dishId: 'FOOD201', quantity: 2 }],
    });
    expect(paytmRes.status).toBe(201);

    const cancelCustRes = await request(app)
      .post(`/api/orders/${paytmRes.body.order.orderId}/cancel`)
      .send({
        restaurantId: 'rest002',
        tableOrRoomId: 'r2_table01',
        reason: 'Changed mind before cooking',
      });
    expect(cancelCustRes.status).toBe(200);
    const afterDish = await request(app).get('/api/menu/dish/FOOD201');
    expect(afterDish.body.dish.stockQuantity).toBe(stockBefore);

    const prepOrderRes = await request(app).post('/api/orders').send({
      restaurantId: 'REST002',
      tableOrRoomId: 'R2_TABLE01',
      paymentMethod: 'CASH',
      items: [{ dishId: 'FOOD201', quantity: 1 }],
    });
    await request(app)
      .put(`/api/orders/${prepOrderRes.body.order.orderId}/status`)
      .set('Authorization', `Bearer ${hostelManagerToken}`)
      .send({ status: 'PREPARING' });
    const lateCancelRes = await request(app)
      .post(`/api/orders/${prepOrderRes.body.order.orderId}/cancel`)
      .send({ restaurantId: 'REST002', tableOrRoomId: 'R2_TABLE01' });
    expect(lateCancelRes.status).toBe(400);
    expect(lateCancelRes.body.code).toBe('CANNOT_CANCEL_AFTER_PREPARING');

    const fwdInfo = await request(app)
      .get('/api/qr/network-info')
      .set('X-Forwarded-Proto', 'https')
      .set('X-Forwarded-Host', 'menu.smartserve-live.example.com');
    expect(fwdInfo.status).toBe(200);
    expect(fwdInfo.body.recommendedBaseUrl).toBe('https://menu.smartserve-live.example.com');

    // Developer (only) controls public QR base URL
    const mgrDeniedPub = await request(app)
      .put('/api/qr/public-base-url')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ baseUrl: 'https://forbidden.example.org/' });
    expect(mgrDeniedPub.status).toBe(403);

    const savePub = await request(app)
      .put('/api/qr/public-base-url')
      .set('Authorization', `Bearer ${developerToken}`)
      .send({ baseUrl: 'https://qresto-public.example.org/' });
    expect(savePub.status).toBe(200);

    const clearPub = await request(app)
      .put('/api/qr/public-base-url')
      .set('Authorization', `Bearer ${developerToken}`)
      .send({ baseUrl: '' });
    expect(clearPub.status).toBe(200);
  });

  it('Supports Developer SaaS Console issuing Hotel IDs, Manager IDs, global controls, and strict isolation', async () => {
    const devOverview = await request(app)
      .get('/api/developer/overview')
      .set('Authorization', `Bearer ${developerToken}`);
    expect(devOverview.status).toBe(200);
    expect(devOverview.body.summary.totalProperties).toBeGreaterThanOrEqual(3);

    // 1. Developer issues a new Hotel ID with auto-generated Activation Key & Table/Room QRs
    const issueRes = await request(app)
      .post('/api/developer/restaurants')
      .set('Authorization', `Bearer ${developerToken}`)
      .send({
        restaurantId: 'TAJ01',
        name: 'Hotel Taj Palace',
        type: 'HOTEL',
        tablesCount: 2,
        roomsCount: 2,
      });
    expect(issueRes.status).toBe(201);
    expect(issueRes.body.restaurant.restaurantId).toBe('TAJ01');
    expect(issueRes.body.accessCode).toMatch(/^KEY-/);
    expect(issueRes.body.qrCount).toBe(4);
    const accessCode = issueRes.body.accessCode;

    // 2. Wrong activation key fails cleanly
    const badActivate = await request(app).post('/api/auth/activate-property').send({
      restaurantId: 'TAJ01',
      accessCode: 'KEY-WRONG',
      name: 'Fake Manager',
      email: 'fake@taj.com',
      password: 'password123',
    });
    expect(badActivate.status).toBe(403);

    // 3. Real Hotel Manager activates TAJ01 with valid ID & Activation Key -> assigned MANAGER role + MGR- ID
    const activateRes = await request(app).post('/api/auth/activate-property').send({
      restaurantId: 'taj01',
      accessCode,
      name: 'Rajesh Verma',
      email: 'manager@tajpalace.com',
      password: 'password123',
    });
    expect(activateRes.status).toBe(201);
    expect(activateRes.body.user.role).toBe('MANAGER');
    expect(activateRes.body.user.loginId).toMatch(/^MGR-/);
    expect(activateRes.body.user.restaurantId).toBe('TAJ01');
    const tajMgrToken = activateRes.body.token;

    // 4. Reusing claimed code is blocked
    const replayRes = await request(app).post('/api/auth/activate-property').send({
      restaurantId: 'TAJ01',
      accessCode,
      name: 'Second Manager',
      email: 'second@tajpalace.com',
      password: 'password123',
    });
    expect(replayRes.status).toBe(403);

    // 5. Manager ONLY sees their own hotel and CANNOT access other hotels or Developer Console
    const mgrMine = await request(app)
      .get('/api/restaurants?mine=true')
      .set('Authorization', `Bearer ${tajMgrToken}`);
    expect(mgrMine.status).toBe(200);
    expect(mgrMine.body.restaurants.map((r: any) => r.restaurantId)).toEqual(['TAJ01']);

    const mgrForbiddenDev = await request(app)
      .get('/api/developer/overview')
      .set('Authorization', `Bearer ${tajMgrToken}`);
    expect(mgrForbiddenDev.status).toBe(403);

    const mgrForbiddenOther = await request(app)
      .get('/api/analytics/sales?restaurantId=REST001')
      .set('Authorization', `Bearer ${tajMgrToken}`);
    expect(mgrForbiddenOther.status).toBe(403);

    const mgrOwnAnalytics = await request(app)
      .get('/api/analytics/sales?restaurantId=TAJ01')
      .set('Authorization', `Bearer ${tajMgrToken}`);
    expect(mgrOwnAnalytics.status).toBe(200);

    // 6. Developer directly creates a Manager Login ID for a new Hostel
    const mgrProvision = await request(app)
      .post('/api/developer/managers')
      .set('Authorization', `Bearer ${developerToken}`)
      .send({
        name: 'Hostel Warden Manager',
        email: 'warden@hostel99.com',
        loginId: 'MGR-HOSTEL99',
        password: 'password123',
        newProperty: {
          restaurantId: 'HOSTEL99',
          name: 'Hostel 99 Mess',
          type: 'HOSTEL',
        },
      });
    expect(mgrProvision.status).toBe(201);
    expect(mgrProvision.body.manager.loginId).toBe('MGR-HOSTEL99');

    // 7. Developer updates global site controls & pauses/resumes TAJ01
    const siteCtrl = await request(app)
      .put('/api/developer/platform-settings')
      .set('Authorization', `Bearer ${developerToken}`)
      .send({
        siteBrandName: 'QResto Enterprise',
        maintenanceMode: true,
        maintenanceMessage: 'Upgrade in progress',
      });
    expect(siteCtrl.status).toBe(200);
    expect(siteCtrl.body.settings.maintenanceMode).toBe(true);

    const blockedOrder = await request(app).post('/api/orders').send({
      restaurantId: 'REST001',
      tableOrRoomId: 'TABLE05',
      items: [{ dishId: 'FOOD101', quantity: 1 }],
      paymentMethod: 'CASH',
    });
    expect(blockedOrder.status).toBe(503);
    expect(blockedOrder.body.code).toBe('MAINTENANCE_MODE');

    await request(app)
      .put('/api/developer/platform-settings')
      .set('Authorization', `Bearer ${developerToken}`)
      .send({ siteBrandName: 'QResto', maintenanceMode: false });

    const pauseRes = await request(app)
      .patch('/api/developer/restaurants/TAJ01/status')
      .set('Authorization', `Bearer ${developerToken}`)
      .send({ platformActive: false });
    expect(pauseRes.status).toBe(200);

    const pausedMenu = await request(app).get('/api/menu/TAJ01');
    expect(pausedMenu.status).toBe(403);
    expect(pausedMenu.body.code).toBe('PROPERTY_PAUSED');

    const resumeRes = await request(app)
      .patch('/api/developer/restaurants/TAJ01/status')
      .set('Authorization', `Bearer ${developerToken}`)
      .send({ platformActive: true });
    expect(resumeRes.status).toBe(200);

    const activeMenu = await request(app).get('/api/menu/TAJ01');
    expect(activeMenu.status).toBe(200);
  });
});
