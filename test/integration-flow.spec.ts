import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { BUYER_HEADERS, MANUFACTURER_HEADERS, SOURCING_HEADERS, createTestApp } from './test-app';

describe('통합 시나리오: 생성→변경요청→승인→이력조회→비교', () => {
  let app: INestApplication;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  it('end-to-end 시나리오 정상 동작', async () => {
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
    expect(create.status).toBe(201);
    const poId: string = create.body.id;

    await request(app.getHttpServer())
      .patch(`/api/purchase-orders/${poId}/status`)
      .set(BUYER_HEADERS)
      .send({ status: 'PENDING' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/api/purchase-orders/${poId}/status`)
      .set(SOURCING_HEADERS)
      .send({ status: 'CONFIRMED' })
      .expect(200);

    const cr1 = await request(app.getHttpServer())
      .post(`/api/purchase-orders/${poId}/change-requests`)
      .set(BUYER_HEADERS)
      .send({
        reason: '수량 증가 + 색상 변경',
        items: [
          { field: 'quantity', newValue: 1500 },
          { field: 'specification', newValue: { color: 'BLACK', size: 'L' } },
        ],
      });
    expect(cr1.status).toBe(201);

    const approve = await request(app.getHttpServer())
      .patch(`/api/change-requests/${cr1.body.id}/approve`)
      .set(SOURCING_HEADERS)
      .send({ reviewComment: '확인됨' });
    expect(approve.status).toBe(200);
    expect(approve.body.purchaseOrder.quantity).toBe(1500);
    expect(approve.body.purchaseOrder.specification).toEqual({ color: 'BLACK', size: 'L' });
    expect(approve.body.purchaseOrder.currentVersion).toBe(2);

    const cr2 = await request(app.getHttpServer())
      .post(`/api/purchase-orders/${poId}/change-requests`)
      .set(BUYER_HEADERS)
      .send({
        reason: '납기 연장',
        items: [{ field: 'dueDate', newValue: '2025-04-15' }],
      });
    await request(app.getHttpServer())
      .patch(`/api/change-requests/${cr2.body.id}/approve`)
      .set(SOURCING_HEADERS)
      .send({})
      .expect(200);

    const cr3 = await request(app.getHttpServer())
      .post(`/api/purchase-orders/${poId}/change-requests`)
      .set(BUYER_HEADERS)
      .send({
        reason: '단가 인상',
        items: [{ field: 'unitPrice', newValue: 6000 }],
      });
    const rejected = await request(app.getHttpServer())
      .patch(`/api/change-requests/${cr3.body.id}/reject`)
      .set(SOURCING_HEADERS)
      .send({ reviewComment: '단가 협상 미타결' });
    expect(rejected.body.status).toBe('REJECTED');

    const history = await request(app.getHttpServer())
      .get(`/api/purchase-orders/${poId}/history`)
      .set(MANUFACTURER_HEADERS);
    expect(history.status).toBe(200);
    expect(history.body).toHaveLength(3);

    const v2 = await request(app.getHttpServer())
      .get(`/api/purchase-orders/${poId}/history/versions/2`)
      .set(MANUFACTURER_HEADERS);
    expect(v2.body.quantity).toBe(1500);
    expect(v2.body.dueDate).toBe('2025-03-15');

    const diff = await request(app.getHttpServer())
      .get(`/api/purchase-orders/${poId}/history/diff?from=1&to=3`)
      .set(MANUFACTURER_HEADERS);
    expect(diff.status).toBe(200);
    expect(diff.body.differences.length).toBeGreaterThanOrEqual(3);

    const final = await request(app.getHttpServer())
      .get(`/api/purchase-orders/${poId}`)
      .set(MANUFACTURER_HEADERS);
    expect(final.body.quantity).toBe(1500);
    expect(final.body.dueDate).toBe('2025-04-15');
    expect(final.body.unitPrice).toBe(5000);
    expect(final.body.currentVersion).toBe(3);
  });

  it('승인 트랜잭션 롤백: SOURCING 이 동일 발주서에 두 번 승인 시도 → 두 번째는 실패', async () => {
    const create = await request(app.getHttpServer())
      .post('/api/purchase-orders')
      .set(BUYER_HEADERS)
      .send({
        productName: '청바지',
        quantity: 200,
        unitPrice: 30000,
        specification: { color: 'INDIGO' },
        dueDate: '2025-05-01',
      });
    const poId: string = create.body.id;
    await request(app.getHttpServer())
      .patch(`/api/purchase-orders/${poId}/status`)
      .set(BUYER_HEADERS)
      .send({ status: 'PENDING' });
    await request(app.getHttpServer())
      .patch(`/api/purchase-orders/${poId}/status`)
      .set(SOURCING_HEADERS)
      .send({ status: 'CONFIRMED' });

    const cr = await request(app.getHttpServer())
      .post(`/api/purchase-orders/${poId}/change-requests`)
      .set(BUYER_HEADERS)
      .send({ reason: 'r', items: [{ field: 'quantity', newValue: 250 }] });

    const first = await request(app.getHttpServer())
      .patch(`/api/change-requests/${cr.body.id}/approve`)
      .set(SOURCING_HEADERS)
      .send({});
    expect(first.status).toBe(200);

    const second = await request(app.getHttpServer())
      .patch(`/api/change-requests/${cr.body.id}/approve`)
      .set(SOURCING_HEADERS)
      .send({});
    expect(second.status).toBe(409);

    const final = await request(app.getHttpServer())
      .get(`/api/purchase-orders/${poId}`)
      .set(BUYER_HEADERS);
    expect(final.body.quantity).toBe(250);
    expect(final.body.currentVersion).toBe(2);
  });
});
