# AirCast — 프로젝트 지침

## 하네스: AirCast 제품 개발

**목표:** AirCast(폰=리모컨+미러 라이브 웹 프레젠터)를 참가자·룸·비전 제어까지 갖춘 1만 스타급 오픈소스로 키운다.

**트리거:** AirCast 기능 추가/수정/검증/문서화 요청 시 `aircast-dev` 스킬(오케스트레이터)을 사용하라. 코드를 읽거나 고치기 전에는 `aircast-architecture` 스킬을 먼저 읽어라. 단순 질문은 직접 응답 가능.

**핵심 제약:** 의존성 0(Node 내장만) · dev 서버는 PORT=7799(7788은 라이브 데모) · slides.json에 실덱/토큰 커밋 금지 · Conventional Commits.

**변경 이력:**
| 날짜 | 변경 내용 | 대상 | 사유 |
|------|----------|------|------|
| 2026-07-16 | 초기 구성 (에이전트 4: feature-builder·vision-engineer·qa-verifier·docs-marketer / 스킬 2: aircast-dev·aircast-architecture) | 전체 | 로드맵(참가자·룸/QR·후면캠 제어·GitHub 다국어) 착수 |
| 2026-07-16 | E1~E4 전체 구현·검증·머지 (chat/presence/participant guard, rooms+upload+QR, 호모그래피 후면캠, 영문 기본 4개 국어 README) | server.js·app.js·join/room/gesture/page.html·README* | 로드맵 1차 완료. 실기기 확인 잔여: 후면캠 캘리브 실사용, iOS 채팅 오버레이, QR 스캔 |
