/* =========================================================================
   Present-Sync — 발표 + 폰 리모컨 실시간 동기화 서버 (Node 내장 모듈만, 의존성 0)
   -------------------------------------------------------------------------
   - 정적 파일 서빙(public/, slides.json, assets/)
   - 최소 WebSocket 서버 직접 구현 (핸드셰이크 + 프레임 encode/decode)
   - 방(room) 단위로 발표(present)·제어(control) 클라이언트를 브로드캐스트 동기화
   - 서버가 방의 마지막 상태(slide/scroll)를 보관 → 새 접속자에게 즉시 전송
   실행: node server.js   (PORT 환경변수로 포트 변경, 기본 7788)
   ========================================================================= */
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = __dirname;
const PUB = path.join(ROOT, "public");
const PORT = process.env.PORT ? +process.env.PORT : 7788;

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
  ".ico": "image/x-icon", ".pdf": "application/pdf", ".mp4": "video/mp4",
  ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
};

function send(res, code, body, type) {
  res.writeHead(code, {
    "Content-Type": type || "text/plain; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-cache",
  });
  res.end(body);
}

function serveFile(res, file) {
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, "not found");
    send(res, 200, data, MIME[path.extname(file).toLowerCase()] || "application/octet-stream");
  });
}

// ---- 룸별 덱 저장 (rooms/<id>/slides.json + rooms/<id>/assets/) ----
const ROOMS_DIR = path.join(ROOT, "rooms");
const okRoom = (r) => /^[a-z0-9][a-z0-9-]{0,31}$/.test(r || "");
function deckPath(room) {                          // main(기본)은 루트 slides.json, 그 외는 rooms/<id>/
  if (!room || room === "main" || !okRoom(room)) return path.join(ROOT, "slides.json");
  const p = path.join(ROOMS_DIR, room, "slides.json");
  return fs.existsSync(p) ? p : path.join(ROOT, "slides.json");   // 룸 덱 없으면 기본 덱 폴백
}

// ---- 관리자 + 룸 수명(24h 후 파기: 일반 접근 차단, 데이터는 보존 → 관리자만 열람) ----
const ROOM_TTL = 24 * 3600 * 1000;
const ADMIN_FILE = path.join(ROOT, "data", "admin.json");
let ADMIN;
try { ADMIN = JSON.parse(fs.readFileSync(ADMIN_FILE, "utf8")); }
catch (e) {
  ADMIN = { token: crypto.randomBytes(16).toString("hex") };
  try { fs.mkdirSync(path.join(ROOT, "data"), { recursive: true }); fs.writeFileSync(ADMIN_FILE, JSON.stringify(ADMIN, null, 1)); } catch (_) {}
}
const isAdmin = (req, q) => (q && q.get("k")) === ADMIN.token || req.headers["x-admin-token"] === ADMIN.token;
function roomMeta(room) { try { return JSON.parse(fs.readFileSync(path.join(ROOMS_DIR, room, "meta.json"), "utf8")); } catch (e) { return null; } }
function saveMeta(room, meta) { try { fs.writeFileSync(path.join(ROOMS_DIR, room, "meta.json"), JSON.stringify(meta, null, 1)); } catch (e) {} }
function isExpired(room) {
  if (!room || room === "main" || !okRoom(room)) return false;
  const m = roomMeta(room); if (!m || !m.createdAt) return false;   // 메타 없는 레거시 룸은 만료 없음
  return Date.now() - m.createdAt > ROOM_TTL;
}
function listRooms() {
  let ids = []; try { ids = fs.readdirSync(ROOMS_DIR).filter(okRoom); } catch (e) {}
  return ids.map((id) => {
    const m = roomMeta(id) || {};
    let count = 0; try { count = (JSON.parse(fs.readFileSync(path.join(ROOMS_DIR, id, "slides.json"), "utf8")).slides || []).length; } catch (e) {}
    let assets = 0; try { assets = fs.readdirSync(path.join(ROOMS_DIR, id, "assets")).length; } catch (e) {}
    const createdAt = m.createdAt || null;
    return { id, createdAt, slides: count, assets, expired: isExpired(id), expiresAt: createdAt ? createdAt + ROOM_TTL : null };
  });
}
function readBody(req, cb, cap) {
  let body = ""; req.on("data", (c) => { body += c; if (body.length > (cap || 8e6)) req.destroy(); });
  req.on("end", () => cb(body));
}

// ---- HTTP router ----
const server = http.createServer((req, res) => {
  let url = decodeURIComponent(req.url.split("?")[0]);
  const q = new URLSearchParams(req.url.split("?")[1] || "");
  if (url === "/" || url === "/present") return serveFile(res, path.join(PUB, "present.html"));
  if (url === "/control") return serveFile(res, path.join(PUB, "control.html"));
  if (url === "/page") return serveFile(res, path.join(PUB, "page.html"));
  if (url === "/gesture") return serveFile(res, path.join(PUB, "gesture.html"));
  if (url === "/join") return serveFile(res, path.join(PUB, "join.html"));
  if (url === "/room") return serveFile(res, path.join(PUB, "room.html"));
  if (url === "/admin") return serveFile(res, path.join(PUB, "admin.html"));
  if (url === "/slides.json") {
    const room = q.get("room");
    if (isExpired(room) && !isAdmin(req, q)) return send(res, 410, JSON.stringify({ error: "expired", room }), MIME[".json"]);
    return serveFile(res, deckPath(room));
  }
  if (req.method === "POST" && url === "/api/slides") {          // 덱 저장(룸별)
    readBody(req, (body) => {
      try {
        const data = JSON.parse(body);
        if (!data || !Array.isArray(data.slides)) throw new Error("invalid slides");
        const room = q.get("room");
        let file = path.join(ROOT, "slides.json");
        if (room && room !== "main") {
          if (!okRoom(room)) throw new Error("bad room id");
          if (isExpired(room) && !isAdmin(req, q)) throw new Error("room expired");
          fs.mkdirSync(path.join(ROOMS_DIR, room, "assets"), { recursive: true });
          file = path.join(ROOMS_DIR, room, "slides.json");
        }
        fs.writeFileSync(file, JSON.stringify(data, null, 1));
        broadcastRoom(room || "main", { t: "reload" });          // 해당 룸만 갱신
        send(res, 200, JSON.stringify({ ok: true, count: data.slides.length }), MIME[".json"]);
      } catch (e) { send(res, 400, JSON.stringify({ error: String(e && e.message || e) }), MIME[".json"]); }
    });
    return;
  }
  if (req.method === "POST" && url === "/api/rooms") {           // 룸 생성 → 짧은 ID + 기본 덱 + 24h 수명 메타
    const id = crypto.randomBytes(4).toString("hex").slice(0, 6);
    fs.mkdirSync(path.join(ROOMS_DIR, id, "assets"), { recursive: true });
    const deck = { title: "발표 · " + id, slides: [{ type: "html", mode: 1, bg: "linear-gradient(160deg,#0b1830,#122a52)", html: "<h1>새 발표</h1><p>/room 에서 자료를 업로드하세요 · room:" + id + "</p>" }] };
    fs.writeFileSync(path.join(ROOMS_DIR, id, "slides.json"), JSON.stringify(deck, null, 1));
    saveMeta(id, { createdAt: Date.now() });
    return send(res, 200, JSON.stringify({ ok: true, id, expiresAt: Date.now() + ROOM_TTL }), MIME[".json"]);
  }
  // ---- 관리자 API (X-Admin-Token 또는 ?k=) ----
  if (url.startsWith("/api/admin/")) {
    if (!isAdmin(req, q)) return send(res, 401, JSON.stringify({ error: "unauthorized" }), MIME[".json"]);
    if (req.method === "GET" && url === "/api/admin/rooms") return send(res, 200, JSON.stringify({ ok: true, ttlMs: ROOM_TTL, rooms: listRooms() }), MIME[".json"]);
    if (req.method === "POST" && url === "/api/admin/renew") {   // 24h 연장(파기 해제)
      return readBody(req, (b) => {
        try { const { id } = JSON.parse(b); if (!okRoom(id)) throw new Error("bad id");
          saveMeta(id, Object.assign(roomMeta(id) || {}, { createdAt: Date.now() }));
          send(res, 200, JSON.stringify({ ok: true, id, expiresAt: Date.now() + ROOM_TTL }), MIME[".json"]);
        } catch (e) { send(res, 400, JSON.stringify({ error: String(e.message || e) }), MIME[".json"]); }
      });
    }
    if (req.method === "POST" && url === "/api/admin/delete") {  // 영구 삭제
      return readBody(req, (b) => {
        try { const { id } = JSON.parse(b); if (!okRoom(id)) throw new Error("bad id");
          fs.rmSync(path.join(ROOMS_DIR, id), { recursive: true, force: true });
          send(res, 200, JSON.stringify({ ok: true, id }), MIME[".json"]);
        } catch (e) { send(res, 400, JSON.stringify({ error: String(e.message || e) }), MIME[".json"]); }
      });
    }
    return send(res, 404, JSON.stringify({ error: "unknown admin api" }), MIME[".json"]);
  }
  if (req.method === "POST" && url === "/api/upload") {          // 자료 업로드(base64 JSON, 룸 필수)
    readBody(req, (body) => {
      try {
        const data = JSON.parse(body);
        const room = data.room;
        if (!okRoom(room)) throw new Error("bad room id");
        if (isExpired(room) && !isAdmin(req, q)) throw new Error("room expired");
        if (!Array.isArray(data.files) || !data.files.length) throw new Error("no files");
        const dir = path.join(ROOMS_DIR, room, "assets");
        fs.mkdirSync(dir, { recursive: true });
        const saved = [];
        for (const f of data.files.slice(0, 200)) {
          const safe = String(f.name || "file").replace(/[^\w.\-가-힣]/g, "_").slice(0, 80);
          const ext = path.extname(safe).toLowerCase();
          if (![".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"].includes(ext)) continue;   // 이미지 전용(1차)
          const buf = Buffer.from(String(f.data || ""), "base64");
          if (!buf.length || buf.length > 15e6) continue;
          const name = Date.now().toString(36) + "-" + safe;
          fs.writeFileSync(path.join(dir, name), buf);
          saved.push("/rooms/" + room + "/assets/" + name);
        }
        send(res, 200, JSON.stringify({ ok: true, paths: saved }), MIME[".json"]);
      } catch (e) { send(res, 400, JSON.stringify({ error: String(e && e.message || e) }), MIME[".json"]); }
    }, 60e6);
    return;
  }
  if (url === "/health") return send(res, 200, JSON.stringify({ ok: true, rooms: Object.keys(rooms) }), MIME[".json"]);
  // 만료 룸 자산 차단(관리자 제외) — /rooms/<id>/...
  if (url.startsWith("/rooms/")) {
    const rid = url.split("/")[2];
    if (isExpired(rid) && !isAdmin(req, q)) return send(res, 410, "room expired");
    if (url.split("/")[3] === "meta.json") return send(res, 403, "forbidden");   // 메타는 비공개
  }
  // static under public/, assets/, rooms/
  let base = (url.startsWith("/assets/") || url.startsWith("/rooms/")) ? ROOT : PUB;
  let file = path.normalize(path.join(base, url));
  if (!file.startsWith(ROOT)) return send(res, 403, "forbidden");
  serveFile(res, file);
});

/* ---------------------------------------------------------------------------
   Minimal WebSocket server (RFC6455, text frames) — zero dependency
--------------------------------------------------------------------------- */
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const rooms = {}; // room -> { clients:Set, state:{...} }

function getRoom(name) {
  if (!rooms[name]) rooms[name] = { clients: new Set(), state: { slide: 0, scroll: { x: 0, y: 0 }, frame: null, pres: null, ctl: null, grid: false, oneway: false, slideview: false, chat: [] } };
  return rooms[name];
}

function roomCounts(room) {
  const c = { present: 0, control: 0, participant: 0 };
  for (const cl of room.clients) if (c[cl.role] !== undefined) c[cl.role]++;
  return c;
}
function broadcastRoom(name, obj) {
  const r = rooms[name]; if (!r) return;
  const m = encodeFrame(JSON.stringify(obj));
  for (const c of r.clients) { try { c.socket.write(m); } catch (e) {} }
}

function wsAccept(key) {
  return crypto.createHash("sha1").update(key + WS_GUID).digest("base64");
}

function broadcastAll(obj) {                       // 모든 방의 모든 클라이언트에 전송
  const m = encodeFrame(JSON.stringify(obj));
  for (const r of Object.values(rooms)) for (const c of r.clients) { try { c.socket.write(m); } catch (e) {} }
}

function encodeFrame(str) {
  const payload = Buffer.from(str, "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    header = Buffer.from([0x81, 126, (len >> 8) & 255, len & 255]);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81; header[1] = 127;
    header.writeUInt32BE(Math.floor(len / 2 ** 32), 2);
    header.writeUInt32BE(len >>> 0, 6);
  }
  return Buffer.concat([header, payload]);
}

// parse as many complete frames as available; returns {messages, rest, close}
function drainFrames(buf) {
  const messages = [];
  let close = false;
  let off = 0;
  while (off + 2 <= buf.length) {
    const b0 = buf[off], b1 = buf[off + 1];
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f;
    let p = off + 2;
    if (len === 126) { if (p + 2 > buf.length) break; len = buf.readUInt16BE(p); p += 2; }
    else if (len === 127) { if (p + 8 > buf.length) break; len = Number(buf.readBigUInt64BE(p)); p += 8; }
    let mask;
    if (masked) { if (p + 4 > buf.length) break; mask = buf.slice(p, p + 4); p += 4; }
    if (p + len > buf.length) break; // incomplete payload
    let payload = buf.slice(p, p + len);
    if (masked) { const out = Buffer.alloc(len); for (let i = 0; i < len; i++) out[i] = payload[i] ^ mask[i & 3]; payload = out; }
    off = p + len;
    if (opcode === 0x8) { close = true; break; }        // close
    else if (opcode === 0x9) { /* ping */ }             // ignore
    else if (opcode === 0x1) messages.push(payload.toString("utf8")); // text
  }
  return { messages, rest: buf.slice(off), close };
}

server.on("upgrade", (req, socket) => {
  const key = req.headers["sec-websocket-key"];
  if (!key) { socket.destroy(); return; }
  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\n" +
    "Upgrade: websocket\r\nConnection: Upgrade\r\n" +
    "Sec-WebSocket-Accept: " + wsAccept(key) + "\r\n\r\n"
  );
  const q = (req.url.split("?")[1] || "");
  const params = new URLSearchParams(q);
  const roomName = params.get("room") || "main";
  const role = params.get("role") || "present";
  const room = getRoom(roomName);
  const client = { socket, role, id: crypto.randomBytes(4).toString("hex") };
  room.clients.add(client);

  function safeSend(obj) { try { socket.write(encodeFrame(JSON.stringify(obj))); } catch (e) {} }

  // 접속 즉시 현재 방 상태 전송 → 새 폰/노트북이 바로 같은 화면(최근 채팅·인원 포함)
  safeSend({ t: "state", ...room.state, presence: roomCounts(room), you: client.id });
  broadcastRoom(roomName, { t: "presence", ...roomCounts(room) });

  let buf = Buffer.alloc(0);
  socket.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    const { messages, rest, close } = drainFrames(buf);
    buf = rest;
    for (const m of messages) {
      let msg; try { msg = JSON.parse(m); } catch (e) { continue; }
      if (client.role === "participant" && msg.t !== "chat") continue;   // 참가자는 채팅만(read-only 강제)
      msg.from = client.id;
      // 서버가 마지막 상태 갱신 (지각 접속자용)
      if (msg.t === "slide") room.state.slide = msg.i;
      else if (msg.t === "scroll") room.state.scroll = { x: msg.x, y: msg.y, target: msg.target, sel: msg.sel };
      else if (msg.t === "frame") room.state.frame = msg.frame;
      else if (msg.t === "size") { if (msg.role === "present" || msg.role === "control") room.state[msg.role === "present" ? "pres" : "ctl"] = { w: msg.w, h: msg.h }; else continue; }  // participant 크기는 기준에 미반영
      else if (msg.t === "chat") {
        msg.name = String(msg.name || "익명").slice(0, 24); msg.text = String(msg.text || "").slice(0, 300).trim(); msg.ts = Date.now();
        if (!msg.text) continue;
        room.state.chat = (room.state.chat || []).concat([{ name: msg.name, text: msg.text, ts: msg.ts }]).slice(-50);
      }
      else if (msg.t === "grid") room.state.grid = !!msg.on;
      else if (msg.t === "oneway") room.state.oneway = !!msg.on;
      else if (msg.t === "slideview") room.state.slideview = !!msg.on;
      // tap/touch/laser 는 저장하지 않고 브로드캐스트만 (일회성 이벤트)
      // 같은 방의 다른 클라이언트에게 브로드캐스트 (본인 제외)
      for (const c of room.clients) if (c !== client) { try { c.socket.write(encodeFrame(JSON.stringify(msg))); } catch (e) {} }
    }
    if (close) socket.end();
  });
  const cleanup = () => { room.clients.delete(client); if (room.clients.size === 0) delete rooms[roomName]; else broadcastRoom(roomName, { t: "presence", ...roomCounts(room) }); };
  socket.on("close", cleanup);
  socket.on("error", cleanup);
});

server.listen(PORT, () => {
  console.log("Present-Sync on http://localhost:" + PORT);
  console.log("  발표: /present   제어(폰): /control");
});
