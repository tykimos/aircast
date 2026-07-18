<div align="center">

# AirCast

**Your phone is the remote *and* the mirror — a live web presenter.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-ff69b4.svg)](CONTRIBUTING.md)
[![GitHub Stars](https://img.shields.io/github/stars/tykimos/aircast?style=social)](https://github.com/tykimos/aircast/stargazers)

**English** | [한국어](README.ko.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md)

<img src="docs/img/present.png" alt="AirCast presenter view" width="720" />

</div>

Present on any laptop. Control from any phone. Every touch, scroll, laser dot,
voice command, and hand gesture on your phone is mirrored to the big screen in
real time — and your slides can even be **live web pages**, not just images.

One tiny Node.js file. **Zero npm dependencies.** Share a QR code and go.

## Features

| | Feature | Description |
|---|---|---|
| <img src="docs/icons/mirror.svg" width="18" /> | **Two mirror modes** | Presentation-led (laptop is source of truth) or mobile-led (big screen mirrors your phone, pixel-exact) — per slide |
| <img src="docs/icons/smartphone.svg" width="18" /> | **Phone remote** | Prev/next, page jump, scroll, tap — coordinates sync 1:1 both ways |
| <img src="docs/icons/crosshair.svg" width="18" /> | **Laser pointer** | Press-and-point on the phone, red dot on every screen |
| <img src="docs/icons/globe.svg" width="18" /> | **Live web slides** | Embed any web page as a slide; with a one-line agent script, even inner scrolling, modals, and taps mirror across devices |
| <img src="docs/icons/users.svg" width="18" /> | **Audience page** | Attendees follow along read-only and chat — messages float over the presenter screen as translucent bubbles |
| <img src="docs/icons/qr.svg" width="18" /> | **Rooms + QR** | Create a room, upload images, share one QR/link — presenter, remote, and audience URLs generated instantly |
| <img src="docs/icons/mic.svg" width="18" /> | **Voice control** | "Next", "page 15", "scroll down", or say a slide's name to jump (Korean built in, easy to extend) |
| <img src="docs/icons/hand.svg" width="18" /> | **Hand gestures** | MediaPipe in-browser: swipe = navigate, point = laser, pinch = click, fist = scroll — with live skeleton overlay |
| <img src="docs/icons/scan.svg" width="18" /> | **Rear-camera screen mapping** | Point the phone's rear camera at the projector, tap the 4 screen corners once — your hand *on the projected screen* becomes the laser/cursor (perspective homography, solved in ~30 lines) |
| <img src="docs/icons/shield.svg" width="18" /> | **Admin & 24h room lifetime** | Rooms auto-expire after 24h (data kept, public access blocked); `/admin` console lists, views, renews, or purges any room |
| <img src="docs/icons/grid.svg" width="18" /> | **Pixel grid & one-way lock** | Debug overlay for pixel-perfect alignment; lock the presenter against local input |

## Quick Start

```bash
git clone https://github.com/tykimos/aircast.git && cd aircast
node server.js          # → http://localhost:7788
```

| URL | Who opens it |
|---|---|
| <img src="docs/icons/monitor.svg" width="18" /> `/present` | The big screen (laptop / projector) |
| <img src="docs/icons/smartphone.svg" width="18" /> `/control` | The presenter's phone |
| <img src="docs/icons/users.svg" width="18" /> `/join` | The audience (view + chat) |
| <img src="docs/icons/qr.svg" width="18" /> `/room` | Create a room, upload slides, get QR codes |
| <img src="docs/icons/hand.svg" width="18" /> `/gesture` | Camera gesture control (front or rear) |
| <img src="docs/icons/file.svg" width="18" /> `/page` | Deck manager (reorder / delete / mode) |

Want a public URL? One line: `cloudflared tunnel --url http://localhost:7788`

Everything on the same `?room=` parameter stays in sync — late joiners snap to
the current slide, scroll position, and recent chat instantly.

## How it works

```mermaid
graph LR
  P["/present<br/>big screen"] <--> S["server.js<br/>zero-dep WebSocket<br/>room state"]
  C["/control<br/>phone remote"] <--> S
  J["/join<br/>audience + chat"] <--> S
  G["/gesture<br/>MediaPipe hands"] <--> S
  C -.->|postMessage| E["embed-agent.js<br/>inside live iframe slides"]
```

- `server.js` implements RFC6455 WebSocket frames **by hand** — no `ws`, no `express`, nothing to install.
- The non-reference side renders at the reference resolution and scales down, so **fractional coordinates match 1:1** on every device.
- Inference for gestures runs on an intermediate canvas (`drawImage`) — this sidesteps iOS Safari's WebGL rotation bug so skeleton overlays stay aligned in landscape.
- The rear-camera mode solves a 3×3 perspective homography from 4 tapped corners via direct 8×8 Gaussian elimination (corner error ≈ 2e-16).

## Screens

| Presenter | Phone remote | Room sharing |
|---|---|---|
| ![present](docs/img/present.png) | ![control](docs/img/control.png) | ![room](docs/img/room.png) |

## Mirroring inside live web slides

Add one line to any page **you own** that you embed as a slide:

```html
<script defer src="https://<your-aircast-host>/embed-agent.js"></script>
```

The agent (active only when iframed) mirrors inner scrolling — including
popups/modals via element-path matching — replays taps at the same
coordinates, hides scrollbars, and pins a common web font so line breaks
match across devices.

## Roadmap

- [x] Participant page with chat overlay
- [x] Rooms, uploads, QR sharing
- [x] Rear-camera screen mapping (homography)
- [ ] PDF deck upload (client-side rendering)
- [ ] Multi-language voice command packs
- [ ] Auto screen-corner detection (no manual calibration)
- [ ] E2E tests in CI

## Contributing

Issues and PRs are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
The only hard rule: **zero runtime dependencies stays zero.**

## License

[MIT](LICENSE) © [Taeyoung Kim (tykimos)](https://github.com/tykimos)
