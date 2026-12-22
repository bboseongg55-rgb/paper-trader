# 이격 분해 매매법 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 계좌가 이격 분해 매매법(`dv`) 하나로만 매매하게 하고, 매일 밤 점검도 이 방법만 하게 한다.

**Architecture:** `engine.js`에 방법 하나를 더하고, 시장 거래량 배수 한 줄(`data/mvol.json`)을 새 자료로 붙인다. 점검용 장기 기록은 `tools/record.mjs`에서 휴장일·분할 누락·다른 회사 티커를 걸러 낸다. 무엇을 매매할지는 `strategy.json` v2가 정하고, 빠진 방법의 보유분과 돈은 실행기(`run.mjs`)와 선물 장부(`deriv.js`)가 정리한다.

**Tech Stack:** Node 22, 외부 패키지 없음, CNBC 일봉(키 없음), GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-21-disparity-split-design.md`

## Global Constraints

- 규칙의 숫자는 설계서 그대로: 200일, λ = clip(MV−1, 0, 1), β 250일(150일 이상, 0~3, 전날까지), σ 60일, 보유 15·유지 30위·21거래일, 업종 4종목('기타' 제외), 비중 0.0145/15/σ20(σ20 ≥ 1%, 최대 15%), 손절 6×σ20, 추적 없음, 손절 뒤 10거래일 쉼.
- 오늘의 거래량은 모르는 값으로 다룬다(오늘의 λ = 0). 자료가 없는 날도 λ = 0.
- 지난 체결 기록과 기존 방법의 코드는 지우지 않는다. `strategy.json` v1은 `data/archive/strategy_v1.json`에 남긴다.
- API 키 없음, 새 예약 작업 없음, 화면 문구는 한국어.
- 저장소 안에서 `run.mjs`·`collect.mjs`를 직접 돌리지 않는다(복사본에서만).

## Review Focus

1. 어젯밤 거래량이 아직 없을 때(예약 누락): 그날을 평소로 보고 매매는 계속되며, 다음 실행이 빈 날을 채운다.
2. 보유 종목이 분할되거나 분할 비율이 5% 안팎 움직임과 겹칠 때(SNDK 10:1): −90% 손실로 기록되지 않는다.
3. 돈이 아직 다 옮겨지지 않은 채 첫 매수가 이루어질 때: 늦게 들어온 돈이 다음 교체일까지 놀지 않는다.
4. 새로 상장했거나 기록이 끊겼던 종목: 200일 기록이 없으면 순위에 들지 않는다.
5. 코인·선물 몫이 0원이 될 때: 화면과 계산이 0으로 나누지 않는다.

---

### Task 1: 엔진에 `dv` 추가

**Files:** Modify `engine.js` · Test `tools/test_dv.mjs`

**Interfaces — Produces:** `E.prepare(seed, live, intra, { mvol })` → `D.mvol: Float64Array`(날짜순, 모르면 NaN) · `E.dvRank(D, t)` → `[{ i, q, z, score, dis }]` 점수순 · `simulate`의 `allow: ['dv']` · `FIXED.dv`

- [ ] 테스트: 손으로 계산한 3일치 가중합과 Q·Z가 같다 / Q+Z는 잔차 누적값의 200일 이격도와 같다 / 오늘 거래량을 바꿔도 오늘 순위가 같다
- [ ] 테스트: 처음 15종목 이하 매수, 비중 = min(0.0145/15/σ, 15%), 손절가 = 매수가 − 6σ, 업종 4종목 제한
- [ ] 테스트: 21거래일째에만 30위 밖 매도, 손절된 날 빈자리 보충, 손절 종목은 10거래일 안에 다시 사지 않음(고정 규칙 모드에서도)
- [ ] 실패 확인 → 구현 → 통과 확인 → 커밋

### Task 2: 시장 거래량 배수

**Files:** Create `tools/mvol.mjs`, `data/mvol.json` · Modify `tools/session.sh`, `.github/workflows/trade.yml`, `tools/run.mjs` · Test `tools/test_dv.mjs`

**Interfaces — Produces:** `ratios(vol, elig, dates)` → `{ date: 배수 }` · `mvolOf(file)` → `(dates) => number[]` · `node tools/mvol.mjs history|update`

- [ ] 테스트: 배수 = 종목별 (그날 ÷ 직전 60거래일 중앙값)의 중앙값, 기록 40일 미만 제외, 50종목 미만이면 값 없음
- [ ] 테스트: 이미 있는 날은 그대로 두고 빠진 날만 채움
- [ ] 실패 확인 → 구현 → 통과 확인 → 커밋

### Task 3: 장기 기록 바로잡기

**Files:** Create `tools/record.mjs` · Modify `tools/verify.mjs`(longSeed), `engine.js`(prepare의 분할 확인), `tools/collect.mjs` · Test `tools/test_dv.mjs`

**Interfaces — Produces:** `closedDays(series, dates)` → `Set` · `repairSplits(closes, volumes, index)` · `tradable(closes, volumes)` → `Uint8Array` · `isSplit(ratio)`

- [ ] 테스트: 종목의 60% 미만만 값이 있는 날은 빠짐 / 거래량이 평소인 날의 1/2 급락은 분할로 고침, 거래량이 3배 넘게 터진 급락은 그대로 둠 / 60일 거래대금 중앙값 1,500만 달러 미만은 매수 대상에서 빠짐
- [ ] 테스트: SNDK 762.54 → 79.49(다음 날 시가총액 유지)를 10:1 분할로 읽음, 시가총액이 반 토막 난 −50%는 그대로 둠
- [ ] 실패 확인 → 구현 → 통과 확인 → 커밋

### Task 4: 점검과 확정 규칙 v2

**Files:** Modify `tools/verify.mjs`, `strategy.json`, `tools/test_rules.mjs`, `tools/shadow_candidate.mjs` · Create `data/archive/strategy_v1.json`

- [ ] 테스트: v2에서 `allow = { stock: ['dv'], deriv: [], crypto: [] }`, 점검 목록에 `dv`와 RP만 남음 / v1 시험은 보관한 v1 파일로 그대로 통과
- [ ] 실패 확인 → 구현(VERSION 8) → 통과 확인 → 커밋

### Task 5: 바꾸는 날의 정리

**Files:** Modify `engine.js`(keep), `deriv.js`(session), `cio.js`(verified), `tools/run.mjs` · Create `tools/flows.mjs` · Test `tools/test_dv.mjs`

**Interfaces — Produces:** `simulate({ keep: ['dv'] })` 목록 밖 보유분을 다음 종가에 "매매법 교체로 정리" · `Dv.session(st, { keep: [] })` 목록 밖 선물을 지금 시세로 정리 · `planMoves(o)` → `[{ from, to, amount }]`

- [ ] 테스트: 목록 밖 종목은 종가에 모두 매도되고 같은 종가에 `dv`를 삼 / 장중에는 팔지 않음
- [ ] 테스트: 선물 세 방법의 포지션이 장중 시세로 정리되고 `basis.qty = 0`
- [ ] 테스트: 목표가 0인 몫은 쓸 수 있는 달러를 바로 옮기고, 보내는 중이면 겹쳐 보내지 않음 / 늦게 들어온 돈은 보유 종목에 같은 비중으로 더 삼
- [ ] 실패 확인 → 구현 → 통과 확인 → 커밋

### Task 6: 화면·기록

**Files:** Modify `js/core.js`, `js/profit.js`, `js/team.js`, `README.md`, `RESEARCH.md`, `data/rd.json`

- [ ] 방법 이름 "이격 분해", 오늘 순위와 시장 거래량, 다음 교체일 표시 · 320/390/1280px 화면 확인 → 커밋

### Task 7: 합격 확인과 적용

- [ ] 복사본에서 점검 실행: 기준 ③, 파이썬 결과와 비교
- [ ] 복사본에서 오늘 장 마감까지 흉내 내어 매도·매수·돈 이동 확인
- [ ] 셋 다 넘으면 푸시 → Actions 실행 → 계좌·화면 확인. 하나라도 못 넘으면 `strategy.json`은 v1로 두고 보고
