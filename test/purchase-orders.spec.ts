import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { BUYER_HEADERS, SOURCING_HEADERS, createTestApp } from './test-app';

describe('PurchaseOrders (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  const createPo = async (overrides?: Record<string, unknown>) => {
    const res = await request(app.getHttpServer())
      .post('/api/purchase-orders')
      .set(BUYER_HEADERS)
      .send({
        productName: '면 티셔츠',
        quantity: 1000,
        unitPrice: 5000,
        specification: { color: 'WHITE', size: 'L', material: 'COTTON_100' },
        dueDate: '2025-03-15',
        ...overrides,
      });
    expect(res.status).toBe(201);
    return res.body;
  };

  it('BUYER 는 발주서를 생성할 수 있다 (DRAFT, version=1)', async () => {
    const po = await createPo();
    expect(po.id).toBeDefined();
    expect(po.status).toBe('DRAFT');
    expect(po.currentVersion).toBe(1);
  });

  it('SOURCING / MANUFACTURER 는 발주서를 생성할 수 없다 (403)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/purchase-orders')
      .set(SOURCING_HEADERS)
      .send({
        productName: 'X',
        quantity: 1,
        unitPrice: 1,
        specification: {},
        dueDate: '2025-01-01',
      });
    expect(res.status).toBe(403);
  });

  it('헤더가 없으면 401 이다', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/purchase-orders');
    expect(res.status).toBe(401);
  });

  it('상태 전환: DRAFT → PENDING → CONFIRMED', async () => {
    const po = await createPo();

    const r1 = await request(app.getHttpServer())
      .patch(`/api/purchase-orders/${po.id}/status`)
      .set(BUYER_HEADERS)
      .send({ status: 'PENDING' });
    expect(r1.status).toBe(200);
    expect(r1.body.status).toBe('PENDING');

    const r2 = await request(app.getHttpServer())
      .patch(`/api/purchase-orders/${po.id}/status`)
      .set(SOURCING_HEADERS)
      .send({ status: 'CONFIRMED' });
    expect(r2.status).toBe(200);
    expect(r2.body.status).toBe('CONFIRMED');
  });

  it('잘못된 상태 전환은 거부된다 (DRAFT → CONFIRMED)', async () => {
    const po = await createPo();
    const res = await request(app.getHttpServer())
      .patch(`/api/purchase-orders/${po.id}/status`)
      .set(SOURCING_HEADERS)
      .send({ status: 'CONFIRMED' });
    expect(res.status).toBe(400);
  });

  it('유효성 검사: dueDate 형식', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/purchase-orders')
      .set(BUYER_HEADERS)
      .send({
        productName: 'X',
        quantity: 1,
        unitPrice: 1,
        specification: {},
        dueDate: '2025/03/15',
      });
    expect(res.status).toBe(400);
  });

  it('존재하지 않는 발주서 조회는 404', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/purchase-orders/00000000-0000-0000-0000-000000000000')
      .set(BUYER_HEADERS);
    expect(res.status).toBe(404);
  });
});
