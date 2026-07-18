<div align="center">

# AirCast

**폰이 리모컨이자 미러 — 라이브 웹 프레젠터.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-ff69b4.svg)](CONTRIBUTING.md)

[English](README.md) | **한국어** | [日本語](README.ja.md) | [简体中文](README.zh-CN.md)

<img src="docs/img/present.png" alt="AirCast 발표 화면" width="720" />

</div>

노트북에선 발표를, 폰에선 조종을. 폰에서의 **터치·스크롤·레이저·음성·손 제스처**가
큰 화면에 실시간 미러링되고, 슬라이드에는 이미지뿐 아니라 **라이브 웹페이지**도
그대로 넣어 시연할 수 있습니다.

Node.js 파일 하나. **npm 의존성 0.** QR 하나로 공유 끝.

## 기능

| | 기능 | 설명 |
|---|---|---|
| <img src="docs/icons/mirror.svg" width="18" /> | **두 가지 미러 모드** | 프레젠테이션 주도(노트북 기준) / 모바일 주도(큰 화면이 폰을 픽셀 그대로 미러) — 슬라이드별 지정 |
| <img src="docs/icons/smartphone.svg" width="18" /> | **폰 리모컨** | 이전/다음·페이지 점프·스크롤·탭 — 좌표가 양방향 1:1 동기화 |
| <img src="docs/icons/crosshair.svg" width="18" /> | **레이저 포인터** | 폰에서 누르는 곳에 모든 화면 빨간 점 |
| <img src="docs/icons/globe.svg" width="18" /> | **라이브 웹 슬라이드** | 웹페이지를 슬라이드로 임베드. 한 줄 에이전트 스크립트면 내부 스크롤·팝업·탭까지 미러 |
| <img src="docs/icons/users.svg" width="18" /> | **참가자 페이지** | 청중이 따라보기 + 채팅 — 메시지가 발표 화면 우하단 반투명 말풍선으로 |
| <img src="docs/icons/qr.svg" width="18" /> | **룸 + QR** | 룸 만들고 이미지 올리고 QR/링크 하나로 공유 — 발표·제어·참가 URL 자동 생성 |
| <img src="docs/icons/mic.svg" width="18" /> | **음성 제어** | "다음", "15페이지", "아래로", 슬라이드 이름을 말하면 점프 (한국어 내장) |
| <img src="docs/icons/hand.svg" width="18" /> | **손 제스처** | 브라우저 내 MediaPipe: 스와이프=넘김·포인팅=레이저·핀치=클릭·주먹=스크롤 — 스켈레톤 오버레이 표시 |
| <img src="docs/icons/scan.svg" width="18" /> | **후면캠 스크린 매핑** | 폰 후면캠을 프로젝터로 향하고 네 귀퉁이만 탭 — **스크린 위 손**이 곧 레이저/커서 (원근 호모그래피 직접 풀이) |
| <img src="docs/icons/shield.svg" width="18" /> | **관리자 · 룸 24시간 수명** | 룸은 24시간 후 자동 파기(데이터 보존·일반 접근 차단), `/admin` 콘솔에서 열람·연장·영구삭제 |
| <img src="docs/icons/grid.svg" width="18" /> | **픽셀 그리드 · 단방향 잠금** | 픽셀 정합 확인용 오버레이 / 발표 기기 입력 잠금 |

## 빠른 시작

```bash
git clone https://github.com/tykimos/aircast.git && cd aircast
node server.js          # → http://localhost:7788
```

| URL | 누가 여나 |
|---|---|
| <img src="docs/icons/monitor.svg" width="18" /> `/present` | 큰 화면(노트북/프로젝터) |
| <img src="docs/icons/smartphone.svg" width="18" /> `/control` | 발표자 폰 |
| <img src="docs/icons/users.svg" width="18" /> `/join` | 청중(보기+채팅) |
| <img src="docs/icons/qr.svg" width="18" /> `/room` | 룸 생성·자료 업로드·QR |
| <img src="docs/icons/hand.svg" width="18" /> `/gesture` | 카메라 제스처(전면/후면) |
| <img src="docs/icons/file.svg" width="18" /> `/page` | 덱 관리(순서/삭제/모드) |

외부 공유는 한 줄: `cloudflared tunnel --url http://localhost:7788`

같은 `?room=` 파라미터끼리 실시간 동기화되며, 늦게 접속해도 현재
슬라이드·스크롤·최근 채팅으로 즉시 맞춰집니다.

## 동작 원리

```mermaid
graph LR
  P["/present<br/>큰 화면"] <--> S["server.js<br/>의존성 0 WebSocket<br/>룸 상태"]
  C["/control<br/>폰 리모컨"] <--> S
  J["/join<br/>청중 + 채팅"] <--> S
  G["/gesture<br/>MediaPipe 손 인식"] <--> S
  C -.->|postMessage| E["embed-agent.js<br/>라이브 iframe 슬라이드 내부"]
```

- `server.js`가 RFC6455 WebSocket 프레임을 **직접 구현** — `ws`도 `express`도 설치할 것이 없습니다.
- 비기준 쪽이 기준 해상도로 렌더 후 축소되므로 **분수 좌표가 모든 기기에서 1:1** 일치합니다.
- 제스처 추론은 중간 캔버스(`drawImage`)에서 수행 — iOS Safari의 WebGL 회전 버그를 우회해 가로에서도 스켈레톤이 정확히 겹칩니다.
- 후면캠 모드는 탭한 4점으로 3×3 원근 호모그래피를 8×8 가우스 소거로 직접 풀이(모서리 오차 ≈ 2e-16).

## 화면

| 발표 | 폰 리모컨 | 룸 공유 |
|---|---|---|
| ![present](docs/img/present.png) | ![control](docs/img/control.png) | ![room](docs/img/room.png) |

## 라이브 웹 슬라이드 내부 미러링

본인 소유 페이지를 슬라이드로 임베드할 때 한 줄만 추가하세요:

```html
<script defer src="https://<aircast-호스트>/embed-agent.js"></script>
```

에이전트는(iframe일 때만 동작) 내부 스크롤 — 팝업/모달까지 요소 경로 매칭으로 —
을 미러링하고, 같은 좌표에 탭을 재생하며, 스크롤바를 숨기고 공통 웹폰트를
고정해 기기 간 줄바꿈을 일치시킵니다.

## 로드맵

- [x] 참가자 페이지 + 채팅 오버레이
- [x] 룸·업로드·QR 공유
- [x] 후면캠 스크린 매핑(호모그래피)
- [ ] PDF 덱 업로드(클라이언트 렌더)
- [ ] 다국어 음성 명령 팩
- [ ] 스크린 모서리 자동 검출(수동 캘리브 불필요)
- [ ] CI E2E 테스트

## 기여

이슈·PR 환영합니다 — [CONTRIBUTING.md](CONTRIBUTING.md) 참고.
단 하나의 원칙: **런타임 의존성 0은 0으로 유지.**

## 라이선스

[MIT](LICENSE) © [김태영 (tykimos)](https://github.com/tykimos)
