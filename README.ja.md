<div align="center">

# AirCast

**スマホがリモコンでありミラー — ライブWebプレゼンター。**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-ff69b4.svg)](CONTRIBUTING.md)

[English](README.md) | [한국어](README.ko.md) | **日本語** | [简体中文](README.zh-CN.md)

<img src="docs/img/present.png" alt="AirCast プレゼン画面" width="720" />

</div>

ノートPCで発表し、スマホで操作。スマホの**タッチ・スクロール・レーザー・音声・
ハンドジェスチャー**が大画面へリアルタイムにミラーリングされ、スライドには画像
だけでなく**ライブWebページ**もそのまま埋め込んでデモできます。

Node.jsファイル1つ。**npm依存ゼロ。** QRコード1枚で共有完了。

## 機能

| | 機能 | 説明 |
|---|---|---|
| <img src="docs/icons/mirror.svg" width="18" /> | **2つのミラーモード** | プレゼン主導(PC基準) / モバイル主導(大画面がスマホをピクセル単位でミラー) — スライドごとに指定 |
| <img src="docs/icons/smartphone.svg" width="18" /> | **スマホリモコン** | 前後移動・ページジャンプ・スクロール・タップ — 座標が双方向1:1同期 |
| <img src="docs/icons/crosshair.svg" width="18" /> | **レーザーポインター** | スマホで押した位置に全画面で赤い点 |
| <img src="docs/icons/globe.svg" width="18" /> | **ライブWebスライド** | Webページをスライドとして埋め込み。1行のエージェントスクリプトで内部スクロール・モーダル・タップまでミラー |
| <img src="docs/icons/users.svg" width="18" /> | **参加者ページ** | 聴衆は閲覧+チャット — メッセージが発表画面右下に半透明バブルで表示 |
| <img src="docs/icons/qr.svg" width="18" /> | **ルーム + QR** | ルーム作成→画像アップロード→QR/リンク1つで共有 — 発表・操作・参加URLを自動生成 |
| <img src="docs/icons/mic.svg" width="18" /> | **音声操作** | 「次へ」「15ページ」「下へ」、スライド名を言えばジャンプ |
| <img src="docs/icons/hand.svg" width="18" /> | **ハンドジェスチャー** | ブラウザ内MediaPipe: スワイプ=ページ送り・ポインティング=レーザー・ピンチ=クリック・グー=スクロール — スケルトン表示付き |
| <img src="docs/icons/scan.svg" width="18" /> | **リアカメラ画面マッピング** | リアカメラをプロジェクターに向け、画面の四隅をタップするだけ — **投影画面上の手**がそのままレーザー/カーソルに(射影ホモグラフィを直接求解) |
| <img src="docs/icons/shield.svg" width="18" /> | **管理者 · ルーム24時間制** | ルームは24時間で自動失効(データ保持・一般アクセス遮断)。`/admin` で閲覧・延長・完全削除 |
| <img src="docs/icons/grid.svg" width="18" /> | **ピクセルグリッド · 一方向ロック** | ピクセル整合の確認用オーバーレイ / 発表側入力のロック |

## クイックスタート

```bash
git clone https://github.com/tykimos/aircast.git && cd aircast
node server.js          # → http://localhost:7788
```

| URL | 開く人 |
|---|---|
| <img src="docs/icons/monitor.svg" width="18" /> `/present` | 大画面(PC/プロジェクター) |
| <img src="docs/icons/smartphone.svg" width="18" /> `/control` | 発表者のスマホ |
| <img src="docs/icons/users.svg" width="18" /> `/join` | 聴衆(閲覧+チャット) |
| <img src="docs/icons/qr.svg" width="18" /> `/room` | ルーム作成・アップロード・QR |
| <img src="docs/icons/hand.svg" width="18" /> `/gesture` | カメラジェスチャー(前面/背面) |
| <img src="docs/icons/file.svg" width="18" /> `/page` | デッキ管理 |

公開URLは1行: `cloudflared tunnel --url http://localhost:7788`

同じ `?room=` パラメータ同士がリアルタイム同期。途中参加でも現在のスライド・
スクロール位置・直近チャットへ即座に追従します。

## 仕組み

```mermaid
graph LR
  P["/present<br/>大画面"] <--> S["server.js<br/>依存ゼロWebSocket<br/>ルーム状態"]
  C["/control<br/>スマホリモコン"] <--> S
  J["/join<br/>聴衆 + チャット"] <--> S
  G["/gesture<br/>MediaPipe"] <--> S
  C -.->|postMessage| E["embed-agent.js<br/>ライブiframeスライド内"]
```

- `server.js` はRFC6455 WebSocketフレームを**手実装** — `ws` も `express` も不要。
- 非基準側は基準解像度でレンダリング後に縮小するため、**分数座標が全デバイスで1:1**一致。
- ジェスチャー推論は中間キャンバス(`drawImage`)上で実行 — iOS SafariのWebGL回転バグを回避し、横向きでもスケルトンが正確に重なります。
- リアカメラモードは、タップした4点から3×3射影ホモグラフィを8×8ガウス消去で直接求解(コーナー誤差 ≈ 2e-16)。

## ロードマップ

- [x] 参加者ページ + チャットオーバーレイ
- [x] ルーム・アップロード・QR共有
- [x] リアカメラ画面マッピング(ホモグラフィ)
- [ ] PDFデッキアップロード(クライアントレンダリング)
- [ ] 多言語音声コマンドパック
- [ ] 画面コーナー自動検出
- [ ] CIでのE2Eテスト

## コントリビュート

Issue・PR歓迎 — [CONTRIBUTING.md](CONTRIBUTING.md) をご覧ください。
唯一のルール: **ランタイム依存ゼロはゼロのまま。**

## ライセンス

[MIT](LICENSE) © [Taeyoung Kim (tykimos)](https://github.com/tykimos)
