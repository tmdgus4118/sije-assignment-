import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { BUYER_HEADERS, SOURCING_HEADERS, createTestApp } from './test-app';

describe('ChangeRequests (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  const createConfirmedPo = async () => {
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
    return po;
  };

  it('CONFIRMED 상태에서 변경 요청 생성 가능', async () => {
    const po = await createConfirmedPo();
    const res = await request(app.getHttpServer())
      .post(`/api/purchase-orders/${po.id}/change-requests`)
      .set(BUYER_HEADERS)
      .send({
        reason: '수량 증가 필요',
        items: [{ field: 'quantity', newValue: 1500 }],
      });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('PENDING');
    expect(res.body.items).toHaveLength(1);
  });

  it('CONFIRMED 미만 상태에서는 변경 요청 불가 (400)', async () => {
    const create = await request(app.getHttpServer())
      .post('/api/purchase-orders')
      .set(BUYER_HEADERS)
      .send({
        productName: 'X',
        quantity: 1,
        unitPrice: 1,
        specification: {},
        dueDate: '2025-01-01',
      });
    const res = await request(app.getHttpServer())
      .post(`/api/purchase-orders/${create.body.id}/change-requests`)
      .set(BUYER_HEADERS)
      .send({ reason: 'x', items: [{ field: 'quantity', newValue: 2 }] });
    expect(res.status).toBe(400);
  });

  it('동일 발주서 PENDING 변경 요청 중복 생성 불가 (409)', async () => {
    const po = await createConfirmedPo();
    await request(app.getHttpServer())
      .post(`/api/purchase-orders/${po.id}/change-requests`)
      .set(BUYER_HEADERS)
      .send({ reason: 'r1', items: [{ field: 'quantity', newValue: 1100 }] });

    const res = await request(app.getHttpServer())
      .post(`/api/purchase-orders/${po.id}/change-requests`)
      .set(BUYER_HEADERS)
      .send({ reason: 'r2', items: [{ field: 'quantity', newValue: 1200 }] });
    expect(res.status).toBe(409);
  });

  it('변경 항목 0개는 거부 (400)', async () => {
    const po = await createConfirmedPo();
    const res = await request(app.getHttpServer())
      .post(`/api/purchase-orders/${po.id}/change-requests`)
      .set(BUYER_HEADERS)
      .send({ reason: 'x', items: [] });
    expect(res.status).toBe(400);
  });

  it('SOURCING 만 승인 가능 (BUYER 가 시도 시 403)', async () => {
    const po = await createConfirmedPo();
    const cr = await request(app.getHttpServer())
      .post(`/api/purchase-orders/${po.id}/change-requests`)
      .set(BUYER_HEADERS)
      .send({ reason: 'r', items: [{ field: 'quantity', newValue: 1500 }] });
    const res = await request(app.getHttpServer())
      .patch(`/api/change-requests/${cr.body.id}/approve`)
      .set(BUYER_HEADERS)
      .send({ reviewComment: 'ok' });
    expect(res.status).toBe(403);
  });

  it('승인 시 발주서 즉시 반영 + 새 버전 생성', async () => {
    const po = await createConfirmedPo();
    const cr = await request(app.getHttpServer())
      .post(`/api/purchase-orders/${po.id}/change-requests`)
      .set(BUYER_HEADERS)
      .send({
        reason: '수량 증가 및 납기 연장',
        items: [
          { field: 'quantity', newValue: 1500 },
          { field: 'dueDate', newValue: '2025-03-25' },
        ],
      });

    const approve = await request(app.getHttpServer())
      .patch(`/api/change-requests/${cr.body.id}/approve`)
      .set(SOURCING_HEADERS)
      .send({ reviewComment: '승인' });
    expect(approve.status).toBe(200);
    expect(approve.body.changeRequest.status).toBe('APPROVED');
    expect(approve.body.purchaseOrder.quantity).toBe(1500);
    expect(approve.body.purchaseOrder.dueDate).toBe('2025-03-25');
    expect(approve.body.purchaseOrder.currentVersion).toBe(2);
    expect(approve.body.version.changedFields).toHaveLength(2);
  });

  it('반려 시 발주서는 변경되지 않음', async () => {
    const po = await createConfirmedPo();
    const cr = await request(app.getHttpServer())
      .post(`/api/purchase-orders/${po.id}/change-requests`)
      .set(BUYER_HEADERS)
      .send({ reason: 'r', items: [{ field: 'quantity', newValue: 9999 }] });

    const reject = await request(app.getHttpServer())
      .patch(`/api/change-requests/${cr.body.id}/reject`)
      .set(SOURCING_HEADERS)
      .send({ reviewComment: '거부 사유' });
    expect(reject.status).toBe(200);
    expect(reject.body.status).toBe('REJECTED');

    const poRes = await request(app.getHttpServer())
      .get(`/api/purchase-orders/${po.id}`)
      .set(BUYER_HEADERS);
    expect(poRes.body.quantity).toBe(1000);
    expect(poRes.body.currentVersion).toBe(1);
  });

  it('이미 승인된 변경 요청은 재처리 불가 (409)', async () => {
    const po = await createConfirmedPo();
    const cr = await request(app.getHttpServer())
      .post(`/api/purchase-orders/${po.id}/change-requests`)
      .set(BUYER_HEADERS)
      .send({ reason: 'r', items: [{ field: 'quantity', newValue: 1500 }] });
    await request(app.getHttpServer())
      .patch(`/api/change-requests/${cr.body.id}/approve`)
      .set(SOURCING_HEADERS)
      .send({});
    const res = await request(app.getHttpServer())
      .patch(`/api/change-requests/${cr.body.id}/approve`)
      .set(SOURCING_HEADERS)
      .send({});
    expect(res.status).toBe(409);
  });

  it('현재 값과 동일하게 요청 시 거부', async () => {
    const po = await createConfirmedPo();
    const res = await request(app.getHttpServer())
      .post(`/api/purchase-orders/${po.id}/change-requests`)
      .set(BUYER_HEADERS)
      .send({ reason: 'r', items: [{ field: 'quantity', newValue: 1000 }] });
    expect(res.status).toBe(400);
  });

  it('잘못된 값 타입은 거부 (quantity 음수)', async () => {
    const po = await createConfirmedPo();
    const res = await request(app.getHttpServer())
      .post(`/api/purchase-orders/${po.id}/change-requests`)
      .set(BUYER_HEADERS)
      .send({ reason: 'r', items: [{ field: 'quantity', newValue: -1 }] });
    expect(res.status).toBe(400);
  });
});
