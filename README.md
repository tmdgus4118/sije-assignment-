# SIJE 백엔드 과제 - 발주서 변경 승인 프로세스

의류 생산 발주서의 변경 요청 → 소싱 승인 → 발주서 반영 + 이력 보존 프로세스를 구현한 NestJS 백엔드입니다.

설계 의사결정(스냅샷+델타 하이브리드 방식, 대안 비교, 트랜잭션 처리)은 [`DESIGN.md`](./DESIGN.md) 를 참고해주세요.

## 기술 스택

- NestJS 10 (Controller / Service / Entity / DTO)
- TypeScript 5
- TypeORM 0.3 + better-sqlite3
- class-validator / class-transformer
- @nestjs/swagger
- Jest

SQLite 를 기본 DB 로 택한 이유는 추가 설치 없이 `npm install && npm test` 만으로 검증이 되도록 하기 위함입니다. PostgreSQL/MySQL 로 바꾸려면 `src/app.module.ts` 의 `TypeOrmModule.forRoot()` 옵션만 교체하면 됩니다.

## 실행 방법

### 환경
- Node.js 20+
- npm 10+

### 설치 / 실행

```bash
npm install
npm run start:dev   # 개발 (watch)
# or
npm run build && npm run start:prod
```

- API base: `http://localhost:3000/api`
- Swagger UI: `http://localhost:3000/docs`

### 환경 변수

| 이름 | 기본값 | 설명 |
|---|---|---|
| `PORT` | 3000 | HTTP 포트 |
| `DB_PATH` | `./data/sije.db` | SQLite 파일 경로 |
| `DB_LOG` | `0` | `1` 이면 SQL 로그 |

## 인증 (역할 시뮬레이션)

모든 요청에는 다음 두 헤더가 필요합니다.

| 헤더 | 값 |
|---|---|
| `x-user-role` | `BUYER` / `SOURCING` / `MANUFACTURER` |
| `x-user-id` | 사용자 ID (임의 문자열) |

## API

### Purchase Orders

| Method | Path | 권한 | 설명 |
|---|---|---|---|
| POST | `/api/purchase-orders` | BUYER | 발주서 생성 (DRAFT 로 생성, 버전 1 동시 기록) |
| GET | `/api/purchase-orders` | ALL | 발주서 목록 |
| GET | `/api/purchase-orders/:id` | ALL | 발주서 현재 상태 조회 |
| PATCH | `/api/purchase-orders/:id/status` | BUYER (DRAFT→PENDING) / SOURCING (그 외) | 상태 전환 |

`POST /api/purchase-orders` 요청 본문 예시:

```json
{
  "productName": "면 티셔츠",
  "quantity": 1000,
  "unitPrice": 5000,
  "specification": { "color": "WHITE", "size": "L", "material": "COTTON_100" },
  "dueDate": "2025-03-15"
}
```

### Change Requests

| Method | Path | 권한 | 설명 |
|---|---|---|---|
| POST | `/api/purchase-orders/:poId/change-requests` | BUYER | 변경 요청 생성 (PO 가 CONFIRMED 이상일 때) |
| GET | `/api/purchase-orders/:poId/change-requests` | ALL | 발주서별 변경 요청 목록 |
| GET | `/api/change-requests/:id` | ALL | 변경 요청 단건 |
| PATCH | `/api/change-requests/:id/approve` | SOURCING | 승인 (트랜잭션) |
| PATCH | `/api/change-requests/:id/reject` | SOURCING | 반려 |

요청 본문 예시:

```json
{
  "reason": "거래처 요청으로 수량 증가 및 납기 연장",
  "items": [
    { "field": "quantity", "newValue": 1500 },
    { "field": "dueDate",  "newValue": "2025-03-25" }
  ]
}
```

`items[].field` 는 `productName | quantity | unitPrice | specification | dueDate` 중 하나, `newValue` 는 필드 유형에 맞아야 합니다. 1개 이상 필수, 동일 필드 중복 불가, 현재 값과 같은 값은 거부.

### History (핵심)

| Method | Path | 설명 |
|---|---|---|
| GET | `/api/purchase-orders/:poId/history` | 변경 이력 전체 (버전 오름차순) |
| GET | `/api/purchase-orders/:poId/history/versions/:n` | N 번째 버전의 풀 스냅샷 |
| GET | `/api/purchase-orders/:poId/history/at?timestamp=2025-02-16T00:00:00Z` | 특정 시점의 발주서 상태 |
| GET | `/api/purchase-orders/:poId/history/diff?from=1&to=3` | 두 버전 비교 (필드별 before/after) |

`/diff` 응답 예시:

```json
{
  "purchaseOrderId": "...",
  "fromVersion": 1,
  "toVersion": 3,
  "fromEffectiveAt": "2025-02-10T00:00:00.000Z",
  "toEffectiveAt": "2025-02-20T00:00:00.000Z",
  "differences": [
    { "field": "quantity", "before": 1000, "after": 1500 },
    { "field": "dueDate", "before": "2025-03-15", "after": "2025-03-25" }
  ]
}
```

## 비즈니스 규칙 매핑

| 규칙 (PDF) | 구현 위치 |
|---|---|
| 주문자만 변경 요청 생성 | `RolesGuard` + `change-requests.service#create` |
| CONFIRMED 이상일 때만 변경 요청 가능 | `change-requests.service#create` |
| 동일 발주서에 PENDING 변경 요청 중복 불가 | `change-requests.service#create` (409) |
| 변경 항목 1개 이상 | DTO `@ArrayMinSize(1)` + 서비스 재검증 |
| 소싱만 승인/반려 | `RolesGuard` + 서비스 재검증 |
| PENDING 상태만 처리 가능 | `approve` / `reject` 내부 검증 (409) |
| 승인 시 발주서 즉시 반영 | `approve` 의 트랜잭션 |
| 반려 시 발주서 미변경 | `reject` 는 PO 를 건드리지 않음 |
| 승인 = 1 트랜잭션 (오류 시 전체 롤백) | `dataSource.transaction(...)` |

## 상태 머신

```
PurchaseOrder:
  DRAFT → PENDING → CONFIRMED → IN_PRODUCTION → COMPLETED
   (BUYER)  (SOURCING)  (SOURCING)      (SOURCING)

ChangeRequest:
  PENDING ─approve→ APPROVED
          └reject──→ REJECTED
```

## 테스트

```bash
npm test           # 28 cases
npm run test:watch
npm run test:cov
```

### PDF 테스트 시나리오 매핑

| PDF 요구 | 테스트 |
|---|---|
| 승인 시 이력 정상 저장 | `change-requests.spec.ts` › "승인 시 발주서 즉시 반영 + 새 버전 생성" |
| 여러 필드 동시 변경 = 하나의 버전 | 위 케이스 + `integration-flow.spec.ts` |
| 2 번째 버전 조회 | `history.spec.ts` › "특정 버전 조회" |
| 특정 시점(2025-02-15) 조회 | `history.spec.ts` › "특정 시점 조회" |
| 존재하지 않는 버전 → 에러 | `history.spec.ts` › "존재하지 않는 버전 조회는 404" |
| 버전1 vs 버전3 비교 | `history.spec.ts` › "버전 비교: 1 vs 3" |
| 통합 시나리오 (생성→요청→승인→조회→비교) | `integration-flow.spec.ts` |

## 디렉터리 구조

```
src/
├── main.ts                            # 부트스트랩 + Swagger
├── app.module.ts                      # TypeORM, 모듈 와이어링
├── common/
│   ├── decorators/                    # @Roles, @CurrentUser
│   ├── enums/                         # UserRole, PurchaseOrderStatus, ChangeRequestStatus
│   ├── filters/http-exception.filter.ts
│   └── guards/roles.guard.ts          # x-user-role 헤더 → req.user
├── purchase-orders/
│   ├── entities/purchase-order.entity.ts
│   ├── dto/
│   ├── purchase-orders.service.ts
│   ├── purchase-orders.controller.ts
│   └── purchase-orders.module.ts
├── change-requests/
│   ├── entities/                      # change-request, change-request-item
│   ├── dto/
│   ├── utils/change-validation.util.ts
│   ├── change-requests.service.ts     # 승인 트랜잭션
│   ├── change-requests.controller.ts
│   └── change-requests.module.ts
└── history/
    ├── entities/purchase-order-version.entity.ts   # 이력 테이블
    ├── history.service.ts
    ├── history.controller.ts
    └── history.module.ts

test/
├── test-app.ts                        # in-memory SQLite + 헤더 헬퍼
├── purchase-orders.spec.ts            # 8 cases
├── change-requests.spec.ts            # 10 cases
├── history.spec.ts                    # 8 cases
└── integration-flow.spec.ts           # 2 cases (end-to-end + 트랜잭션)
```

## curl 사용 예

```bash
BASE=http://localhost:3000/api
BUYER='-H x-user-role:BUYER -H x-user-id:buyer-1'
SOURCING='-H x-user-role:SOURCING -H x-user-id:sourcing-1'

# 1) 발주서 생성
PO=$(curl -s -X POST $BASE/purchase-orders $BUYER -H 'content-type: application/json' \
  -d '{"productName":"면 티셔츠","quantity":1000,"unitPrice":5000,"specification":{"color":"WHITE"},"dueDate":"2025-03-15"}')
PO_ID=$(echo $PO | python3 -c 'import json,sys;print(json.load(sys.stdin)["id"])')

# 2) DRAFT → PENDING → CONFIRMED
curl -s -X PATCH $BASE/purchase-orders/$PO_ID/status $BUYER -H 'content-type: application/json' -d '{"status":"PENDING"}'
curl -s -X PATCH $BASE/purchase-orders/$PO_ID/status $SOURCING -H 'content-type: application/json' -d '{"status":"CONFIRMED"}'

# 3) 변경 요청 생성
CR=$(curl -s -X POST $BASE/purchase-orders/$PO_ID/change-requests $BUYER -H 'content-type: application/json' \
  -d '{"reason":"수량 증가","items":[{"field":"quantity","newValue":1500},{"field":"dueDate","newValue":"2025-03-25"}]}')
CR_ID=$(echo $CR | python3 -c 'import json,sys;print(json.load(sys.stdin)["id"])')

# 4) 승인
curl -s -X PATCH $BASE/change-requests/$CR_ID/approve $SOURCING -H 'content-type: application/json' -d '{"reviewComment":"확인"}'

# 5) 이력 / 시점 / 비교
curl -s $BASE/purchase-orders/$PO_ID/history $BUYER
curl -s "$BASE/purchase-orders/$PO_ID/history/versions/2" $BUYER
curl -s "$BASE/purchase-orders/$PO_ID/history/diff?from=1&to=2" $BUYER
```
