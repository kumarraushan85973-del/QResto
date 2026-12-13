import bcrypt from 'bcryptjs';
import QRCode from 'qrcode';
import { initDatabase, query } from './index.js';
import { env } from '../config/env.js';
import { resolvePublicFrontendUrl } from '../utils/helpers.js';

export async function seedDatabaseIfEmpty(force = false): Promise<void> {
  await initDatabase();
  const [restCountRes, qrCountRes] = await Promise.all([
    query<{ count: string }>('SELECT COUNT(*)::text AS count FROM restaurants'),
    query<{ count: string }>('SELECT COUNT(*)::text AS count FROM qr_codes'),
  ]);
  const existingRestCount = Number(restCountRes.rows[0]?.count || 0);
  const existingQrCount = Number(qrCountRes.rows[0]?.count || 0);
  if (!force && existingRestCount > 0 && existingQrCount > 0) {
    // Ensure seeded platform developer account has developer privileges
    await query(`UPDATE users SET is_developer = true WHERE user_id = 'USR_ADMIN_01'`);
    // Ensure inventory rows exist for any dishes created before inventory model was added
    await query(
      `INSERT INTO inventory (inventory_id, restaurant_id, dish_db_id, quantity, low_stock_threshold, unit)
       SELECT 'INV_' || d.id, d.restaurant_id, d.id, d.stock_quantity, 5, 'servings'
       FROM dishes d
       WHERE NOT EXISTS (SELECT 1 FROM inventory i WHERE i.dish_db_id = d.id)`
    );
    return;
  }

  const adminHash = await bcrypt.hash('admin123', 10);
  const chefHash = await bcrypt.hash('chef123', 10);
  const customerHash = await bcrypt.hash('customer123', 10);

  // 1. Restaurants
  await query(
    `INSERT INTO restaurants (restaurant_id, name, type, description, address, phone, owner_id, opening_time, closing_time, is_open, currency)
     VALUES
       ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11),
       ($12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)
     ON CONFLICT (restaurant_id) DO NOTHING`,
    [
      'REST001',
      'Spice Garden Bistro & Hostel Kitchen',
      'RESTAURANT',
      'Authentic North & South Indian cuisine, fresh breakfast bowls, and late-night hostel specials.',
      '42 MG Road, Indiranagar, Bengaluru',
      '+91 98765 43210',
      'USR_ADMIN_01',
      '07:00',
      '23:30',
      true,
      'INR',
      'REST002',
      'Campus Hub Hostel Cafeteria',
      'HOSTEL',
      'Quick comfort meals, chai, maggi, and thalis delivered straight to your hostel room.',
      'Block C, Tech Campus Hostel, Pune',
      '+91 98111 22334',
      'USR_ADMIN_01',
      '06:30',
      '23:00',
      true,
      'INR',
    ]
  );

  // 2. Users
  await query(
    `INSERT INTO users (user_id, name, email, password_hash, role, restaurant_id, phone, is_developer)
     VALUES
       ($1, $2, $3, $4, 'ADMIN', 'REST001', '+91 98765 00001', true),
       ($5, $6, $7, $8, 'CHEF', 'REST001', '+91 98765 00002', false),
       ($9, $10, $11, $12, 'CHEF', 'REST002', '+91 98765 00003', false),
       ($13, $14, $15, $16, 'CUSTOMER', 'REST001', '+91 98765 00004', false)
     ON CONFLICT (email) DO UPDATE SET is_developer = EXCLUDED.is_developer WHERE users.user_id = 'USR_ADMIN_01'`,
    [
      'USR_ADMIN_01', 'Aarav Mehta (Owner)', 'admin@smartserve.ai', adminHash,
      'USR_CHEF_01', 'Chef Vikram Kapoor', 'chef@smartserve.ai', chefHash,
      'USR_CHEF_02', 'Chef Riya Nair', 'chef2@smartserve.ai', chefHash,
      'USR_CUST_01', 'Ananya Sharma', 'customer@smartserve.ai', customerHash,
    ]
  );

  // 3. Restaurant settings
  await query(
    `INSERT INTO restaurant_settings (restaurant_id, razorpay_enabled, razorpay_key_id, cash_enabled, upi_id, tax_rate, service_charge_rate, auto_accept_orders)
     VALUES
       ('REST001', true, $1, true, 'spicegarden@okicici', 5.00, 0.00, false),
       ('REST002', true, $1, true, 'campushub@paytm', 5.00, 0.00, false)
     ON CONFLICT (restaurant_id) DO NOTHING`,
    [env.RAZORPAY_KEY_ID || 'rzp_test_smartserve_demo']
  );
  await query(
    `UPDATE restaurant_settings SET upi_id = 'spicegarden@okicici' WHERE restaurant_id = 'REST001' AND (upi_id IS NULL OR upi_id = '')`
  );
  await query(
    `UPDATE restaurant_settings SET upi_id = 'campushub@paytm' WHERE restaurant_id = 'REST002' AND (upi_id IS NULL OR upi_id = '')`
  );

  // 4. Categories
  const categories = [
    ['CAT001', 'REST001', 'Breakfast', 'breakfast', 1, 'sunrise'],
    ['CAT002', 'REST001', 'Lunch', 'lunch', 2, 'sun'],
    ['CAT003', 'REST001', 'Dinner', 'dinner', 3, 'moon'],
    ['CAT004', 'REST001', 'Snacks', 'snacks', 4, 'cookie'],
    ['CAT005', 'REST001', 'Drinks', 'drinks', 5, 'coffee'],
    ['CAT006', 'REST001', 'Special Items', 'special-items', 6, 'sparkles'],
    ['CAT201', 'REST002', 'Breakfast', 'breakfast', 1, 'sunrise'],
    ['CAT202', 'REST002', 'Lunch', 'lunch', 2, 'sun'],
    ['CAT203', 'REST002', 'Snacks', 'snacks', 3, 'cookie'],
    ['CAT204', 'REST002', 'Drinks', 'drinks', 4, 'coffee'],
  ];

  for (const c of categories) {
    await query(
      `INSERT INTO categories (category_id, restaurant_id, name, slug, display_order, icon)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (category_id) DO NOTHING`,
      c
    );
  }

  // 5. Dishes + Inventory
  const dishes = [
    [
      'FOOD101', 'REST001', 'CAT003', 'Paneer Butter Masala',
      'Creamy tomato-cashew gravy simmered with soft malai paneer cubes, butter, and aromatic kasuri methi.',
      180, 20,
      'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=800&q=80',
      'AVAILABLE', 40, true, true,
    ],
    [
      'FOOD102', 'REST001', 'CAT001', 'Masala Dosa & Filter Coffee',
      'Crisp golden fermented crepe stuffed with spiced potato masala, served with coconut chutney, sambar, and South Indian filter coffee.',
      120, 12,
      'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=800&q=80',
      'AVAILABLE', 35, true, false,
    ],
    [
      'FOOD103', 'REST001', 'CAT001', 'Aloo Paratha Platter',
      'Two tandoor-roasted stuffed flatbreads served with white butter, spiced curd, and mango pickle.',
      110, 15,
      'https://images.unsplash.com/photo-1606491956689-2ea866880c84?auto=format&fit=crop&w=800&q=80',
      'AVAILABLE', 30, true, false,
    ],
    [
      'FOOD104', 'REST001', 'CAT002', 'Royal Veg Thali',
      'Complete wholesome meal with dal makhani, seasonal sabzi, paneer curry, jeera rice, 2 butter rotis, raita, and gulab jamun.',
      240, 22,
      'https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=800&q=80',
      'AVAILABLE', 25, true, true,
    ],
    [
      'FOOD105', 'REST001', 'CAT002', 'Hyderabadi Chicken Dum Biryani',
      'Long-grain basmati rice layered with saffron, caramelized onions, and tender spiced chicken cooked on slow dum.',
      290, 25,
      'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80',
      'LIMITED_STOCK', 5, false, true,
    ],
    [
      'FOOD106', 'REST001', 'CAT003', 'Garlic Butter Naan & Dal Tadka',
      'Smoky yellow lentils tempered with cumin and garlic ghee, paired with two freshly baked garlic naans.',
      195, 18,
      'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=800&q=80',
      'AVAILABLE', 45, true, false,
    ],
    [
      'FOOD107', 'REST001', 'CAT004', 'Crispy Paneer Tikka Bites',
      'Char-grilled cottage cheese cubes marinated in hung curd and Kashmiri chili, served with mint-coriander dip.',
      165, 14,
      'https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?auto=format&fit=crop&w=800&q=80',
      'AVAILABLE', 20, true, false,
    ],
    [
      'FOOD108', 'REST001', 'CAT004', 'Loaded Masala Fries',
      'Crispy golden fries tossed in peri-peri spice, melted cheddar sauce, and jalapenos.',
      130, 10,
      'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=800&q=80',
      'UNAVAILABLE', 0, true, false,
    ],
    [
      'FOOD109', 'REST001', 'CAT005', 'Mango Lassi',
      'Chilled Alphonso mango and thick farm-fresh yogurt smoothie topped with crushed pistachios.',
      95, 5,
      'https://images.unsplash.com/photo-1527661591475-527312dd65f5?auto=format&fit=crop&w=800&q=80',
      'AVAILABLE', 50, true, false,
    ],
    [
      'FOOD110', 'REST001', 'CAT005', 'Adrak Elaichi Masala Chai',
      'Freshly brewed Assam tea infused with crushed ginger, green cardamom, and steaming milk.',
      45, 6,
      'https://images.unsplash.com/photo-1561336313-0bd5e0b27ec8?auto=format&fit=crop&w=800&q=80',
      'AVAILABLE', 100, true, false,
    ],
    [
      'FOOD111', 'REST001', 'CAT006', 'Chef Special Sizzler Platter',
      'Herb rice, grilled cottage cheese steak, sauteed exotic veggies, and signature peppercorn sauce on a hot cast-iron plate.',
      340, 28,
      'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=800&q=80',
      'LIMITED_STOCK', 4, true, true,
    ],
    [
      'FOOD201', 'REST002', 'CAT201', 'Hostel Special Poha & Chai',
      'Fluffy flattened rice tempered with mustard seeds, peanuts, curry leaves, sev, and hot masala chai.',
      70, 8,
      'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=800&q=80',
      'AVAILABLE', 60, true, false,
    ],
    [
      'FOOD202', 'REST002', 'CAT203', 'Cheese Veg Maggi Bowl',
      'Hot classic masala noodles loaded with sweet corn, capsicum, and melted mozzarella cheese.',
      85, 10,
      'https://images.unsplash.com/photo-1612929633738-8fe44f7ec841?auto=format&fit=crop&w=800&q=80',
      'AVAILABLE', 45, true, true,
    ],
  ];

  for (const d of dishes) {
    await query(
      `INSERT INTO dishes (dish_id, restaurant_id, category_id, name, description, price, prep_time_minutes, image_url, availability, stock_quantity, is_veg, is_special)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (dish_id) DO NOTHING`,
      d
    );
  }

  await query(
    `INSERT INTO inventory (inventory_id, restaurant_id, dish_db_id, quantity, low_stock_threshold, unit)
     SELECT 'INV_' || d.id, d.restaurant_id, d.id, d.stock_quantity, 5, 'servings'
     FROM dishes d
     WHERE NOT EXISTS (SELECT 1 FROM inventory i WHERE i.dish_db_id = d.id)`
  );

  // 6. Tables & Rooms
  const tables = [
    ['TABLE01', 'REST001', '01', 'Table 01', 2, 'Window'],
    ['TABLE02', 'REST001', '02', 'Table 02', 4, 'Main Dining'],
    ['TABLE03', 'REST001', '03', 'Table 03', 4, 'Main Dining'],
    ['TABLE04', 'REST001', '04', 'Table 04', 6, 'Garden Patio'],
    ['TABLE05', 'REST001', '05', 'Table 05', 4, 'VIP Lounge'],
    ['TABLE06', 'REST001', '06', 'Table 06', 8, 'Family Booth'],
    ['R2_TABLE01', 'REST002', '01', 'Cafeteria Table 01', 4, 'Common Hall'],
  ];

  for (const t of tables) {
    await query(
      `INSERT INTO tables (table_id, restaurant_id, table_number, label, capacity, zone)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (table_id) DO NOTHING`,
      t
    );
  }

  const rooms = [
    ['ROOM101', 'REST001', '101', 'Room 101', '1st Floor', 'Hostel Wing A'],
    ['ROOM102', 'REST001', '102', 'Room 102', '1st Floor', 'Hostel Wing A'],
    ['ROOM201', 'REST001', '201', 'Room 201', '2nd Floor', 'Suite Wing'],
    ['R2_ROOM301', 'REST002', '301', 'Hostel Room 301', '3rd Floor', 'Block C'],
  ];

  for (const r of rooms) {
    await query(
      `INSERT INTO rooms (room_id, restaurant_id, room_number, label, floor, hostel_block)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (room_id) DO NOTHING`,
      r
    );
  }

  // 7. Generate QR codes for seeded tables & rooms
  const qrTargets: Array<{ qrId: string; restaurantId: string; type: 'TABLE' | 'ROOM'; targetId: string; label: string }> = [
    { qrId: 'QR_REST001_TABLE01', restaurantId: 'REST001', type: 'TABLE', targetId: 'TABLE01', label: 'Table 01' },
    { qrId: 'QR_REST001_TABLE02', restaurantId: 'REST001', type: 'TABLE', targetId: 'TABLE02', label: 'Table 02' },
    { qrId: 'QR_REST001_TABLE05', restaurantId: 'REST001', type: 'TABLE', targetId: 'TABLE05', label: 'Table 05' },
    { qrId: 'QR_REST001_ROOM101', restaurantId: 'REST001', type: 'ROOM', targetId: 'ROOM101', label: 'Room 101' },
    { qrId: 'QR_REST001_ROOM201', restaurantId: 'REST001', type: 'ROOM', targetId: 'ROOM201', label: 'Room 201' },
    { qrId: 'QR_REST002_ROOM301', restaurantId: 'REST002', type: 'ROOM', targetId: 'R2_ROOM301', label: 'Hostel Room 301' },
  ];

  const baseUrl = resolvePublicFrontendUrl(undefined, env.FRONTEND_URL);
  for (const q of qrTargets) {
    const relativePath = `/menu/${q.restaurantId}/${q.targetId}`;
    const fullUrl = `${baseUrl}${relativePath}`;
    const qrDataUrl = await QRCode.toDataURL(fullUrl, { width: 320, margin: 2 });
    await query(
      `INSERT INTO qr_codes (qr_id, restaurant_id, target_type, target_id, target_label, target_url, qr_data_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (restaurant_id, target_id) DO NOTHING`,
      [q.qrId, q.restaurantId, q.type, q.targetId, q.label, relativePath, qrDataUrl]
    );
  }

  // 8. Sample Orders for live demo & analytics
  await query(
    `INSERT INTO orders (order_id, restaurant_id, table_or_room_id, location_type, location_label, customer_id, customer_name, notes, subtotal, tax_amount, service_charge_amount, total_amount, estimated_prep_minutes, status, payment_method, payment_status, idempotency_key)
     VALUES
       ('ORD-1001', 'REST001', 'TABLE05', 'TABLE', 'Table 05', 'USR_CUST_01', 'Ananya Sharma', 'Medium spicy please', 360.00, 18.00, 0.00, 378.00, 22, 'PREPARING', 'RAZORPAY', 'PAID', 'seed-ord-1001'),
       ('ORD-1002', 'REST001', 'ROOM101', 'ROOM', 'Room 101', NULL, 'Rohan Verma', 'Extra butter on naan', 240.00, 12.00, 0.00, 252.00, 18, 'SERVED', 'CASH', 'PAID', 'seed-ord-1002'),
       ('ORD-1003', 'REST001', 'TABLE02', 'TABLE', 'Table 02', NULL, 'Priya Patel', '', 215.00, 10.75, 0.00, 225.75, 14, 'ORDER_PLACED', 'CASH', 'PENDING', 'seed-ord-1003')
     ON CONFLICT (order_id) DO NOTHING`
  );

  await query(
    `INSERT INTO order_items (order_id, dish_db_id, dish_id, dish_name, unit_price, quantity, line_total, prep_time_minutes)
     SELECT 'ORD-1001', d.id, 'FOOD101', 'Paneer Butter Masala', 180.00, 2, 360.00, 20
     FROM dishes d WHERE d.dish_id = 'FOOD101'
       AND NOT EXISTS (SELECT 1 FROM order_items WHERE order_id = 'ORD-1001' AND dish_id = 'FOOD101')`
  );
  await query(
    `INSERT INTO order_items (order_id, dish_db_id, dish_id, dish_name, unit_price, quantity, line_total, prep_time_minutes)
     SELECT 'ORD-1002', d.id, 'FOOD104', 'Royal Veg Thali', 240.00, 1, 240.00, 22
     FROM dishes d WHERE d.dish_id = 'FOOD104'
       AND NOT EXISTS (SELECT 1 FROM order_items WHERE order_id = 'ORD-1002' AND dish_id = 'FOOD104')`
  );
  await query(
    `INSERT INTO order_items (order_id, dish_db_id, dish_id, dish_name, unit_price, quantity, line_total, prep_time_minutes)
     SELECT 'ORD-1003', d.id, 'FOOD102', 'Masala Dosa & Filter Coffee', 120.00, 1, 120.00, 12
     FROM dishes d WHERE d.dish_id = 'FOOD102'
       AND NOT EXISTS (SELECT 1 FROM order_items WHERE order_id = 'ORD-1003' AND dish_id = 'FOOD102')`
  );
  await query(
    `INSERT INTO order_items (order_id, dish_db_id, dish_id, dish_name, unit_price, quantity, line_total, prep_time_minutes)
     SELECT 'ORD-1003', d.id, 'FOOD109', 'Mango Lassi', 95.00, 1, 95.00, 5
     FROM dishes d WHERE d.dish_id = 'FOOD109'
       AND NOT EXISTS (SELECT 1 FROM order_items WHERE order_id = 'ORD-1003' AND dish_id = 'FOOD109')`
  );

  await query(
    `INSERT INTO payments (payment_id, order_id, restaurant_id, method, amount, currency, status, razorpay_order_id, razorpay_payment_id)
     VALUES
       ('PAY-1001', 'ORD-1001', 'REST001', 'RAZORPAY', 378.00, 'INR', 'PAID', 'order_seed_1001', 'pay_seed_1001'),
       ('PAY-1002', 'ORD-1002', 'REST001', 'CASH', 252.00, 'INR', 'PAID', NULL, NULL),
       ('PAY-1003', 'ORD-1003', 'REST001', 'CASH', 225.75, 'INR', 'PENDING', NULL, NULL)
     ON CONFLICT (payment_id) DO NOTHING`
  );

  // 9. Sample Dish Reviews
  await query(
    `INSERT INTO reviews (review_id, restaurant_id, order_id, dish_db_id, customer_id, customer_name, rating, comment)
     SELECT 'REV-1001', 'REST001', 'ORD-1002', d.id, NULL, 'Rohan Verma', 5, 'Royal Veg Thali was super fresh and arrived hot to Room 101!'
     FROM dishes d WHERE d.dish_id = 'FOOD104'
     ON CONFLICT (review_id) DO NOTHING`
  );
  await query(
    `INSERT INTO reviews (review_id, restaurant_id, order_id, dish_db_id, customer_id, customer_name, rating, comment)
     SELECT 'REV-1002', 'REST001', 'ORD-1001', d.id, 'USR_CUST_01', 'Ananya Sharma', 5, 'Rich creamy Paneer Butter Masala, best dinner on campus.'
     FROM dishes d WHERE d.dish_id = 'FOOD101'
     ON CONFLICT (review_id) DO NOTHING`
  );
}

// Allow running directly via `npm run seed`
const isDirectRun = process.argv[1] && process.argv[1].includes('seed');
if (isDirectRun) {
  seedDatabaseIfEmpty(true)
    .then(() => {
      console.log('SmartServe AI database seeded successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
