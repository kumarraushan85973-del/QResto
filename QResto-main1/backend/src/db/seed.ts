import bcrypt from "bcryptjs";
import QRCode from "qrcode";
import { initDatabase, query } from "./index.js";
import { env } from "../config/env.js";
import { resolvePublicFrontendUrl } from "../utils/helpers.js";

export async function seedSampleStaffWithPassword(
  password: string,
  createdBy: string
): Promise<void> {
  const staffHash = await bcrypt.hash(password, 10);
  const sampleAccounts: Array<[string, string | null, string, string, string, string, string]> = [
    ["USR_MGR_01", "MGR-REST01", "Aarav Mehta", "manager.rest@smartserve.ai", "MANAGER", "REST001", "+91 98765 00001"],
    ["USR_MGR_02", "MGR-HOST01", "Neha Kapoor", "manager.hostel@smartserve.ai", "MANAGER", "REST002", "+91 98765 00002"],
    ["USR_MGR_03", "MGR-HOTEL01", "Vikramaditya Singh", "manager.hotel@smartserve.ai", "MANAGER", "HOTEL001", "+91 98765 00003"],
    ["USR_CHEF_01", null, "Chef Vikram Kapoor", "chef@smartserve.ai", "CHEF", "REST001", "+91 98765 00011"],
    ["USR_CHEF_02", null, "Chef Riya Nair", "chef2@smartserve.ai", "CHEF", "REST002", "+91 98765 00012"],
    ["USR_CHEF_03", null, "Chef Kabir Sen", "chef3@smartserve.ai", "CHEF", "HOTEL001", "+91 98765 00013"],
  ];

  for (const [userId, loginId, name, email, role, restaurantId, phone] of sampleAccounts) {
    await query(
      `INSERT INTO users (user_id, login_id, name, email, password_hash, role, restaurant_id, phone, is_developer, is_active, approval_status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, TRUE, 'APPROVED', $9)
       ON CONFLICT (email) DO NOTHING`,
      [userId, loginId, name, email, staffHash, role, restaurantId, phone, createdBy]
    );
  }
}

export async function seedDatabaseIfEmpty(force = false): Promise<void> {
  await initDatabase();

  // Singleton platform settings
  await query(
    `INSERT INTO platform_settings (id, site_brand_name, support_banner)
     VALUES (1, 'QResto', 'Multi-Property QR Ordering · Hotel, Hostel & Restaurant Platform')
     ON CONFLICT (id) DO NOTHING`
  );

  // Sync Developer account when DEVELOPER_PASSWORD is configured (or in isolated test runs)
  const devPassword =
    env.DEVELOPER_PASSWORD.trim().length >= 6
      ? env.DEVELOPER_PASSWORD.trim()
      : process.env.VITEST === "true" || env.NODE_ENV === "test"
      ? process.env.TEST_SEED_PASSWORD || "TestDevPass123!"
      : "";

  if (devPassword) {
    const devHash = await bcrypt.hash(devPassword, 10);
    const devEmail = env.DEVELOPER_EMAIL.trim().toLowerCase() || "developer@qresto.app";
    await query(
      `INSERT INTO users (user_id, login_id, name, email, password_hash, role, restaurant_id, phone, is_developer, is_active, approval_status)
       VALUES ('USR_DEV_01', 'DEV-MASTER', 'Platform Developer', $1, $2, 'DEVELOPER', NULL, '', TRUE, TRUE, 'APPROVED')
       ON CONFLICT (user_id) DO UPDATE SET
         login_id = 'DEV-MASTER',
         email = EXCLUDED.email,
         password_hash = EXCLUDED.password_hash,
         role = 'DEVELOPER',
         is_developer = TRUE,
         is_active = TRUE,
         approval_status = 'APPROVED',
         updated_at = NOW()`,
      [devEmail, devHash]
    );
  }

  const [restCountRes, qrCountRes] = await Promise.all([
    query<{ count: string }>("SELECT COUNT(*)::text AS count FROM restaurants"),
    query<{ count: string }>("SELECT COUNT(*)::text AS count FROM qr_codes"),
  ]);
  const existingRestCount = Number(restCountRes.rows[0]?.count || 0);
  const existingQrCount = Number(qrCountRes.rows[0]?.count || 0);

  if (!force && existingRestCount > 0 && existingQrCount > 0) {
    await query(
      `INSERT INTO inventory (inventory_id, restaurant_id, dish_db_id, quantity, low_stock_threshold, unit)
       SELECT 'INV_' || d.id, d.restaurant_id, d.id, d.stock_quantity, 5, 'servings'
       FROM dishes d
       WHERE NOT EXISTS (SELECT 1 FROM inventory i WHERE i.dish_db_id = d.id)`
    );
    return;
  }

  // 1. Seed 3 Distinct Properties: Restaurant, Hostel, Hotel
  await query(
    `INSERT INTO restaurants (restaurant_id, name, type, description, address, phone, owner_id, opening_time, closing_time, is_open, platform_active, currency)
     VALUES
       ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, $11),
       ($12, $13, $14, $15, $16, $17, $18, $19, $20, $21, TRUE, $22),
       ($23, $24, $25, $26, $27, $28, $29, $30, $31, $32, TRUE, $33)
     ON CONFLICT (restaurant_id) DO NOTHING`,
    [
      "REST001",
      "Spice Garden Bistro & Dining",
      "RESTAURANT",
      "Authentic North & South Indian cuisine, fresh breakfast bowls, and chef-crafted dining specials.",
      "42 MG Road, Indiranagar, Bengaluru",
      "+91 98765 43210",
      "USR_MGR_01",
      "07:00",
      "23:30",
      true,
      "INR",
      "REST002",
      "Campus Hub Hostel Cafeteria",
      "HOSTEL",
      "Quick comfort meals, chai, maggi, and thalis delivered straight to your hostel room.",
      "Block C, Tech Campus Hostel, Pune",
      "+91 98111 22334",
      "USR_MGR_02",
      "06:30",
      "23:00",
      true,
      "INR",
      "HOTEL001",
      "Grand Horizon Hotel & Suites",
      "HOTEL",
      "24/7 in-room dining, suite service, and fine multi-cuisine platters delivered straight to guest suites.",
      "18 Marine Drive, Mumbai",
      "+91 98220 44556",
      "USR_MGR_03",
      "00:00",
      "23:59",
      true,
      "INR",
    ]
  );

  if (devPassword) {
    await seedSampleStaffWithPassword(devPassword, "USR_DEV_01");
    const custHash = await bcrypt.hash(devPassword, 10);
    await query(
      `INSERT INTO users (user_id, login_id, name, email, password_hash, role, restaurant_id, phone, is_developer, is_active, approval_status)
       VALUES ('USR_CUST_01', 'CUST-1001', 'Ananya Sharma', 'customer@smartserve.ai', $1, 'CUSTOMER', 'REST001', '+91 98765 00004', FALSE, TRUE, 'APPROVED')
       ON CONFLICT (email) DO NOTHING`,
      [custHash]
    );
  }

  // 2. Restaurant settings (including UPI ID)
  await query(
    `INSERT INTO restaurant_settings (restaurant_id, razorpay_enabled, razorpay_key_id, cash_enabled, upi_id, tax_rate, service_charge_rate, auto_accept_orders)
     VALUES
       ('REST001', true, $1, true, 'spicegarden@okicici', 5.00, 0.00, false),
       ('REST002', true, $1, true, 'campushub@paytm', 5.00, 0.00, false),
       ('HOTEL001', true, $1, true, 'grandhorizon@okhdfcbank', 5.00, 5.00, false)
     ON CONFLICT (restaurant_id) DO NOTHING`,
    [env.RAZORPAY_KEY_ID || "rzp_test_qresto_demo"]
  );

  // 3. Categories
  const categories = [
    ["CAT001", "REST001", "Breakfast", "breakfast", 1, "sunrise"],
    ["CAT002", "REST001", "South Indian", "south-indian", 2, "utensils"],
    ["CAT003", "REST001", "Main Course", "main-course", 3, "flame"],
    ["CAT004", "REST001", "Snacks", "snacks", 4, "sparkles"],
    ["CAT005", "REST001", "Beverages", "beverages", 5, "coffee"],
    ["CAT006", "REST001", "Chef Specials", "chef-specials", 6, "award"],
    ["CAT201", "REST002", "Hostel Breakfast", "hostel-breakfast", 1, "sunrise"],
    ["CAT202", "REST002", "Thalis & Meals", "thalis", 2, "flame"],
    ["CAT203", "REST002", "Late Night Snacks", "late-night", 3, "sparkles"],
    ["CAT301", "HOTEL001", "In-Room Dining", "in-room-dining", 1, "award"],
    ["CAT302", "HOTEL001", "Artisan Beverages", "artisan-beverages", 2, "coffee"],
  ];

  for (const [cid, rid, name, slug, order, icon] of categories) {
    await query(
      `INSERT INTO categories (category_id, restaurant_id, name, slug, display_order, icon)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (category_id) DO NOTHING`,
      [cid, rid, name, slug, order, icon]
    );
  }

  // 4. Dishes
  const dishes = [
    [
      "FOOD101", "REST001", "CAT003", "Paneer Butter Masala",
      "Soft cottage cheese cubes simmered in velvety tomato-cashew makhani gravy finished with cream and kasuri methi.",
      180, 20,
      "https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=800&q=80",
      "AVAILABLE", 40, true, true,
    ],
    [
      "FOOD102", "REST001", "CAT002", "Masala Dosa & Filter Coffee",
      "Crispy golden fermented rice crepe stuffed with spiced potato masala, coconut chutney, sambar, and hot filter coffee.",
      120, 12,
      "https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=800&q=80",
      "AVAILABLE", 35, true, false,
    ],
    [
      "FOOD103", "REST001", "CAT001", "Aloo Paratha Curd Combo",
      "Two tandoor-kissed whole wheat flatbreads stuffed with spiced potatoes, served with farm curd and mango pickle.",
      110, 15,
      "https://images.unsplash.com/photo-1626132647523-66f5bf380027?auto=format&fit=crop&w=800&q=80",
      "AVAILABLE", 30, true, false,
    ],
    [
      "FOOD104", "REST001", "CAT003", "Royal Veg Thali",
      "Complete meal platter with paneer curry, dal tadka, jeera rice, 3 butter rotis, raita, salad, and gulab jamun.",
      240, 22,
      "https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=800&q=80",
      "AVAILABLE", 25, true, true,
    ],
    [
      "FOOD105", "REST001", "CAT006", "Hyderabadi Dum Biryani",
      "Fragrant long-grain basmati rice slow-cooked with saffron, caramelized onions, and whole spices with mirchi ka salan.",
      220, 25,
      "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80",
      "LIMITED_STOCK", 6, false, true,
    ],
    [
      "FOOD106", "REST001", "CAT003", "Dal Tadka & Garlic Naan",
      "Smoky yellow lentils tempered with cumin and garlic ghee, paired with two freshly baked garlic naans.",
      195, 18,
      "https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=800&q=80",
      "AVAILABLE", 45, true, false,
    ],
    [
      "FOOD107", "REST001", "CAT004", "Crispy Paneer Tikka Bites",
      "Char-grilled cottage cheese cubes marinated in hung curd and Kashmiri chili, served with mint-coriander dip.",
      165, 14,
      "https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?auto=format&fit=crop&w=800&q=80",
      "AVAILABLE", 20, true, false,
    ],
    [
      "FOOD108", "REST001", "CAT004", "Loaded Masala Fries",
      "Crispy golden fries tossed in peri-peri spice, melted cheddar sauce, and jalapenos.",
      130, 10,
      "https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=800&q=80",
      "UNAVAILABLE", 0, true, false,
    ],
    [
      "FOOD109", "REST001", "CAT005", "Mango Lassi",
      "Chilled Alphonso mango and thick farm-fresh yogurt smoothie topped with crushed pistachios.",
      95, 5,
      "https://images.unsplash.com/photo-1527661591475-527312dd65f5?auto=format&fit=crop&w=800&q=80",
      "AVAILABLE", 50, true, false,
    ],
    [
      "FOOD110", "REST001", "CAT005", "Adrak Elaichi Masala Chai",
      "Freshly brewed Assam tea infused with crushed ginger, green cardamom, and steaming milk.",
      45, 6,
      "https://images.unsplash.com/photo-1561336313-0bd5e0b27ec8?auto=format&fit=crop&w=800&q=80",
      "AVAILABLE", 100, true, false,
    ],
    [
      "FOOD111", "REST001", "CAT006", "Chef Special Sizzler Platter",
      "Herb rice, grilled cottage cheese steak, sauteed exotic veggies, and signature peppercorn sauce on a hot cast-iron plate.",
      340, 28,
      "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=800&q=80",
      "LIMITED_STOCK", 4, true, true,
    ],
    [
      "FOOD201", "REST002", "CAT201", "Hostel Special Poha & Chai",
      "Fluffy flattened rice tempered with mustard seeds, peanuts, curry leaves, sev, and hot masala chai.",
      70, 8,
      "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=800&q=80",
      "AVAILABLE", 60, true, false,
    ],
    [
      "FOOD202", "REST002", "CAT203", "Cheese Veg Maggi Bowl",
      "Hot classic masala noodles loaded with sweet corn, capsicum, and melted mozzarella cheese.",
      85, 10,
      "https://images.unsplash.com/photo-1612929633738-8fe44f7ec841?auto=format&fit=crop&w=800&q=80",
      "AVAILABLE", 45, true, true,
    ],
    [
      "FOOD301", "HOTEL001", "CAT301", "Truffle Mushroom Risotto",
      "Creamy arborio rice slow-cooked with wild mushrooms, parmesan crisp, and black truffle drizzle.",
      460, 22,
      "https://images.unsplash.com/photo-1476124369491-e7addf5db371?auto=format&fit=crop&w=800&q=80",
      "AVAILABLE", 30, true, true,
    ],
    [
      "FOOD302", "HOTEL001", "CAT302", "Artisan Cold Brew & Croissant",
      "18-hour steeped single-origin cold brew served with a warm French butter croissant.",
      290, 8,
      "https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=800&q=80",
      "AVAILABLE", 40, true, false,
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

  // 5. Tables & Rooms
  const tables = [
    ["TABLE01", "REST001", "01", "Table 01", 2, "Window"],
    ["TABLE02", "REST001", "02", "Table 02", 4, "Main Dining"],
    ["TABLE03", "REST001", "03", "Table 03", 4, "Main Dining"],
    ["TABLE04", "REST001", "04", "Table 04", 6, "Garden Patio"],
    ["TABLE05", "REST001", "05", "Table 05", 4, "VIP Lounge"],
    ["TABLE06", "REST001", "06", "Table 06", 8, "Family Booth"],
    ["R2_TABLE01", "REST002", "01", "Cafeteria Table 01", 4, "Common Hall"],
    ["H1_TABLE01", "HOTEL001", "01", "Lobby Lounge 01", 4, "Atrium"],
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
    ["ROOM101", "REST001", "101", "Room 101", "1st Floor", "Hostel Wing A"],
    ["ROOM102", "REST001", "102", "Room 102", "1st Floor", "Hostel Wing A"],
    ["ROOM201", "REST001", "201", "Room 201", "2nd Floor", "Suite Wing"],
    ["R2_ROOM301", "REST002", "301", "Hostel Room 301", "3rd Floor", "Block C"],
    ["H1_SUITE101", "HOTEL001", "101", "Executive Suite 101", "1st Floor", "East Tower"],
    ["H1_SUITE102", "HOTEL001", "102", "Presidential Suite 102", "2nd Floor", "East Tower"],
  ];

  for (const r of rooms) {
    await query(
      `INSERT INTO rooms (room_id, restaurant_id, room_number, label, floor, hostel_block)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (room_id) DO NOTHING`,
      r
    );
  }

  // 6. Generate QR codes for seeded tables & rooms
  const qrTargets: Array<{ qrId: string; restaurantId: string; type: "TABLE" | "ROOM"; targetId: string; label: string }> = [
    { qrId: "QR_REST001_TABLE01", restaurantId: "REST001", type: "TABLE", targetId: "TABLE01", label: "Table 01" },
    { qrId: "QR_REST001_TABLE02", restaurantId: "REST001", type: "TABLE", targetId: "TABLE02", label: "Table 02" },
    { qrId: "QR_REST001_TABLE05", restaurantId: "REST001", type: "TABLE", targetId: "TABLE05", label: "Table 05" },
    { qrId: "QR_REST001_ROOM101", restaurantId: "REST001", type: "ROOM", targetId: "ROOM101", label: "Room 101" },
    { qrId: "QR_REST001_ROOM201", restaurantId: "REST001", type: "ROOM", targetId: "ROOM201", label: "Room 201" },
    { qrId: "QR_REST002_ROOM301", restaurantId: "REST002", type: "ROOM", targetId: "R2_ROOM301", label: "Hostel Room 301" },
    { qrId: "QR_HOTEL001_SUITE101", restaurantId: "HOTEL001", type: "ROOM", targetId: "H1_SUITE101", label: "Executive Suite 101" },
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

  // 7. Sample Orders
  await query(
    `INSERT INTO orders (order_id, restaurant_id, table_or_room_id, location_type, location_label, customer_id, customer_name, notes, subtotal, tax_amount, service_charge_amount, total_amount, estimated_prep_minutes, status, payment_method, payment_status, idempotency_key)
     VALUES
       ('ORD-1001', 'REST001', 'TABLE05', 'TABLE', 'Table 05', NULL, 'Ananya Sharma', 'Medium spicy please', 360.00, 18.00, 0.00, 378.00, 22, 'PREPARING', 'RAZORPAY', 'PAID', 'seed-ord-1001'),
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

  // 8. Sample Dish Reviews
  await query(
    `INSERT INTO reviews (review_id, restaurant_id, order_id, dish_db_id, customer_id, customer_name, rating, comment)
     SELECT 'REV-1001', 'REST001', 'ORD-1002', d.id, NULL, 'Rohan Verma', 5, 'Royal Veg Thali was super fresh and arrived hot to Room 101!'
     FROM dishes d WHERE d.dish_id = 'FOOD104'
     ON CONFLICT (review_id) DO NOTHING`
  );
  await query(
    `INSERT INTO reviews (review_id, restaurant_id, order_id, dish_db_id, customer_id, customer_name, rating, comment)
     SELECT 'REV-1002', 'REST001', 'ORD-1001', d.id, NULL, 'Ananya Sharma', 5, 'Rich creamy Paneer Butter Masala, best dinner on campus.'
     FROM dishes d WHERE d.dish_id = 'FOOD101'
     ON CONFLICT (review_id) DO NOTHING`
  );
}

const isDirectRun = process.argv[1] && process.argv[1].includes("seed");
if (isDirectRun) {
  seedDatabaseIfEmpty(true)
    .then(() => {
      console.log("QResto database seeded successfully.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    });
}
