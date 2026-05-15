import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { BUYER_HEADERS, SOURCING_HEADERS, createTestApp } from './test-app';
import { PurchaseOrderVersion } from '../src/history/entities/purchase-order-version.entity';

describe('History (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    const built = await createTestApp();
    app = built.app;
    dataSource = built.moduleRef.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  const seedThreeVersionScenario = async () => {
    const create = await request(app.getHttpServer())
      .post('/api/purchase-orders')
      .set(BUYER_HEADERS)
      .send({
        productName: '면 티셔츠',
        quantity: 1000,
        unitPrice: 5000,
        specification: { color: 'WHITE', size: 'L' },
        dueDate: '2025-03-15',
      });
    const po = create.body;

    await request(app.getHttpServer())
      .patch(`/api/purchase-orders/${po.id}/status`)
      .set(BUYER_HEADERS)
      .send({ status: 'PENDING' });
    await request(app.getHttpServer())
      .patch(`/api/purchase-orders/${po.id}/status`)
      .set(SOURCING_HEADERS)
      .send({ status: 'CONFIRMED' });

    const versionRepo = dataSource.getRepository(PurchaseOrderVersion);
    await versionRepo.update({ purchaseOrderId: po.id, version: 1 }, {
      effectiveAt: new Date('2025-02-10T00:00:00Z'),
    });

    const cr1 = await request(app.getHttpServer())
      .post(`/api/purchase-orders/${po.id}/change-requests`)
      .set(BUYER_HEADERS)
      .send({ reason: '수량 증가', items: [{ field: 'quantity', newValue: 1500 }] });
    await request(app.getHttpServer())
      .patch(`/api/change-requests/${cr1.body.id}/approve`)
      .set(SOURCING_HEADERS)
      .send({});
    await versionRepo.update({ purchaseOrderId: po.id, version: 2 }, {
      effectiveAt: new Date('2025-02-15T00:00:00Z'),
    });

    const cr2 = await request(app.getHttpServer())
      .post(`/api/purchase-orders/${po.id}/change-requests`)
      .set(BUYER_HEADERS)
      .send({ reason: '납기 연장', items: [{ field: 'dueDate', newValue: '2025-03-25' }] });
    await request(app.getHttpServer())
      .patch(`/api/change-requests/${cr2.body.id}/approve`)
      .set(SOURCING_HEADERS)
      .send({});
    await versionRepo.update({ purchaseOrderId: po.id, version: 3 }, {
      effectiveAt: new Date('2025-02-20T00:00:00Z'),
    });

    return po;
  };

  it('변경 이력 조회: 시간순(버전순) 3 개 반환', async () => {
    const po = await seedThreeVersionScenario();
    const res = await request(app.getHttpServer())
      .get(`/api/purchase-orders/${po.id}/history`)
      .set(BUYER_HEADERS);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(3);
    expect(res.body[0].version).toBe(1);
    expect(res.body[1].version).toBe(2);
    expect(res.body[2].version).toBe(3);
    expect(res.body[0].changedFields).toBeNull();
    expect(res.body[1].changedFields).toHaveLength(1);
  });

  it('특정 버전 조회: 2번째 버전 = 1500벌, 납기 2025-03-15', async () => {
    const po = await seedThreeVersionScenario();
    const res = await request(app.getHttpServer())
      .get(`/api/purchase-orders/${po.id}/history/versions/2`)
      .set(BUYER_HEADERS);
    expect(res.status).toBe(200);
    expect(res.body.version).toBe(2);
    expect(res.body.quantity).toBe(1500);
    expect(res.body.dueDate).toBe('2025-03-15');
  });

  it('존재하지 않는 버전 조회는 404', async () => {
    const po = await seedThreeVersionScenario();
    const res = await request(app.getHttpServer())
      .get(`/api/purchase-orders/${po.id}/history/versions/99`)
      .set(BUYER_HEADERS);
    expect(res.status).toBe(404);
  });

  it('version=0 은 400', async () => {
    const po = await seedThreeVersionScenario();
    const res = await request(app.getHttpServer())
      .get(`/api/purchase-orders/${po.id}/history/versions/0`)
      .set(BUYER_HEADERS);
    expect(res.status).toBe(400);
  });

  it('특정 시점 조회: 2025-02-16 = 버전2 상태(1500벌, 2025-03-15)', async () => {
    const po = await seedThreeVersionScenario();
    const res = await request(app.getHttpServer())
      .get(`/api/purchase-orders/${po.id}/history/at?timestamp=2025-02-16T00:00:00Z`)
      .set(BUYER_HEADERS);
    expect(res.status).toBe(200);
    expect(res.body.version).toBe(2);
    expect(res.body.quantity).toBe(1500);
    expect(res.body.dueDate).toBe('2025-03-15');
  });

  it('특정 시점 조회: 발주 이전 시점은 404', async () => {
    const po = await seedThreeVersionScenario();
    const res = await request(app.getHttpServer())
      .get(`/api/purchase-orders/${po.id}/history/at?timestamp=2020-01-01T00:00:00Z`)
      .set(BUYER_HEADERS);
    expect(res.status).toBe(404);
  });

  it('특정 시점 조회: 잘못된 timestamp 형식은 400', async () => {
    const po = await seedThreeVersionScenario();
    const res = await request(app.getHttpServer())
      .get(`/api/purchase-orders/${po.id}/history/at?timestamp=not-a-date`)
      .set(BUYER_HEADERS);
    expect(res.status).toBe(400);
  });

  it('버전 비교: 1 vs 3 → quantity / dueDate 모두 차이', async () => {
    const po = await seedThreeVersionScenario();
    const res = await request(app.getHttpServer())
      .get(`/api/purchase-orders/${po.id}/history/diff?from=1&to=3`)
      .set(BUYER_HEADERS);
    expect(res.status).toBe(200);
    expect(res.body.differences).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'quantity', before: 1000, after: 1500 }),
        expect.objectContaining({ field: 'dueDate', before: '2025-03-15', after: '2025-03-25' }),
      ]),
    );
  });

  it('동일 버전 비교는 400', async () => {
    const po = await seedThreeVersionScenario();
    const res = await request(app.getHttpServer())
      .get(`/api/purchase-orders/${po.id}/history/diff?from=2&to=2`)
      .set(BUYER_HEADERS);
    expect(res.status).toBe(400);
  });
});
