<div align="center">

# AirCast

**手机既是遥控器也是镜像 — 实时 Web 演示器。**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-ff69b4.svg)](CONTRIBUTING.md)

[English](README.md) | [한국어](README.ko.md) | [日本語](README.ja.md) | **简体中文**

<img src="docs/img/present.png" alt="AirCast 演示画面" width="720" />

</div>

笔记本上演示，手机上操控。手机上的**触摸、滚动、激光笔、语音、手势**都会实时
镜像到大屏幕，幻灯片不仅支持图片，还能直接嵌入**实时网页**进行演示。

一个 Node.js 文件。**零 npm 依赖。** 一张二维码即可分享。

## 功能

| | 功能 | 说明 |
|---|---|---|
| <img src="docs/icons/mirror.svg" width="18" /> | **两种镜像模式** | 演示主导(以电脑为基准) / 移动主导(大屏像素级镜像手机) — 可按幻灯片设置 |
| <img src="docs/icons/smartphone.svg" width="18" /> | **手机遥控** | 上一页/下一页、跳页、滚动、点击 — 坐标双向 1:1 同步 |
| <img src="docs/icons/crosshair.svg" width="18" /> | **激光笔** | 手机按住哪里，所有屏幕就在哪里显示红点 |
| <img src="docs/icons/globe.svg" width="18" /> | **实时网页幻灯片** | 将网页嵌入为幻灯片；加一行代理脚本，内部滚动、弹窗、点击也能镜像 |
| <img src="docs/icons/users.svg" width="18" /> | **观众页面** | 观众只读跟随并聊天 — 消息以半透明气泡浮现在演示屏右下角 |
| <img src="docs/icons/qr.svg" width="18" /> | **房间 + 二维码** | 创建房间、上传图片、一个二维码/链接搞定分享 — 自动生成演示/遥控/观众 URL |
| <img src="docs/icons/mic.svg" width="18" /> | **语音控制** | "下一页"、"第15页"、"向下"，说出幻灯片名称即可跳转 |
| <img src="docs/icons/hand.svg" width="18" /> | **手势控制** | 浏览器内 MediaPipe:挥手=翻页、指点=激光、捏合=点击、握拳=滚动 — 带骨架叠加显示 |
| <img src="docs/icons/scan.svg" width="18" /> | **后置摄像头屏幕映射** | 将手机后摄对准投影幕,点按屏幕四角一次 — **投影幕上的手**即为激光/光标(直接求解透视单应矩阵) |
| <img src="docs/icons/shield.svg" width="18" /> | **管理员 · 房间24小时时效** | 房间24小时后自动失效(数据保留、公共访问被阻止),`/admin` 控制台可查看、续期或永久删除 |
| <img src="docs/icons/grid.svg" width="18" /> | **像素网格 · 单向锁定** | 像素对齐调试叠加层 / 锁定演示端本地输入 |

## 快速开始

```bash
git clone https://github.com/tykimos/aircast.git && cd aircast
node server.js          # → http://localhost:7788
```

| URL | 谁来打开 |
|---|---|
| <img src="docs/icons/monitor.svg" width="18" /> `/present` | 大屏(电脑/投影) |
| <img src="docs/icons/smartphone.svg" width="18" /> `/control` | 演讲者手机 |
| <img src="docs/icons/users.svg" width="18" /> `/join` | 观众(观看+聊天) |
| <img src="docs/icons/qr.svg" width="18" /> `/room` | 创建房间·上传·二维码 |
| <img src="docs/icons/hand.svg" width="18" /> `/gesture` | 摄像头手势(前置/后置) |
| <img src="docs/icons/file.svg" width="18" /> `/page` | 幻灯片管理 |

需要公网地址?一行命令:`cloudflared tunnel --url http://localhost:7788`

相同 `?room=` 参数的所有端实时同步,中途加入也会立即对齐当前页、滚动位置和最近聊天。

## 工作原理

```mermaid
graph LR
  P["/present<br/>大屏"] <--> S["server.js<br/>零依赖 WebSocket<br/>房间状态"]
  C["/control<br/>手机遥控"] <--> S
  J["/join<br/>观众 + 聊天"] <--> S
  G["/gesture<br/>MediaPipe"] <--> S
  C -.->|postMessage| E["embed-agent.js<br/>实时 iframe 幻灯片内"]
```

- `server.js` **手写实现** RFC6455 WebSocket 帧 — 无需 `ws`、无需 `express`。
- 非基准端按基准分辨率渲染后再缩放,**分数坐标在所有设备上 1:1** 对应。
- 手势推理在中间画布(`drawImage`)上进行 — 绕开 iOS Safari 的 WebGL 旋转缺陷,横屏下骨架依然精准贴合。
- 后摄模式由 4 个点按角点直接用 8×8 高斯消元求解 3×3 透视单应矩阵(角点误差 ≈ 2e-16)。

## 路线图

- [x] 观众页面 + 聊天叠加层
- [x] 房间、上传、二维码分享
- [x] 后摄屏幕映射(单应矩阵)
- [ ] PDF 上传(客户端渲染)
- [ ] 多语言语音命令包
- [ ] 屏幕角点自动检测
- [ ] CI 中的 E2E 测试

## 贡献

欢迎 Issue 与 PR — 参见 [CONTRIBUTING.md](CONTRIBUTING.md)。
唯一铁律:**零运行时依赖,永远保持为零。**

## 许可证

[MIT](LICENSE) © [Taeyoung Kim (tykimos)](https://github.com/tykimos)
