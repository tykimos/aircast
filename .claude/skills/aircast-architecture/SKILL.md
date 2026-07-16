---
name: aircast-architecture
description: "AirCast 코드베이스 지식맵 — 서버/클라이언트 구조, WebSocket 메시지 프로토콜, 미러 모드(M1/M2)와 좌표 규약, 제스처 파이프라인, iOS 함정, dev 서버·검증 레시피. AirCast 코드를 읽거나 수정하기 전, 새 WS 메시지를 추가하기 전, 검증(cheliped) 방법이 필요할 때 반드시 이 스킬을 먼저 읽을 것. feature-builder·vision-engineer·qa-verifier 공용."
---

# AirCast 아키텍처 지식맵

## 1. 파일 구조 (전부 의존성 0)
```
server.js            정적 서빙 + RFC6455 WebSocket 직접 구현 + 방(room) 상태 보관 + /api/slides 저장
slides.json          덱 정의 {title, slides:[{type:image|iframe|html, mode:1|2, src|url|html, fit, name, mirror}]}
public/app.js        발표·제어 공용 클라이언트 (ROLE로 분기) — 렌더/미러/레이저/음성/제스처 전부 여기
public/present.html  발표(ROLE=present) · control.html 제어(ROLE=control, 버튼바) · gesture.html 웹캠 전용
public/page.html     덱 관리 GUI(순서/삭제/모드, POST /api/slides → reload 브로드캐스트)
public/embed-agent.js 임베드 사이트용: 내부 스크롤(sel 경로)·탭·터치 미러, 스크롤바 제거, 웹폰트 강제
```

## 2. WebSocket 프로토콜
서버는 방별 `state`(slide·scroll·grid·oneway·slideview·pres/ctl size)를 보관, **신규 접속자에게 즉시 `{t:"state",...}` 전송**(늦은 접속 동기화). 그 외 메시지는 발신자 제외 브로드캐스트.

| t | 필드 | 저장 | 의미 |
|---|---|---|---|
| slide | i | ✓ | 절대 페이지 이동 |
| nav | d | ✗ | 상대 이동(발표가 authority로 slide 재방송) |
| scroll | x,y,target(container/iframe),sel | ✓ | 절대 스크롤(분수). sel=iframe 내부 요소 경로 |
| scrollBy | dy | ✗ | 상대 스크롤 |
| tap | x,y,kind(iframe/page) | ✗ | 클릭 재생(발표에서 ripple+iframe 전달) |
| touch | x,y,down | ✗ | 터치점 표시 |
| laser | x,y,on | ✗ | 레이저 점(발표·제어 양쪽 렌더) |
| grid / oneway / slideview | on | ✓ | 토글 동기화 |
| size | role,w,h | ✓ | 실제영역 크기 보고 |
| reload | — | ✗ | slides.json 재로드(POST /api/slides가 발생시킴) |

**새 메시지 추가 시 3점 세트**: ①server.js state 저장 여부 결정 ②app.js `handle()` 분기 ③늦은 접속자를 위한 state 반영. 하나라도 빠지면 재접속 시 어긋난다.

## 3. 미러 모드와 좌표 규약
- **M1(프레젠테이션 주도)**: 발표 해상도가 기준. 발표=화면 채움, 제어=축소 미리보기.
- **M2(모바일 주도)**: 폰 실제영역이 기준. 발표=폰 프레임 미러(점선+라벨).
- 비기준 쪽은 기준 크기로 렌더 후 `scale()` 축소 → **분수 좌표(0~1)가 1:1 대응**. 상대 크기 미수신 시 기본비율(M1=1920×1080, M2=390×844).
- 프레임 위치는 `fL,fT,fW,fH`(app.js 전역) — 오버레이(레이저·그리드·제스처 카메라)는 전부 이 프레임 기준으로 배치한다. 새 오버레이도 반드시 프레임 기준(뷰포트 기준 금지).
- 이미지 슬라이드는 프레임 자체를 이미지 비율로 잡음(내부 레터박스 없음).

## 4. 제스처 파이프라인 (app.js 내 인라인 모듈)
```
getUserMedia → <video>(숨김) → 중간 캔버스 srcC(drawImage) → MediaPipe recognizeForVideo(srcC)
                                        └→ 표시 캔버스(반투명 0.32 + 스켈레톤) — 같은 매핑 M{s,dx,dy,...}
손끝 → dispFrac(p): 표시좌표 분수로 변환 → laser/tap emit (화면에 보이는 지점 = 동작 지점)
```
- **iOS 함정 #1**: 추론은 반드시 srcC(중간 캔버스)에서 — `<video>`를 직접 넣으면 WebGL이 회전 메타데이터를 무시해 가로에서 어긋난다.
- 거울: 전면=mirror(1-x), 후면=정방향 — `gesMirror` 자동 감지. 렌즈 전환(`cycleCam`)이 iPhone의 광학 줌 대체. 하드웨어 zoom은 `track.getCapabilities().zoom` 있을 때만 슬라이더 노출.
- 상태머신: 디스크리트(스와이프/핀치/✌️)=쿨다운 0.9~1.2s+히스테리시스(핀치 0.055/0.09), 연속(레이저/✊스크롤)=매 프레임.
- 음성(`toggleVoice`): webkitSpeechRecognition ko-KR, final 결과만 `voiceCmd()` 파싱(슬라이드 이름 매칭 포함). iOS는 onend 자동 재시작.

## 5. 기타 iOS/브라우저 함정
- 전체화면: 진입은 그 기기의 제스처 필수(원격 불가) → slideview 동기 토글 + 발표에서 아무 클릭 1회 패턴. 해제는 원격 가능.
- SameSite 쿠키는 iframe에서 죽는다 → 임베드 대상 인증은 URL 토큰.
- `hidden` 속성은 CSS display에 진다 → `[hidden]{display:none!important}` 필요.
- 시스템 폰트 metric 차이로 개행이 갈린다 → embed-agent가 Pretendard 강제.
- SSE는 터널이 버퍼링 → WS 사용(이미 그렇게 됨).

## 6. dev 서버 & 검증 레시피
```bash
cd ~/Projects/aircast && PORT=7799 node server.js   # dev (7788은 라이브 데모 present-sync/launchd — 건드리지 말 것)
node -c server.js && node -c public/app.js          # 문법 체크(수정 후 항상)
```
**cheliped 검증 패턴**(qa-verifier 표준):
```bash
cd ~/.claude/skills/cheliped-browser
node scripts/cheliped-cli.mjs --session <새이름> '[
 {"cmd":"goto","args":["http://127.0.0.1:7799/present?room=t1"]},
 {"cmd":"wait","args":["1800"]},
 {"cmd":"run-js","args":["window.__c=new WebSocket(\"ws://127.0.0.1:7799/?room=t1&role=control\");window.__c.onopen=function(){window.__c.send(JSON.stringify({t:\"slide\",i:2}))};\"ok\""]},
 {"cmd":"wait","args":["1200"]},
 {"cmd":"run-js","args":["document.getElementById(\"idx\").textContent"]},
 {"cmd":"screenshot","args":["/tmp/qa.png"]}
]'
```
- **캐시 주의**: 코드 수정 후엔 반드시 **새 session 이름**(구세션은 구코드 캐시 가능).
- run-js 마지막 표현식이 반환값. 객체는 `({...})` 괄호 필수.
- 교차 검증: 한 페이지에 상대 role WS를 주입해 메시지를 쏘고, DOM 수치(idx·scrollTop·클래스·좌표)로 대조.
- 카메라/마이크는 헤드리스 불가 → 파서·매핑 함수를 `PS._vc(...)`처럼 노출해 단위 검증, 실기기 항목은 리포트에 명시.

## 7. 배포 규약
- 이 저장소(tykimos/aircast, public)가 **원본**. 커밋은 Conventional Commits.
- slides.json은 샘플만(실발표 덱·토큰·내부 URL 커밋 금지). 라이브 데모 인스턴스(~/Projects/present-sync)는 별도 — 필요 시 수동 백포트.
