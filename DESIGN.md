# 변경 이력 관리 설계

## 1. 선택한 방식

### 개요
승인된 변경 요청이 발주서에 반영될 때마다 새로운 "버전 스냅샷" 행을 별도 테이블(`purchase_order_versions`)에 INSERT 한다.
한 행은 그 시점의 모든 필드 값(상품명, 수량, 단가, 사양, 납기일, 상태)을 그대로 들고 있고, 추가로 "이 버전에서 변한 필드 목록(delta)"을 `changedFields` 라는 JSON 컬럼에 같이 넣는다.

요약하면 **Snapshot + Delta 하이브리드** 방식이다.
- Snapshot: 시점/버전 조회를 인덱스 단일 쿼리로 끝낼 수 있다
- Delta: "누가, 언제, 무엇을, 왜 바꿨는지" 가 그 행만 봐도 보인다

### 데이터 구조

#### ERD (논리)
```
purchase_orders (현재값 1건)
        │ 1
        │ N
purchase_order_versions (시점별 스냅샷)
        ▲ N        1
        │          │
        │       change_requests (요청 1건 = N개 필드 변경)
        │          │ 1
        │          │ N
        │       change_request_items
```

#### `purchase_orders` (현재 상태)
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | UUID PK | |
| productName | varchar | |
| quantity | int | |
| unitPrice | int | |
| specification | json | `{ color, size, material }` |
| dueDate | varchar(YYYY-MM-DD) | |
| buyerId | varchar | 작성자 |
| status | varchar | DRAFT / PENDING / CONFIRMED / IN_PRODUCTION / COMPLETED |
| currentVersion | int | 최신 버전 번호 (1부터 시작) |
| createdAt / updatedAt | datetime | |

#### `purchase_order_versions` (이력의 중심)
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | UUID PK | |
| purchaseOrderId | UUID FK | |
| version | int | UNIQUE(purchaseOrderId, version) |
| productName / quantity / unitPrice / specification / dueDate / status | ... | 그 시점의 풀 스냅샷 |
| changedFields | json `[{field, before, after}]` 또는 NULL | NULL = 최초 생성, 그 외 = 이 버전에서 바뀐 필드 |
| changeRequestId | UUID FK NULL | 어떤 변경 요청으로 만들어진 버전인지 |
| changedBy | varchar | 처리자 |
| changeReason | text NULL | 변경 사유 |
| effectiveAt | datetime (인덱스) | 시점 조회용 |

#### `change_requests`
| 컬럼 | 비고 |
|---|---|
| purchaseOrderId | FK |
| requestedBy | 요청자 (BUYER) |
| reason | 변경 사유 |
| status | PENDING / APPROVED / REJECTED |
| reviewedBy / reviewComment / reviewedAt | 검토 결과 |

#### `change_request_items`
| 컬럼 | 비고 |
|---|---|
| changeRequestId | FK |
| field | productName / quantity / unitPrice / specification / dueDate 중 하나 |
| newValue | json (필드 유형에 따라 number / string / object) |

### 동작 방식

#### 변경 승인 시 (`ChangeRequestsService.approve`)
하나의 트랜잭션 안에서 다음을 수행한다.

1. 변경 요청을 가져와 상태 검증 (`PENDING` 만 처리)
2. 발주서 상태 검증 (`CONFIRMED` 이상)
3. 각 item 에 대해 현재 값과 비교 후 실제로 변하는 필드만 delta 에 모음
4. 발주서에 새 값 적용 (`po[field] = newValue`)
5. `currentVersion += 1` 후 발주서 저장
6. `purchase_order_versions` 에 새 스냅샷 INSERT (delta 포함)
7. 변경 요청을 `APPROVED` 로 마감 (`reviewedBy`, `reviewedAt`)

모두 같은 `dataSource.transaction(...)` 안에서 실행되기 때문에 중간 어디서든 예외가 나면 모두 ROLLBACK 된다. 과제 명세의 "데이터 일관성" 요구를 그대로 만족한다.

#### 발주서 생성 시
발주서 row 저장과 동시에 버전 1 스냅샷도 같이 INSERT 한다 (역시 트랜잭션). 덕분에 이후 어떤 조회 API 든 "스냅샷이 0개" 인 상태를 신경 쓸 필요가 없다.

#### 특정 버전 조회
`WHERE purchaseOrderId = ? AND version = ?` — UNIQUE 인덱스 단일 조회. 재구성 비용이 없다.

#### 특정 시점 조회
`WHERE purchaseOrderId = ? AND effectiveAt <= ? ORDER BY effectiveAt DESC LIMIT 1`
`effectiveAt` 인덱스 한 번으로 끝난다. 델타를 거꾸로 재생할 필요가 없다.

#### 변경 비교
두 버전을 각각 풀 스냅샷으로 들고 와서 같은 필드끼리 값을 비교한다.
JSON 필드(`specification`) 는 `JSON.stringify` 로 정규화해서 비교한다.

## 2. 의사결정 과정

### 고려한 대안들

#### 대안 A — 스냅샷만 저장
변경마다 전체 row 를 새 테이블에 INSERT.
- 장점: 단순함. 시점/버전 조회가 인덱스 단일 쿼리.
- 단점: "무엇이 바뀌었는지" 알려면 두 스냅샷을 직접 diff 해야 한다.

#### 대안 B — 이벤트 로그(델타)만 저장
`changes(field, before, after, at)` 만 누적해 두고, 조회 시 시드부터 모든 델타를 재생(replay) 해 시점 상태를 만든다.
- 장점: 저장 공간이 최소.
- 단점: 시점/버전 조회마다 N 건의 델타 재생 필요. 도메인 필드가 늘거나 마이그레이션이 발생하면 과거 재생이 깨질 위험이 있다. 디버깅이 어렵다.

#### 대안 C — 같은 테이블에 `version` 컬럼만 추가
`purchase_orders (id, version)` 을 복합키로 하고 새 버전을 같은 테이블에 row 로 추가.
- 장점: 테이블이 1개로 끝남.
- 단점: 현재값 조회와 이력 조회가 한 테이블에 섞인다. FK 가 "최신 버전 row" 만 가리키도록 만드는 것이 까다롭다.

#### 대안 D — Snapshot + Delta 하이브리드 (채택)
스냅샷을 저장하되, 각 스냅샷에 `changedFields` 라는 delta 메타데이터를 같이 넣는다.
- 장점: 조회 속도(스냅샷) 와 변경 추적(델타) 을 둘 다 가져갈 수 있다.
- 단점: 저장 공간이 약간 늘어난다 (필드 수가 적어 무시할 만함).

### 최종 선택 이유
- 발주서는 변경 횟수가 십~수십 회 수준이고 필드도 5~6 개라 row 가 작다. 스냅샷 비용이 거의 없다.
- 과제 요구의 4가지 조회(이력 / 특정 버전 / 특정 시점 / 버전 비교) 중 특정 버전·특정 시점 조회를 단일 인덱스 쿼리로 즉답하는 게 가장 중요하다. 스냅샷 방식이 이걸 가장 단순하게 만든다.
- 변경 추적(누가/언제/무엇을/왜) 정보가 같은 row 안에 함께 들어가 있어서, 한 row 만 보고도 "이 버전은 누가 무엇을 왜 바꿨다" 가 바로 나온다. 감사 로그 용도로도 적합하다.
- 롤백을 한다면 (이번 과제 범위는 아님) 단순히 그 row 값을 `purchase_orders` 에 복사하면 끝난다. 델타 재생보다 안전하다.
- 델타-only 방식은 코드량/엣지 케이스 부담이 크다. 과제 명세에 "대용량/성능 최적화 제외" 라고 적혀 있어 약간의 저장 공간을 양보하고 단순성을 가져가는 게 맞는 트레이드오프라고 봤다.

## 3. 구현 상세

### 핵심 로직

`src/change-requests/change-requests.service.ts` 의 `approve` 핵심 부분:

```ts
return await this.dataSource.transaction(async (manager) => {
  // 1) PENDING 검증
  if (cr.status !== ChangeRequestStatus.PENDING) {
    throw new ConflictException(...);
  }

  // 2) delta 계산 + PO 에 적용
  const deltas: FieldDelta[] = [];
  for (const item of cr.items) {
    const before = po[item.field];
    if (!isEqualValue(before, item.newValue)) {
      deltas.push({ field: item.field, before, after: item.newValue });
      po[item.field] = item.newValue;
    }
  }

  // 3) 발주서 currentVersion += 1 후 저장
  po.currentVersion += 1;
  const savedPo = await poRepo.save(po);

  // 4) 새 버전 스냅샷 저장 (delta 동봉)
  const version = versionRepo.create({
    purchaseOrderId: savedPo.id,
    version: savedPo.currentVersion,
    productName: savedPo.productName,
    quantity: savedPo.quantity,
    unitPrice: savedPo.unitPrice,
    specification: savedPo.specification,
    dueDate: savedPo.dueDate,
    status: savedPo.status,
    changedFields: deltas,
    changeRequestId: cr.id,
    changedBy: user.id,
    changeReason: cr.reason,
  });
  const savedVersion = await versionRepo.save(version);

  // 5) 변경 요청 APPROVED 마감
  cr.status = ChangeRequestStatus.APPROVED;
  cr.reviewedBy = user.id;
  cr.reviewedAt = new Date();
  const savedCr = await crRepo.save(cr);

  return { changeRequest: savedCr, purchaseOrder: savedPo, version: savedVersion };
});
```

어디서든 throw 가 발생하면 TypeORM 이 자동으로 전체 트랜잭션을 ROLLBACK 한다.

`src/history/history.service.ts` 의 시점 조회:

```ts
const v = await this.versionRepo.findOne({
  where: { purchaseOrderId, effectiveAt: LessThanOrEqual(ts) },
  order: { effectiveAt: 'DESC', version: 'DESC' },
});
```

버전 비교(`diff`) 는 두 스냅샷을 가져와 6개 필드(상품명/수량/단가/사양/납기/상태) 를 1:1 로 비교한 결과를 `differences: FieldDelta[]` 로 돌려준다. JSON 필드는 `JSON.stringify` 로 비교한다.

### 예외 상황 처리

| 상황 | HTTP | 본문 메시지 |
|---|---|---|
| 헤더 누락 | 401 | "x-user-role / x-user-id 헤더가 필요합니다." |
| 권한 미달 (예: BUYER 가 approve) | 403 | "해당 작업은 SOURCING 역할만 수행할 수 있습니다." |
| 발주서 미존재 | 404 | "발주서를 찾을 수 없습니다. (id=...)" |
| 버전 미존재 | 404 | "발주서(...) 의 N 번째 버전을 찾을 수 없습니다." |
| 시점 이전 데이터 없음 | 404 | "해당 시점 이전의 발주서 상태를 찾을 수 없습니다." |
| 잘못된 timestamp / version | 400 | "version 은 1 이상의 정수여야 합니다." 등 |
| CONFIRMED 미만에서 변경 요청 | 400 | "CONFIRMED 이상 상태의 발주서에 대해서만 ..." |
| 변경 항목 0 개 | 400 | "변경 항목은 1개 이상이어야 합니다." |
| 현재 값과 동일한 변경 요청 | 400 | "현재 발주서와 동일한 값으로는 ..." |
| 동일 발주서에 PENDING 변경 요청 중복 | 409 | "이미 처리 대기 중인 변경 요청이 존재합니다." |
| 이미 처리된 변경 요청에 재처리 | 409 | "PENDING 상태의 변경 요청만 ..." |
| 트랜잭션 중 오류 | 500 + ROLLBACK | "변경 요청 승인 중 오류가 발생했습니다." |

컨트롤러 메서드는 try/catch 로 감싸져 있고, 알려진 도메인 예외는 그대로 위로 던진다. 그 외 예외는 서비스 단에서 로그를 남기고 `InternalServerErrorException` 으로 변환한다. 최종적으로 전역 `HttpExceptionFilter` 가 다음 형태로 응답을 정규화한다.

```json
{
  "statusCode": 404,
  "error": "NotFoundException",
  "message": "발주서를 찾을 수 없습니다. (id=...)",
  "path": "/api/purchase-orders/...",
  "timestamp": "2025-05-15T..."
}
```
