import path from 'path';
import { fileURLToPath } from 'url';
import { getPool, closePool, type DbClient } from './pool.js';
import { runMigrations } from './migrate.js';
import { hashPassword } from '../utils/auth.js';

function isoDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

export async function seedDatabase(db: DbClient = getPool()): Promise<void> {
  await runMigrations(db);

  // 1. Seed Messes
  const messSpecs = [
    { name: 'Saffron Hall', location: 'North Campus Quad' },
    { name: 'Cedar Commons', location: 'Hostel Block C' },
    { name: 'Banyan Pavilion', location: 'East Academic Wing' },
  ];

  const messIds: Record<string, number> = {};
  for (const m of messSpecs) {
    const res = await db.query<{ id: number }>(
      `INSERT INTO messes (name, location)
       VALUES ($1, $2)
       ON CONFLICT (name) DO UPDATE SET location = EXCLUDED.location
       RETURNING id`,
      [m.name, m.location]
    );
    messIds[m.name] = res.rows[0].id;
  }

  const saffronId = messIds['Saffron Hall'];
  const cedarId = messIds['Cedar Commons'];
  const banyanId = messIds['Banyan Pavilion'];

  // 2. Seed Users (Password: DineCast@123)
  const defaultHash = await hashPassword('DineCast@123');
  const usersSpec = [
    {
      name: 'Kavya Nair',
      email: 'admin@dinecast.edu',
      role: 'admin',
      messId: null,
    },
    {
      name: 'Rohan Kulkarni',
      email: 'manager.saffron@dinecast.edu',
      role: 'manager',
      messId: saffronId,
    },
    {
      name: 'Meera Iyer',
      email: 'manager.cedar@dinecast.edu',
      role: 'manager',
      messId: cedarId,
    },
    {
      name: 'Ananya Verma',
      email: 'ananya@dinecast.edu',
      role: 'student',
      messId: saffronId,
    },
    {
      name: 'Siddharth Rao',
      email: 'siddharth@dinecast.edu',
      role: 'student',
      messId: cedarId,
    },
    {
      name: 'Priya Menon',
      email: 'priya@dinecast.edu',
      role: 'student',
      messId: banyanId,
    },
  ];

  const userIds: Record<string, number> = {};
  for (const u of usersSpec) {
    const res = await db.query<{ id: number }>(
      `INSERT INTO users (name, email, password_hash, role, mess_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO UPDATE
         SET name = EXCLUDED.name, role = EXCLUDED.role, mess_id = EXCLUDED.mess_id
       RETURNING id`,
      [u.name, u.email, defaultHash, u.role, u.messId]
    );
    userIds[u.email] = res.rows[0].id;
  }

  const adminId = userIds['admin@dinecast.edu'];
  const saffronMgrId = userIds['manager.saffron@dinecast.edu'];
  const cedarMgrId = userIds['manager.cedar@dinecast.edu'];
  const studentAnanyaId = userIds['ananya@dinecast.edu'];
  const studentSidId = userIds['siddharth@dinecast.edu'];

  // 3. Seed Menus for today and tomorrow across messes
  const menuTemplates: Array<{
    messId: number;
    dayOffset: number;
    mealType: 'breakfast' | 'lunch' | 'snacks' | 'dinner';
    items: string[];
    createdBy: number;
  }> = [
    {
      messId: saffronId,
      dayOffset: 0,
      mealType: 'breakfast',
      items: ['Aloo Paratha', 'Curd', 'Mint Chutney', 'Masala Chai', 'Banana'],
      createdBy: saffronMgrId,
    },
    {
      messId: saffronId,
      dayOffset: 0,
      mealType: 'lunch',
      items: ['Jeera Rice', 'Dal Tadka', 'Paneer Butter Masala', 'Phulka', 'Kachumber Salad'],
      createdBy: saffronMgrId,
    },
    {
      messId: saffronId,
      dayOffset: 0,
      mealType: 'snacks',
      items: ['Samosa', 'Tamarind Chutney', 'Filter Coffee'],
      createdBy: saffronMgrId,
    },
    {
      messId: saffronId,
      dayOffset: 0,
      mealType: 'dinner',
      items: ['Veg Pulao', 'Rajma Masala', 'Tandoori Roti', 'Gulab Jamun'],
      createdBy: saffronMgrId,
    },
    {
      messId: saffronId,
      dayOffset: 1,
      mealType: 'breakfast',
      items: ['Masala Dosa', 'Sambar', 'Coconut Chutney', 'Filter Coffee'],
      createdBy: saffronMgrId,
    },
    {
      messId: saffronId,
      dayOffset: 1,
      mealType: 'lunch',
      items: ['Steamed Rice', 'Chole Masala', 'Bhindi Fry', 'Roti', 'Buttermilk'],
      createdBy: saffronMgrId,
    },
    {
      messId: cedarId,
      dayOffset: 0,
      mealType: 'breakfast',
      items: ['Poha with Sev', 'Boiled Eggs / Sprouts', 'Ginger Tea'],
      createdBy: cedarMgrId,
    },
    {
      messId: cedarId,
      dayOffset: 0,
      mealType: 'lunch',
      items: ['Veg Biryani', 'Mirchi Ka Salan', 'Boondi Raita', 'Papad'],
      createdBy: cedarMgrId,
    },
    {
      messId: cedarId,
      dayOffset: 0,
      mealType: 'snacks',
      items: ['Kanda Bhaji', 'Green Chutney', 'Lemon Tea'],
      createdBy: cedarMgrId,
    },
    {
      messId: cedarId,
      dayOffset: 0,
      mealType: 'dinner',
      items: ['Dal Makhani', 'Mix Veg', 'Garlic Naan', 'Rice Kheer'],
      createdBy: cedarMgrId,
    },
    {
      messId: banyanId,
      dayOffset: 0,
      mealType: 'lunch',
      items: ['Curd Rice', 'Lemon Rice', 'Aviyal', 'Appalam', 'Payasam'],
      createdBy: adminId,
    },
    {
      messId: banyanId,
      dayOffset: 0,
      mealType: 'dinner',
      items: ['Chapati', 'Palak Paneer', 'Moong Dal', 'Fruit Custard'],
      createdBy: adminId,
    },
  ];

  const todayMenuMap: Record<string, number> = {};
  for (const m of menuTemplates) {
    const menuDate = isoDateOffset(m.dayOffset);
    const res = await db.query<{ id: number }>(
      `INSERT INTO menus (mess_id, menu_date, meal_type, items_json, created_by)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       ON CONFLICT (mess_id, menu_date, meal_type) DO UPDATE
         SET items_json = EXCLUDED.items_json
       RETURNING id`,
      [m.messId, menuDate, m.mealType, JSON.stringify(m.items), m.createdBy]
    );
    if (m.dayOffset === 0) {
      todayMenuMap[`${m.messId}:${m.mealType}`] = res.rows[0].id;
    }
  }

  // 4. Seed 14 days of Attendance Logs for Saffron & Cedar so ML turnout has history
  const baseCounts: Record<'breakfast' | 'lunch' | 'snacks' | 'dinner', number> = {
    breakfast: 260,
    lunch: 390,
    snacks: 210,
    dinner: 350,
  };

  for (const mId of [saffronId, cedarId, banyanId]) {
    const scale = mId === saffronId ? 1.0 : mId === cedarId ? 0.85 : 0.72;
    for (let day = -14; day <= -1; day += 1) {
      const logDate = isoDateOffset(day);
      const dow = new Date(`${logDate}T00:00:00Z`).getUTCDay();
      const weekendFactor = dow === 0 || dow === 6 ? 0.82 : 1.0;

      for (const mealType of ['breakfast', 'lunch', 'snacks', 'dinner'] as const) {
        const wave = ((Math.abs(day) * 7 + mId * 13) % 25) - 12;
        const actual = Math.round(baseCounts[mealType] * scale * weekendFactor + wave);
        const predicted = actual + (((day + mId) % 11) - 5);
        await db.query(
          `INSERT INTO attendance_logs (mess_id, log_date, meal_type, actual_count, predicted_count)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (mess_id, log_date, meal_type) DO NOTHING`,
          [mId, logDate, mealType, actual, predicted]
        );
      }
    }
  }

  // 5. Seed Feedbacks (only if empty so re-seeding stays clean)
  const existingFeedbackCount = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM feedbacks`
  );
  if (Number(existingFeedbackCount.rows[0]?.count ?? '0') === 0) {
    const sampleFeedbacks = [
      {
        messId: saffronId,
        menuId: todayMenuMap[`${saffronId}:lunch`] ?? null,
        userId: studentAnanyaId,
        isAnonymous: false,
        rating: 5,
        issueTag: 'none',
        comment: 'Paneer butter masala ekdum mast tha aur roti garam mili!',
        label: 'positive',
        conf: 0.91,
      },
      {
        messId: saffronId,
        menuId: todayMenuMap[`${saffronId}:breakfast`] ?? null,
        userId: null,
        isAnonymous: true,
        rating: 2,
        issueTag: 'taste',
        comment: 'Chai thandi thi aur paratha thoda salty lag raha tha.',
        label: 'negative',
        conf: 0.87,
      },
      {
        messId: saffronId,
        menuId: todayMenuMap[`${saffronId}:snacks`] ?? null,
        userId: studentAnanyaId,
        isAnonymous: false,
        rating: 4,
        issueTag: 'quantity',
        comment: 'Samosa crispy tha, bas chutney thodi kam pad gayi.',
        label: 'positive',
        conf: 0.78,
      },
      {
        messId: cedarId,
        menuId: todayMenuMap[`${cedarId}:lunch`] ?? null,
        userId: studentSidId,
        isAnonymous: false,
        rating: 4,
        issueTag: 'none',
        comment: 'Veg biryani and raita combo was fresh and filling.',
        label: 'positive',
        conf: 0.89,
      },
      {
        messId: cedarId,
        menuId: todayMenuMap[`${cedarId}:breakfast`] ?? null,
        userId: null,
        isAnonymous: true,
        rating: 3,
        issueTag: 'hygiene',
        comment: 'Poha theek tha, counters par cleaning aur better ho sakti hai.',
        label: 'neutral',
        conf: 0.66,
      },
    ];

    for (const fb of sampleFeedbacks) {
      await db.query(
        `INSERT INTO feedbacks
           (mess_id, menu_id, user_id, is_anonymous, rating, issue_tag, comment, sentiment_label, sentiment_confidence)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          fb.messId,
          fb.menuId,
          fb.isAnonymous ? null : fb.userId,
          fb.isAnonymous,
          fb.rating,
          fb.issueTag,
          fb.comment,
          fb.label,
          fb.conf,
        ]
      );
    }
  }

  // 6. Seed Waste Audits (only if empty)
  const existingWasteCount = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM waste_audits`
  );
  if (Number(existingWasteCount.rows[0]?.count ?? '0') === 0) {
    const wasteRows = [
      {
        messId: saffronId,
        date: isoDateOffset(-2),
        mealType: 'lunch',
        prepared: 410,
        leftoverKg: 14.5,
        notes: 'Slightly over-prepared dal tadka due to afternoon lab schedule.',
        loggedBy: saffronMgrId,
      },
      {
        messId: saffronId,
        date: isoDateOffset(-1),
        mealType: 'dinner',
        prepared: 360,
        leftoverKg: 8.2,
        notes: 'Good portion calibration on rajma.',
        loggedBy: saffronMgrId,
      },
      {
        messId: cedarId,
        date: isoDateOffset(-1),
        mealType: 'lunch',
        prepared: 340,
        leftoverKg: 11.0,
        notes: 'Extra rice remained after 2 PM.',
        loggedBy: cedarMgrId,
      },
    ];

    for (const w of wasteRows) {
      await db.query(
        `INSERT INTO waste_audits (mess_id, audit_date, meal_type, prepared_portions, leftover_kg, notes, logged_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [w.messId, w.date, w.mealType, w.prepared, w.leftoverKg, w.notes, w.loggedBy]
      );
    }
  }

  // 7. Seed initial Audit Log if empty
  const existingAuditCount = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM audit_logs`
  );
  if (Number(existingAuditCount.rows[0]?.count ?? '0') === 0) {
    await db.query(
      `INSERT INTO audit_logs (actor_user_id, mess_id, action, entity_type, entity_id, metadata_json)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        adminId,
        saffronId,
        'SYSTEM_SEEDED',
        'mess',
        saffronId,
        JSON.stringify({ note: 'Initial DineCast campus dining seed completed' }),
      ]
    );
  }
}

const __filename = fileURLToPath(import.meta.url);
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  seedDatabase()
    .then(async () => {
      console.log('DineCast database seeded successfully.');
      await closePool();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await closePool();
      process.exit(1);
    });
}
