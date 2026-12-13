import fs from 'fs';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

// Force in-memory PostgreSQL (PGlite) for isolated, deterministic tests
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
process.env.PGLITE_DATA_DIR = 'memory://';

import { createApp } from '../src/app.js';
import { closeDatabase, getPrisma, initDatabase } from '../src/db/index.js';
import { seedDatabaseIfEmpty } from '../src/db/seed.js';

const app = createApp();

let adminToken = '';
let chefToken = '';
let customerToken = '';
let secondAdminToken = '';
let secondRestId = '';

beforeAll(async () => {
  await initDatabase();
  await seedDatabaseIfEmpty(true);
});

afterAll(async () => {
  await closeDatabase();
});

describe('SmartServe AI Backend Integration Tests', () => {
  it('GET /api/health returns ok with PostgreSQL + Prisma engine', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toContain('Prisma');

    const prisma = await getPrisma();
    const restCount = await prisma.restaurant.count();
    const invCount = await prisma.inventory.count();
    expect(restCount).toBeGreaterThanOrEqual(2);
    expect(invCount).toBeGreaterThanOrEqual(10);
  });

  it('Authenticates Admin, Chef, and Customer with RBAC', async () => {
    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@smartserve.ai', password: 'admin123' });
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.user.role).toBe('ADMIN');
    adminToken = adminRes.body.token;

    const chefRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'chef@smartserve.ai', password: 'chef123' });
    expect(chefRes.status).toBe(200);
    expect(chefRes.body.user.role).toBe('CHEF');
    chefToken = chefRes.body.token;

    const custRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'customer@smartserve.ai', password: 'customer123' });
    expect(custRes.status).toBe(200);
    expect(custRes.body.user.role).toBe('CUSTOMER');
    customerToken = custRes.body.token;
  });

  it('Prevents privilege escalation and enforces strict multi-tenant isolation', async () => {
    // Public user cannot register as ADMIN attached to an existing restaurant
    const hijackAttempt = await request(app).post('/api/auth/register').send({
      name: 'Mallory',
      email: 'mallory@evil.com',
      password: 'password123',
      role: 'ADMIN',
      restaurantId: 'REST001',
    });
    expect(hijackAttempt.status).toBe(403);

    // Register legitimate second tenant Admin with their own restaurant
    const regAdmin2 = await request(app).post('/api/auth/register').send({
      name: 'Second Owner',
      email: 'owner2@smartserve.ai',
      password: 'password123',
      role: 'ADMIN',
      restaurantName: 'Bistro Two',
      restaurantType: 'CAFETERIA',
    });
    expect(regAdmin2.status).toBe(201);
    secondAdminToken = regAdmin2.body.token;
    secondRestId = regAdmin2.body.user.restaurantId;
    expect(secondRestId).toBeTruthy();
    expect(secondRestId).not.toBe('REST001');

    // Second admin cannot view REST001 analytics, orders, payments, or create REST001 chefs
    const crossAnalytics = await request(app)
      .get('/api/analytics/sales?restaurantId=REST001')
      .set('Authorization', `Bearer ${secondAdminToken}`);
    expect(crossAnalytics.status).toBe(403);

    const crossOrders = await request(app)
      .get('/api/orders/restaurant/REST001')
      .set('Authorization', `Bearer ${secondAdminToken}`);
    expect(crossOrders.status).toBe(403);

    const crossPayments = await request(app)
      .get('/api/payments/restaurant/REST001')
      .set('Authorization', `Bearer ${secondAdminToken}`);
    expect(crossPayments.status).toBe(403);

    const crossChef = await request(app)
      .post('/api/auth/chefs')
      .set('Authorization', `Bearer ${secondAdminToken}`)
      .send({
        name: 'Rogue Chef',
        email: 'rogue@smartserve.ai',
        password: 'password123',
        restaurantId: 'REST001',
      });
    expect(crossChef.status).toBe(403);

    // Second admin's user list only includes their own tenant, not REST001 staff
    const usersRes = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${secondAdminToken}`);
    expect(usersRes.status).toBe(200);
    expect(usersRes.body.users.some((u: any) => u.email === 'chef@smartserve.ai')).toBe(false);
  });

  it('Blocks customers from Chef and Admin management endpoints', async () => {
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
    // Place an order at current price (180) and dishCode (FOOD101)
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
    expect(snapOrderRes.body.order.items[0].unitPrice).toBe(180);
    expect(snapOrderRes.body.order.items[0].dishId).toBe('FOOD101');

    const beforeRes = await request(app).get('/api/menu/REST001');
    const initialCount = beforeRes.body.dishes.length;
    const originalDbId = beforeRes.body.dishes.find((d: any) => d.dishId === 'FOOD101').id;

    // Update dish code to PBM-101 and price to 200
    const renameRes = await request(app)
      .put('/api/menu/dish/FOOD101')
      .set('Authorization', `Bearer ${chefToken}`)
      .send({ dishCode: 'PBM-101', price: 200 });
    expect(renameRes.status).toBe(200);
    expect(renameRes.body.dish.id).toBe(originalDbId);
    expect(renameRes.body.dish.dishId).toBe('PBM-101');
    expect(renameRes.body.dish.price).toBe(200);

    // Existing order MUST retain original snapshot (FOOD101 at ₹180)
    const oldOrderRes = await request(app).get(`/api/orders/${snapOrderId}`);
    expect(oldOrderRes.status).toBe(200);
    expect(oldOrderRes.body.order.items[0].dishId).toBe('FOOD101');
    expect(oldOrderRes.body.order.items[0].unitPrice).toBe(180);

    // Ensure no duplicate dishes created
    const afterMenuRes = await request(app).get('/api/menu/REST001');
    expect(afterMenuRes.body.dishes.length).toBe(initialCount);

    // Restore dish code back to FOOD101 at price 200 for subsequent tests
    const restoreCodeRes = await request(app)
      .put('/api/menu/dish/PBM-101')
      .set('Authorization', `Bearer ${chefToken}`)
      .send({ dishCode: 'FOOD101', price: 200 });
    expect(restoreCodeRes.status).toBe(200);
    expect(restoreCodeRes.body.dish.id).toBe(originalDbId);

    // Mark unavailable and verify customer cannot order it
    const unavailRes = await request(app)
      .put('/api/menu/dish/FOOD101/availability')
      .set('Authorization', `Bearer ${chefToken}`)
      .send({ availability: 'UNAVAILABLE' });
    expect(unavailRes.status).toBe(200);
    expect(unavailRes.body.dish.availability).toBe('UNAVAILABLE');

    const blockedOrder = await request(app)
      .post('/api/orders')
      .send({
        restaurantId: 'REST001',
        tableOrRoomId: 'TABLE05',
        items: [{ dishId: 'FOOD101', quantity: 1 }],
        paymentMethod: 'CASH',
      });
    expect(blockedOrder.status).toBe(400);
    expect(blockedOrder.body.code).toBe('DISH_UNAVAILABLE');

    // Restore availability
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
    expect(createRes.body.dish.dishId).toBe('FOOD999');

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
    expect(cancelRes.body.order.status).toBe('CANCELLED');

    const afterDish = await request(app).get('/api/menu/dish/FOOD102');
    expect(afterDish.body.dish.stockQuantity).toBe(stockBefore);

    // Cannot transition a CANCELLED order back to ACCEPTED
    const invalidRes = await request(app)
      .put(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${chefToken}`)
      .send({ status: 'ACCEPTED' });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('Places order transactionally with service charge, prevents duplicates, verifies Razorpay order ID binding, and tracks status', async () => {
    // Reject invalid table
    const badTable = await request(app)
      .post('/api/orders')
      .send({
        restaurantId: 'REST001',
        tableOrRoomId: 'INVALID99',
        items: [{ dishId: 'FOOD101', quantity: 1 }],
        paymentMethod: 'CASH',
      });
    expect(badTable.status).toBe(400);
    expect(badTable.body.code).toBe('INVALID_LOCATION');

    // Enable 5% service charge temporarily to verify server-side calculation
    await request(app)
      .put('/api/restaurants/REST001/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ serviceChargeRate: 5 });

    // Valid Razorpay order with idempotencyKey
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
    expect(orderRes.body.order.subtotal).toBe(400); // 2 * 200
    expect(orderRes.body.order.taxAmount).toBe(20); // 5% of 400
    expect(orderRes.body.order.serviceChargeAmount).toBe(20); // 5% of 400
    expect(orderRes.body.order.totalAmount).toBe(440);
    expect(orderRes.body.razorpay.razorpayOrderId).toBeTruthy();

    const orderId = orderRes.body.order.orderId;
    const rpOrderId = orderRes.body.razorpay.razorpayOrderId;

    // Duplicate submission with same idempotencyKey returns existing order
    const dupRes = await request(app).post('/api/orders').send(payload);
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.deduplicated).toBe(true);
    expect(dupRes.body.order.orderId).toBe(orderId);

    // Spoofed/mismatched razorpayOrderId must be rejected
    const spoofRes = await request(app)
      .post(`/api/orders/${orderId}/verify-payment`)
      .send({
        razorpayOrderId: 'order_demo_spoofed_123',
        razorpayPaymentId: 'pay_demo_test_001',
        razorpaySignature: 'DEMO_VERIFIED_SIGNATURE',
      });
    expect(spoofRes.status).toBe(400);
    expect(spoofRes.body.code).toBe('PAYMENT_ORDER_MISMATCH');

    // Verify Razorpay payment with matching razorpayOrderId
    const verifyRes = await request(app)
      .post(`/api/orders/${orderId}/verify-payment`)
      .send({
        razorpayOrderId: rpOrderId,
        razorpayPaymentId: 'pay_demo_test_001',
        razorpaySignature: 'DEMO_VERIFIED_SIGNATURE',
      });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.order.paymentStatus).toBe('PAID');

    // Customer can query their own order history
    const myOrdersRes = await request(app)
      .get('/api/orders/my')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(myOrdersRes.status).toBe(200);
    expect(myOrdersRes.body.orders.some((o: any) => o.orderId === orderId)).toBe(true);

    // Chef updates status through lifecycle
    for (const status of ['ACCEPTED', 'PREPARING', 'READY_TO_SERVE', 'SERVED']) {
      const stRes = await request(app)
        .put(`/api/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${chefToken}`)
        .send({ status });
      expect(stRes.status).toBe(200);
      expect(stRes.body.order.status).toBe(status);
    }

    // Reset serviceChargeRate to 0
    await request(app)
      .put('/api/restaurants/REST001/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ serviceChargeRate: 0 });
  });

  it('Supports customer reviews, Admin QR bulk generation, payment management, user role management, and analytics', async () => {
    // Submit review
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

    const listRevRes = await request(app).get('/api/reviews/restaurant/REST001');
    expect(listRevRes.status).toBe(200);
    expect(listRevRes.body.summary.totalReviews).toBeGreaterThanOrEqual(3);

    // Generate QR
    const qrRes = await request(app)
      .post('/api/qr/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        restaurantId: 'REST001',
        targetType: 'ROOM',
        targetId: 'ROOM305',
        targetLabel: 'Room 305',
      });
    expect(qrRes.status).toBe(201);
    expect(qrRes.body.qrCode.targetUrl).toBe('/menu/REST001/ROOM305');
    expect(qrRes.body.qrCode.qrDataUrl).toContain('data:image/png;base64');

    // Bulk generate QR
    const bulkQrRes = await request(app)
      .post('/api/qr/generate-all')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ restaurantId: 'REST001' });
    expect(bulkQrRes.status).toBe(201);
    expect(bulkQrRes.body.count).toBeGreaterThanOrEqual(7);

    // Admin payment management
    const payListRes = await request(app)
      .get('/api/payments/restaurant/REST001')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(payListRes.status).toBe(200);
    const pendingCash = payListRes.body.payments.find((p: any) => p.status === 'PENDING');
    expect(pendingCash).toBeTruthy();

    const markPaidRes = await request(app)
      .put(`/api/payments/${pendingCash.paymentId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PAID' });
    expect(markPaidRes.status).toBe(200);
    expect(markPaidRes.body.payment.status).toBe('PAID');

    // Admin analytics
    const salesRes = await request(app)
      .get('/api/analytics/sales?restaurantId=REST001')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(salesRes.status).toBe(200);
    expect(salesRes.body.summary.totalOrders).toBeGreaterThanOrEqual(4);
    expect(salesRes.body.summary.totalRevenue).toBeGreaterThan(0);

    // Assistance request
    const astRes = await request(app).post('/api/assistance').send({
      restaurantId: 'REST001',
      tableOrRoomId: 'TABLE05',
      requestType: 'WATER_REFILL',
      message: 'Need two glasses of water',
    });
    expect(astRes.status).toBe(201);
    expect(astRes.body.request.status).toBe('OPEN');
  });

  it('Allows Admin to remove Chef and Customer accounts with tenant isolation', async () => {
    // Create a temporary chef in REST001
    const newChefRes = await request(app)
      .post('/api/auth/chefs')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Temp Chef',
        email: 'tempchef@smartserve.ai',
        password: 'password123',
        restaurantId: 'REST001',
      });
    expect(newChefRes.status).toBe(201);
    const tempChefId = newChefRes.body.user.userId;

    // Create a temporary customer who orders from REST001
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

    // Second admin cannot remove REST001's chef or customer
    const crossDeleteChef = await request(app)
      .delete(`/api/auth/users/${tempChefId}`)
      .set('Authorization', `Bearer ${secondAdminToken}`);
    expect(crossDeleteChef.status).toBe(403);

    const crossDeleteCust = await request(app)
      .delete(`/api/auth/users/${tempCustId}`)
      .set('Authorization', `Bearer ${secondAdminToken}`);
    expect(crossDeleteCust.status).toBe(403);

    // Owner Admin can remove both the Chef and the Customer
    const delChefRes = await request(app)
      .delete(`/api/auth/users/${tempChefId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delChefRes.status).toBe(200);
    expect(delChefRes.body.success).toBe(true);

    const delCustRes = await request(app)
      .delete(`/api/auth/users/${tempCustId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delCustRes.status).toBe(200);
    expect(delCustRes.body.success).toBe(true);

    // Removed customer's JWT is immediately invalid
    const meAfterDelete = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${tempCustToken}`);
    expect(meAfterDelete.status).toBe(401);
  });

  it('Hardens image uploads, media URLs, and live Razorpay signature verification', async () => {
    // Reject unsafe javascript: dish imageUrl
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

    // Reject SVG uploads to prevent inline script execution
    const svgUploadRes = await request(app)
      .post('/api/upload')
      .set('Authorization', `Bearer ${chefToken}`)
      .attach('image', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), {
        filename: 'evil.svg',
        contentType: 'image/svg+xml',
      });
    expect(svgUploadRes.status).toBe(400);

    // Accept valid PNG upload
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const pngUploadRes = await request(app)
      .post('/api/upload')
      .set('Authorization', `Bearer ${chefToken}`)
      .attach('image', pngHeader, {
        filename: 'dish.png',
        contentType: 'image/png',
      });
    expect(pngUploadRes.status).toBe(201);
    expect(pngUploadRes.body.url).toMatch(/^\/uploads\/dish-.*\.png$/);
    const uploadedName = path.basename(pngUploadRes.body.url);
    const uploadedPath = path.resolve(process.cwd(), 'uploads', uploadedName);
    if (fs.existsSync(uploadedPath)) {
      fs.unlinkSync(uploadedPath);
    }

    // When a restaurant has a configured Razorpay secret, demo bypass signature must fail
    await request(app)
      .put('/api/restaurants/REST001/settings')
      .set('Authorization', `Bearer ${adminToken}`)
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

    // Reset Razorpay secret back to demo mode for UPI / GPay / Paytm checks
    await request(app)
      .put('/api/restaurants/REST001/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ razorpayKeySecret: '' });
    // Clear key secret directly if needed via empty string test check (keep existing demo behavior via REST002)
  });

  it('Supports GPay, Paytm, real scannable QR network info, and customer cancellation before preparing', async () => {
    // 1. Real QR network info & scannable URL
    const netRes = await request(app).get('/api/qr/network-info');
    expect(netRes.status).toBe(200);
    expect(netRes.body.recommendedBaseUrl).toMatch(/^https?:\/\//);

    const qrListRes = await request(app).get('/api/qr/restaurant/REST002');
    expect(qrListRes.status).toBe(200);
    expect(qrListRes.body.qrCodes.length).toBeGreaterThan(0);
    expect(qrListRes.body.qrCodes[0].fullUrl).toContain('/menu/REST002/');

    // 2. GPay checkout generates real UPI intent & scannable UPI QR and verifies payment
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
    expect(gpayRes.body.razorpay.upiQrDataUrl).toContain('data:image/png;base64');

    const gpayVerify = await request(app)
      .post(`/api/orders/${gpayRes.body.order.orderId}/verify-payment`)
      .send({
        razorpayOrderId: gpayRes.body.razorpay.razorpayOrderId,
        razorpayPaymentId: 'upi_gpay_ref_98765',
        razorpaySignature: 'DEMO_VERIFIED_SIGNATURE',
      });
    expect(gpayVerify.status).toBe(200);
    expect(gpayVerify.body.order.paymentStatus).toBe('PAID');

    // 2b. Re-open payment session for a pending PHONEPE order and switch to PAYTM
    const pendingRes = await request(app).post('/api/orders').send({
      restaurantId: 'REST002',
      tableOrRoomId: 'R2_TABLE01',
      paymentMethod: 'PHONEPE',
      items: [{ dishId: 'FOOD201', quantity: 1 }],
    });
    expect(pendingRes.status).toBe(201);
    const pendingOrderId = pendingRes.body.order.orderId;
    const sessionRes = await request(app)
      .post(`/api/orders/${pendingOrderId}/payment-session`)
      .send({
        restaurantId: 'rest002',
        tableOrRoomId: 'r2_table01',
        paymentMethod: 'PAYTM',
      });
    expect(sessionRes.status).toBe(200);
    expect(sessionRes.body.razorpay.paymentMethod).toBe('PAYTM');
    expect(sessionRes.body.razorpay.upiQrDataUrl).toContain('data:image/png;base64,');

    // 3. Paytm checkout + customer cancellation before preparing (with lowercase table/restaurant IDs)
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
    expect(paytmRes.body.order.paymentMethod).toBe('PAYTM');
    const paytmOrderId = paytmRes.body.order.orderId;

    const cancelCustRes = await request(app)
      .post(`/api/orders/${paytmOrderId}/cancel`)
      .send({
        restaurantId: 'rest002',
        tableOrRoomId: 'r2_table01',
        reason: 'Changed mind before cooking',
      });
    expect(cancelCustRes.status).toBe(200);
    expect(cancelCustRes.body.order.status).toBe('CANCELLED');

    const afterDish = await request(app).get('/api/menu/dish/FOOD201');
    expect(afterDish.body.dish.stockQuantity).toBe(stockBefore);

    // 4. Cannot cancel after Chef moves order to PREPARING
    const prepOrderRes = await request(app).post('/api/orders').send({
      restaurantId: 'REST002',
      tableOrRoomId: 'R2_TABLE01',
      paymentMethod: 'CASH',
      items: [{ dishId: 'FOOD201', quantity: 1 }],
    });
    const prepOrderId = prepOrderRes.body.order.orderId;

    await request(app)
      .put(`/api/orders/${prepOrderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PREPARING' });

    const lateCancelRes = await request(app)
      .post(`/api/orders/${prepOrderId}/cancel`)
      .send({ restaurantId: 'REST002', tableOrRoomId: 'R2_TABLE01' });
    expect(lateCancelRes.status).toBe(400);
    expect(lateCancelRes.body.code).toBe('CANNOT_CANCEL_AFTER_PREPARING');

    // 5. Cross-network QR support: X-Forwarded-Host & saved public domain URL
    const fwdInfo = await request(app)
      .get('/api/qr/network-info')
      .set('X-Forwarded-Proto', 'https')
      .set('X-Forwarded-Host', 'menu.smartserve-live.example.com');
    expect(fwdInfo.status).toBe(200);
    expect(fwdInfo.body.recommendedBaseUrl).toBe('https://menu.smartserve-live.example.com');
    expect(fwdInfo.body.isPublicInternetReachable).toBe(true);

    const savePub = await request(app)
      .put('/api/qr/public-base-url')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ baseUrl: 'https://qresto-public.example.org/' });
    expect(savePub.status).toBe(200);
    expect(savePub.body.networkInfo.recommendedBaseUrl).toBe('https://qresto-public.example.org');
    expect(savePub.body.networkInfo.isPublicInternetReachable).toBe(true);

    const pubQrList = await request(app).get('/api/qr/restaurant/REST001');
    expect(pubQrList.status).toBe(200);
    expect(pubQrList.body.qrCodes[0].fullUrl).toMatch(/^https:\/\/qresto-public\.example\.org\/menu\/REST001\//);

    // Clear saved URL after test
    const clearPub = await request(app)
      .put('/api/qr/public-base-url')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ baseUrl: '' });
    expect(clearPub.status).toBe(200);
  });

  it('Supports Developer SaaS Console issuing Hotel IDs and strict Manager isolation', async () => {
    const devOverview = await request(app)
      .get('/api/developer/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(devOverview.status).toBe(200);
    expect(devOverview.body.summary.totalProperties).toBeGreaterThanOrEqual(2);

    // 1. Developer issues a new Hotel ID with auto-generated Activation Key & Table/Room QRs
    const issueRes = await request(app)
      .post('/api/developer/restaurants')
      .set('Authorization', `Bearer ${adminToken}`)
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

    // 3. Real Hotel Manager activates TAJ01 with valid ID & Activation Key
    const activateRes = await request(app).post('/api/auth/activate-property').send({
      restaurantId: 'taj01',
      accessCode,
      name: 'Rajesh Verma',
      email: 'manager@tajpalace.com',
      password: 'password123',
    });
    expect(activateRes.status).toBe(201);
    expect(activateRes.body.user.role).toBe('ADMIN');
    expect(activateRes.body.user.isDeveloper).toBe(false);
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

    // 6. Developer can pause & reactivate a client hotel
    const pauseRes = await request(app)
      .patch('/api/developer/restaurants/TAJ01/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ platformActive: false });
    expect(pauseRes.status).toBe(200);

    const pausedMenu = await request(app).get('/api/menu/TAJ01');
    expect(pausedMenu.status).toBe(403);
    expect(pausedMenu.body.code).toBe('PROPERTY_PAUSED');

    const resumeRes = await request(app)
      .patch('/api/developer/restaurants/TAJ01/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ platformActive: true });
    expect(resumeRes.status).toBe(200);

    const activeMenu = await request(app).get('/api/menu/TAJ01');
    expect(activeMenu.status).toBe(200);
  });
});
