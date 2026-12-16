import { newDb } from 'pg-mem';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import type { DbClient } from '../db/pool.js';
import { seedDatabase } from '../db/seed.js';
import { MlClient } from '../services/mlClient.js';

function createInMemoryDb(): DbClient {
  const mem = newDb({ autoCreateForeignKeyIndices: true });
  const adapter = mem.adapters.createPg();
  const pool = new adapter.Pool();
  return pool as unknown as DbClient;
}

describe('DineCast Backend API Integration', () => {
  let db: DbClient;
  let app: ReturnType<typeof createApp>;
  let studentToken = '';
  let saffronManagerToken = '';
  let adminToken = '';
  let saffronMessId = 1;
  let cedarMessId = 2;

  beforeAll(async () => {
    db = createInMemoryDb();
    await seedDatabase(db);

    // Point MlClient to an unused port with a short timeout to test resilience + fallback
    const offlineMl = new MlClient('http://127.0.0.1:59999', 200, 2, 10000);
    app = createApp(db, offlineMl);

    const messesRes = await request(app).get('/api/messes');
    expect(messesRes.status).toBe(200);
    saffronMessId = messesRes.body.messes.find((m: { name: string }) => m.name === 'Saffron Hall').id;
    cedarMessId = messesRes.body.messes.find((m: { name: string }) => m.name === 'Cedar Commons').id;

    const studentLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ananya@dinecast.edu', password: 'DineCast@123' });
    expect(studentLogin.status).toBe(200);
    studentToken = studentLogin.body.token;

    const mgrLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'manager.saffron@dinecast.edu', password: 'DineCast@123' });
    expect(mgrLogin.status).toBe(200);
    saffronManagerToken = mgrLogin.body.token;

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@dinecast.edu', password: 'DineCast@123' });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.token;
  });

  it('sets Helmet default security headers', async () => {
    const response = await request(app).get('/api/messes');

    expect(response.headers['content-security-policy']).toContain("default-src 'self'");
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
  });

  it('enforces RBAC: student cannot create menus or view admin audit logs', async () => {
    const resMenu = await request(app)
      .post('/api/menus')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        messId: saffronMessId,
        menuDate: '2026-12-20',
        mealType: 'lunch',
        items: ['Dal', 'Rice'],
      });
    expect(resMenu.status).toBe(403);

    const resAudit = await request(app)
      .get('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(resAudit.status).toBe(403);
  });

  it('enforces mess isolation for managers', async () => {
    // Saffron manager CAN update Saffron menu
    const okRes = await request(app)
      .post('/api/menus')
      .set('Authorization', `Bearer ${saffronManagerToken}`)
      .send({
        messId: saffronMessId,
        menuDate: '2026-12-20',
        mealType: 'lunch',
        items: ['Paneer Tikka', 'Jeera Rice', 'Dal Fry'],
      });
    expect(okRes.status).toBe(201);

    // Saffron manager CANNOT create menu for Cedar Commons
    const forbiddenRes = await request(app)
      .post('/api/menus')
      .set('Authorization', `Bearer ${saffronManagerToken}`)
      .send({
        messId: cedarMessId,
        menuDate: '2026-12-20',
        mealType: 'lunch',
        items: ['Biriyani'],
      });
    expect(forbiddenRes.status).toBe(403);

    // Saffron manager CANNOT view turnout for Cedar Commons
    const forbiddenTurnout = await request(app)
      .get(`/api/analytics/turnout?messId=${cedarMessId}&mealType=lunch`)
      .set('Authorization', `Bearer ${saffronManagerToken}`);
    expect(forbiddenTurnout.status).toBe(403);
  });

  it('omits user_id when anonymous feedback is submitted and falls back on ML sentiment', async () => {
    const res = await request(app)
      .post('/api/feedbacks')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        messId: saffronMessId,
        isAnonymous: true,
        rating: 2,
        issueTag: 'taste',
        comment: 'Sabzi bilkul thandi aur bekar thi',
      });

    expect(res.status).toBe(201);
    expect(res.body.feedback.isAnonymous).toBe(true);
    expect(res.body.feedback.userId).toBeNull();
    expect(res.body.feedback.sentimentLabel).toBe('negative');
    expect(res.body.feedback.sentimentSource).toBe('fallback_rule');

    const dbCheck = await db.query<{ user_id: number | null; is_anonymous: boolean }>(
      `SELECT user_id, is_anonymous FROM feedbacks WHERE id = $1`,
      [res.body.feedback.id]
    );
    expect(dbCheck.rows[0].is_anonymous).toBe(true);
    expect(dbCheck.rows[0].user_id).toBeNull();
  });

  it('falls back to SQL historical average for turnout when ML service is offline', async () => {
    const res = await request(app)
      .get(`/api/analytics/turnout?messId=${saffronMessId}&mealType=lunch&targetDate=2026-12-16`)
      .set('Authorization', `Bearer ${saffronManagerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.method).toBe('fallback_average');
    expect(res.body.source).toBe('fallback_sql');
    expect(res.body.predictedCount).toBeGreaterThan(200);
  });

  it('allows manager to log waste audit and download CSV export', async () => {
    const wasteRes = await request(app)
      .post('/api/analytics/waste')
      .set('Authorization', `Bearer ${saffronManagerToken}`)
      .send({
        messId: saffronMessId,
        auditDate: '2026-12-15',
        mealType: 'dinner',
        preparedPortions: 350,
        leftoverKg: 6.75,
        notes: '=SUM(A1:A2) test note',
      });
    expect(wasteRes.status).toBe(201);

    const csvRes = await request(app)
      .get(`/api/analytics/export.csv?messId=${saffronMessId}`)
      .set('Authorization', `Bearer ${saffronManagerToken}`);

    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('record_type,date,meal_type');
    expect(csvRes.text).toContain("'=SUM(A1:A2) test note");
  });

  it('allows admin to create a mess, create a manager, and inspect audit_logs', async () => {
    const createMess = await request(app)
      .post('/api/messes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Lotus Dining', location: 'South Hostel' });
    expect(createMess.status).toBe(201);
    const lotusId = createMess.body.mess.id;

    const createMgr = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Vikram Joshi',
        email: 'manager.lotus@dinecast.edu',
        password: 'Password@123',
        role: 'manager',
        messId: lotusId,
      });
    expect(createMgr.status).toBe(201);
    expect(createMgr.body.user.messId).toBe(lotusId);

    const auditRes = await request(app)
      .get('/api/admin/audit-logs?limit=20')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    const actions = auditRes.body.auditLogs.map((l: { action: string }) => l.action);
    expect(actions).toContain('MESS_CREATED');
    expect(actions).toContain('USER_CREATED_BY_ADMIN');
    expect(actions).toContain('REPORT_EXPORTED_CSV');
  });
});
