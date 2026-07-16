---
name: aircast-dev
description: "AirCast 제품 개발 오케스트레이터 — 참가자(participant) 페이지·채팅 오버레이, 룸(room) 생성·자료 업로드·QR/링크 공유, 후면카메라 화면영역+손포즈 제어, GitHub 다국어 단장(영문 기본) 등 로드맵 에픽을 에이전트 팀으로 구현·검증·문서화한다. 'aircast 기능 추가/수정/개선/버그', '참가자/룸/QR/채팅/후면카메라 만들어', '다음 에픽 진행', '다시 실행/재검증/이어서', 'README 다국어/깃헙 꾸며' 요청 시 반드시 이 스킬 사용. (단순 질문·1줄 수정은 직접 처리 가능)"
---

# aircast-dev — 제품 개발 오케스트레이터

AirCast(폰=리모컨+미러 라이브 웹 프레젠터, tykimos/aircast)의 기능 에픽을 팀으로 구현한다.
**실행 모드: 하이브리드** — 구현 에픽(E1~E3)=에이전트 팀(생성-검증), 문서 에픽(E4)=서브 에이전트.
모든 Agent 호출에 `model: "opus"` 명시. 팀원은 시작 전 `aircast-architecture` 스킬을 필독한다.

## Phase 0: 컨텍스트 확인
1. `~/Projects/aircast/_workspace/` 확인:
   - 존재 + 부분 수정 요청("채팅 오버레이만 다시") → **부분 재실행**(해당 에이전트만)
   - 존재 + 새 에픽 → 이어서 진행(완료 에픽의 notes를 입력으로)
   - 미존재 → 초기 실행(`_workspace/` 생성)
2. `git -C ~/Projects/aircast status`로 미커밋 변경 확인 — 있으면 사용자에게 처리 방침 확인.
3. dev 서버(7799) 기동 여부 확인, 죽어 있으면 기동(아키텍처 스킬 §6).

## 로드맵 에픽과 수용 기준

### E1. 참가자 페이지 + 채팅 오버레이
- `/join?room=X` (ROLE=participant): 슬라이드 **따라보기 전용**(조작 emit 없음, 수신만) + 하단 채팅 입력/피드.
- 새 WS 메시지 `{t:"chat", name, text}` — 서버는 방별 최근 N(=50)개 보관, state에 포함(늦은 접속자도 최근 채팅 표시).
- 발표 화면: 채팅이 **우측 하단 투명 오버레이**로 떠오름(반투명 말풍선, 최근 4~5개, 새 메시지 슬라이드-인 후 수 초 뒤 페이드아웃, pointer-events:none, slideview에서도 표시).
- 참가자 수 카운트(state에 roles 집계)를 발표·제어 상태줄에 표시.
- **수용**: 참가자 2명 시뮬 접속 → 채팅 송신 → 발표 오버레이에 순서대로 표시·페이드 확인, 늦은 접속자에게 최근 채팅 로드, 참가자 조작이 발표에 영향 없음(read-only), 회귀 5종 PASS.

### E2. 룸 + 자료 업로드 + QR/링크 공유
- 룸별 덱: `rooms/<roomId>/slides.json`(+업로드 자산 `rooms/<roomId>/assets/`). room 파라미터가 덱 로드 경로를 결정(기존 단일 slides.json은 room=main의 기본값으로 폴백).
- `/room` 페이지: 룸 생성(짧은 ID 자동발급) → **이미지 여러 장/PDF 업로드**(PDF는 1차엔 미지원 명시 또는 클라이언트 렌더 검토 — 의존성 0 유지 판단은 builder 재량, notes에 결정 기록) → 덱 자동 구성 → **공유 카드**: 발표/제어/참가자 링크 + **QR 코드**(외부 서버 의존 없는 클라이언트 생성 — 소형 QR 인코더를 public/qr.js로 자체 포함) 표시.
- 업로드는 `POST /api/upload?room=` (multipart 파싱 직접 구현 or base64 JSON — 의존성 0).
- **수용**: 새 룸 생성→이미지 3장 업로드→참가자 링크 접속 시 그 덱이 보임, QR이 유효한 URL 인코딩(디코드 검증), room 간 상태 격리 확인, 회귀 5종 PASS.

### E3. 후면카메라 화면영역+손포즈 제어
- 시나리오: 폰 후면캠이 프로젝터/스크린을 향함. 발표자가 **스크린 위를 손으로 가리키면** 그 지점에 레이저, 포즈/모션으로 넘김·스크롤.
- 1차: `/gesture`에 **후면캠 모드** — 4모서리 수동 캘리브레이션(미리보기에서 스크린 귀퉁이 4점 탭) → 호모그래피(3×3 직접 계산)로 손끝(카메라좌표)→슬라이드 분수좌표 변환 → laser/tap/nav/scrollBy emit. 스켈레톤+캘리브레이션 사각형 오버레이 표시.
- 제스처 매핑은 기존 상태머신 재사용(스와이프=넘김, 포인팅=레이저, 핀치=탭, 주먹=스크롤).
- **수용**: 호모그래피 단위검증(알려진 4점→기대 좌표, 오차<1%), 캘리브레이션 UI 동작, 합성 좌표 주입으로 레이저가 발표 프레임 정확 지점에 표시. 실카메라 항목은 "실기기 확인 필요"로 리포트.

### E4. GitHub 다국어·1만 스타급 단장
- `README.md` **영문 기본** 재작성 + `README.ko.md`/`README.ja.md`/`README.zh-CN.md`(언어 스위처 상단 배치), 배지, 히어로 스크린샷/GIF(cheliped 캡처 활용), Features 표, Why AirCast, mermaid 아키텍처, Roadmap 체크리스트, CONTRIBUTING.md.
- repo 메타: description(영문)·topics(presentation, remote-control, websocket, mediapipe, zero-dependency, second-screen 등) — 리더가 `gh repo edit`로 적용.
- **수용**: 4개 README 내용 동등성, 링크·경로 실존, 실기능만 기재(미검증은 Roadmap), gh로 topics 반영.

## Phase 진행 (에픽당)

**Phase A — 팀 구성 (E1~E3, 실행 모드: 에이전트 팀)**
```
TeamCreate("aircast-<epic>") → 멤버: feature-builder, qa-verifier (+E3는 vision-engineer)
TaskCreate: 에픽을 3~6개 작업으로 분해(서버 프로토콜 → 클라이언트 UI → 통합 → 검증 순 의존성)
```
- 데이터 전달: 태스크(조율) + `_workspace/{epic}_{agent}_notes.md`(산출물) + SendMessage(버그/요청)
- builder/vision은 모듈 완성 즉시 qa-verifier에게 검증 요청(점진 검증). qa FAIL → 담당자 수정 → 재검증 루프.

**Phase B — 문서 (E4, 실행 모드: 서브 에이전트)**
```
Agent(docs-marketer, model:"opus") — 입력: 완료 에픽 notes + 저장소 상태. 반환: 변경 파일 목록 + repo 설정 제안
```
리더가 gh CLI로 topics/description 적용.

**Phase C — 마무리 (에픽 공통)**
1. qa 최종 리포트 확인(회귀 5종 포함) → 실패 잔존 시 사용자에게 보고(숨기지 않음)
2. Conventional Commit + push (`feat: participant page with chat overlay (E1)` 형식)
3. CLAUDE.md 변경 이력 갱신, 팀 정리(TeamDelete)
4. 사용자에게 결과 + 실기기 확인 필요 항목 + 다음 에픽 제안

## 에러 핸들링
- 에이전트 작업 실패: 1회 재시도 → 재실패 시 해당 작업 제외하고 진행, 최종 보고에 누락 명시
- qa FAIL 3회 반복(같은 항목): 루프 중단, 사용자에게 이슈 요약과 선택지 제시
- dev 서버 포트 충돌: 7799 점유 프로세스 확인 후 재기동(라이브 7788은 절대 재사용 금지)
- 상충 구현(빌더/비전이 같은 파일 충돌): 리더가 파일 소유권 재할당(app.js 제스처 모듈=vision, 그 외=builder)

## 테스트 시나리오
- **정상**: "참가자 페이지 만들어" → Phase 0(초기) → E1 팀 구성 → 서버 chat 프로토콜 → /join UI → 발표 오버레이 → qa 교차검증(2 참가자 시뮬) PASS → 커밋 → 이력 갱신 → "룸 에픽 진행할까요?"
- **에러**: qa가 "늦은 접속자에 채팅 미표시" FAIL → builder에 리포트(state에 chat 미포함) → 수정(3점 세트 재확인) → 재검증 PASS. 동일 항목 3회 FAIL 시 중단·보고.

## 진화
에픽 완료마다 피드백을 요청하고, 반복 패턴(예: 검증 스크립트 중복)은 aircast-architecture §6 레시피나 scripts/로 승격한다. 변경은 CLAUDE.md 이력에 기록.
