/* Present-Sync 공용 클라이언트 — 발표(present)·제어(control).
   모드(슬라이드별, slides.json):
     1 = 프레젠테이션 주도: 발표 해상도가 기준, 제어가 축소해서 봄.
     2 = 모바일 제어 주도: 폰 실제영역이 기준, 발표가 미러(현재 대시보드 iframe).
   비-기준(non-ref) 쪽은 기준 크기로 콘텐츠를 렌더한 뒤 CSS로 축소(레터박스) → 좌표 1:1.
   해상도 오버레이(점선+라벨)는 양쪽 상단에 표시. 스크롤/탭/터치/레이저 동기화. */
(function () {
  const ROLE = window.ROLE || "present";
  const isPresent = ROLE === "present";
  const isCtl = ROLE === "control";               // participant는 보기+채팅 전용(조작 emit 없음)
  const ROOM = new URLSearchParams(location.search).get("room") || "main";
  const ADMIN_K = new URLSearchParams(location.search).get("k") || "";       // 관리자 열람(만료 룸 우회)
  const deckURL = (extra) => "slides.json?room=" + encodeURIComponent(ROOM) + (ADMIN_K ? "&k=" + encodeURIComponent(ADMIN_K) : "") + (extra || "");

  const stage = document.getElementById("stage");
  const idxLabel = document.getElementById("idx");
  let slides = [], cur = -1, applying = false;
  let ws = null, wsReady = false, pending = null;
  let presSize = null, ctlSize = null;           // 양측 실제영역 크기
  let gridOn = false;                            // 그리드 오버레이(모든 슬라이드 위)
  let onewayOn = false;                           // 단방향제어: 켜면 발표는 입력 차단(모바일만 제어)
  let laserModeOn = false, ldown = false;         // 레이저 모드(제어): 켜면 누르는 동안 레이저
  let deviceEl = null, overlay = null, blockEl = null, laserLayer = null;
  let canvas = { w: 1, h: 1 };                    // 기준 캔버스 크기
  let fL = 0, fT = 0, fW = 1, fH = 1;             // 발표화면상 프레임 위치/크기(효과 매핑용)
  const imgCache = {}, imgAR = {};                // 이미지 프리로드 캐시 + 종횡비
  function imgAspect(src) { return imgAR[src] || (16 / 9); }
  function preload(src) {
    if (!src || imgCache[src]) return;
    const im = new Image(); im.decoding = "async";
    im.onload = function () { imgAR[src] = im.naturalWidth / im.naturalHeight; if ((slides[cur] || {}).src === src) relayout(); };
    im.src = src; imgCache[src] = im;
  }

  // ---------- WebSocket ----------
  function connect() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${proto}://${location.host}/?room=${encodeURIComponent(ROOM)}&role=${ROLE}`);
    ws.onopen = () => { wsReady = true; setDot(true); setTimeout(reportSize, 120); };
    ws.onclose = () => { wsReady = false; setDot(false); setTimeout(connect, 1000); };
    ws.onerror = () => { try { ws.close(); } catch (e) {} };
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (_) { return; } handle(m); };
  }
  function emit(o) { if (wsReady) try { ws.send(JSON.stringify(o)); } catch (e) {} }
  function setDot(on) { const d = document.getElementById("dot"); if (d) d.className = on ? "on" : "off"; }

  function handle(m) {
    if (m.t === "state") {
      presSize = m.pres || presSize; ctlSize = m.ctl || ctlSize; gridOn = !!m.grid; onewayOn = !!m.oneway; slideviewOn = !!m.slideview;
      if (m.presence) updatePresence(m.presence);
      if (Array.isArray(m.chat)) dispatchEvent(new CustomEvent("ps-chat-history", { detail: m.chat }));   // 늦은 접속자: 최근 채팅 로드(join 페이지 피드)
      if (!slides.length) { pending = m; return; }
      relayout(); go(m.slide || 0, true); updateGridBtn(); applyOneway(); updateOnewayBtn(); applySlideview();
      if (m.scroll) setTimeout(() => applyScroll(m.scroll), 90);
    } else if (m.t === "size") {
      if (m.role === "present") presSize = { w: m.w, h: m.h }; else ctlSize = { w: m.w, h: m.h };
      relayout();
    } else if (m.t === "slide") go(m.i, true);
    else if (m.t === "scroll") applyScroll(m);
    else if (m.t === "tap") { if (isPresent) { ripple(m.x, m.y); if (m.kind === "iframe") applyTapIframe(m.x, m.y); } }
    else if (m.t === "touch") { if (isPresent) touchDot(m.x, m.y, m.down); }
    else if (m.t === "laser") { laser(m.x, m.y, m.on); }   // 발표·제어 양쪽에 레이저 점 표시
    else if (m.t === "grid") { gridOn = m.on; applyGrid(); updateGridBtn(); }
    else if (m.t === "oneway") { onewayOn = m.on; applyOneway(); updateOnewayBtn(); }
    else if (m.t === "slideview") { slideviewOn = m.on; applySlideview(); }
    else if (m.t === "reload") { reloadSlides(); }
    else if (m.t === "nav") { if (isPresent) go(cur + (m.d || 0)); else go(cur + (m.d || 0), true); }   // 제스처/외부 리모컨용 상대 이동(발표가 authority로 slide 재방송)
    else if (m.t === "scrollBy") { applyScrollBy(m.dy || 0); }
    else if (m.t === "chat") { chatBubble(m); dispatchEvent(new CustomEvent("ps-chat", { detail: m })); }
    else if (m.t === "presence") { updatePresence(m); }
  }

  // ---------- 채팅 오버레이(발표 우하단 투명) + presence ----------
  let chatLayer = null;
  function chatBubble(m) {
    if (!isPresent) return;                        // 오버레이는 발표 화면 전용
    if (!chatLayer) { chatLayer = document.createElement("div"); chatLayer.className = "chatlayer"; document.body.appendChild(chatLayer); }
    const b = document.createElement("div"); b.className = "cbub";
    const nm = document.createElement("b"); nm.textContent = m.name || "익명";
    b.appendChild(nm); b.appendChild(document.createTextNode(" " + (m.text || "")));
    chatLayer.appendChild(b);
    while (chatLayer.children.length > 5) chatLayer.firstChild.remove();   // 최근 5개 유지
    setTimeout(() => { b.classList.add("fade"); setTimeout(() => b.remove(), 900); }, 6500);
  }
  function updatePresence(p) {
    const el = document.getElementById("peeps"); if (!el) return;
    el.textContent = "👥" + (p.participant || 0) + (isPresent || isCtl ? " · 🎥" + (p.present || 0) + " 📱" + (p.control || 0) : "");
  }
  function applyScrollBy(dy) {
    if (curType() === "iframe") { const f = deviceEl && deviceEl.querySelector("iframe.embed"); if (f && f.contentWindow) f.contentWindow.postMessage({ __ps: 1, t: "applyScrollBy", dy }, "*"); }
    else if (deviceEl) { applying = true; deviceEl.scrollTop += dy * deviceEl.clientHeight; requestAnimationFrame(() => { applying = false; }); }
  }
  function reloadSlides() {
    fetch(deckURL("&ts=" + Date.now())).then((r) => r.json()).then((data) => {
      slides = data.slides || []; buildPageSelect();
      let c = cur < 0 ? 0 : Math.min(cur, slides.length - 1); if (c < 0) c = 0;
      cur = -1; go(c, true);
    }).catch(() => {});
  }

  // ---------- 자기 실제영역 크기 보고 ----------
  let szT;
  function reportSize() {
    clearTimeout(szT);
    szT = setTimeout(() => {
      const w = Math.round(stage.clientWidth), h = Math.round(stage.clientHeight);
      if (w > 0 && h > 0) {
        if (isPresent || isCtl) emit({ t: "size", role: ROLE, w, h });   // 참가자 크기는 기준에 미반영
        if (isPresent) presSize = { w, h }; else if (isCtl) ctlSize = { w, h };
        const fi = document.getElementById("footinfo"); if (fi) fi.textContent = "실제영역 " + w + "×" + h + " · room:" + ROOM;
        relayout();
      } else setTimeout(reportSize, 200);
    }, 90);
  }

  // ---------- 모드/기준 판정 ----------
  function slideMode() { return (slides[cur] || {}).mode === 2 ? 2 : ((slides[cur] || {}).mode === 1 ? 1 : 1); }
  function amRef() { const m = slideMode(); return (m === 2 && isCtl) || (m === 1 && isPresent); }   // 기준은 발표/제어만(참가자는 항상 뷰어)
  function refSize() { return slideMode() === 2 ? ctlSize : presSize; }

  // ---------- 레이아웃(디바이스 프레임 + 오버레이) ----------
  function ensure() {
    if (!deviceEl) { deviceEl = document.createElement("div"); deviceEl.className = "device"; deviceEl.addEventListener("scroll", onScroll, { passive: true }); stage.appendChild(deviceEl); }
    if (!blockEl && isPresent) { blockEl = document.createElement("div"); blockEl.className = "block"; blockEl.hidden = true; stage.appendChild(blockEl); }
    if (!laserLayer && isCtl) {                   // 레이저 캡처 레이어(제어 전용)
      laserLayer = document.createElement("div"); laserLayer.className = "laserlayer"; laserLayer.hidden = true; stage.appendChild(laserLayer);
      const lf = (e) => { const r = deviceEl.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))), y: Math.max(0, Math.min(1, (e.clientY - r.top) / (r.height || 1))) }; };
      laserLayer.addEventListener("pointerdown", (e) => { ldown = true; try { laserLayer.setPointerCapture(e.pointerId); } catch (_) {} const f = lf(e); emit({ t: "laser", x: f.x, y: f.y, on: true }); laser(f.x, f.y, true); });
      laserLayer.addEventListener("pointermove", (e) => { if (!ldown) return; const f = lf(e); emit({ t: "laser", x: f.x, y: f.y, on: true }); laser(f.x, f.y, true); });
      const lup = () => { if (!ldown) return; ldown = false; emit({ t: "laser", on: false }); laser(0, 0, false); };
      ["pointerup", "pointercancel", "pointerleave"].forEach((t) => laserLayer.addEventListener(t, lup));
      laserLayer.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });  // iOS: 스크롤/당겨새로고침 차단
    }
    if (!overlay) {
      overlay = document.createElement("div"); overlay.className = "overlay";
      overlay.innerHTML = '<canvas class="gridcanvas" hidden></canvas><div class="dev-outline"></div><div class="dev-label"></div><div class="laser" hidden></div><div class="touchdot" hidden></div>';
      stage.appendChild(overlay);
    }
  }
  function relayout() {
    ensure();
    const sw = stage.clientWidth || 1, sh = stage.clientHeight || 1;
    const cs = slides[cur] || {};
    if (cs.type === "image") {                    // 이미지: 프레임을 이미지 비율에 꽉 맞춤(내부 레터박스 없음)
      const ar = imgAspect(cs.src);
      let cw = sw, ch = sw / ar; if (ch > sh) { ch = sh; cw = ch * ar; }
      cw = Math.round(cw); ch = Math.round(ch);
      canvas = { w: cw, h: ch };
      fW = cw; fH = ch; fL = Math.round((sw - cw) / 2); fT = Math.round((sh - ch) / 2);
      deviceEl.style.width = cw + "px"; deviceEl.style.height = ch + "px";
      deviceEl.style.transform = "none"; deviceEl.style.left = fL + "px"; deviceEl.style.top = fT + "px";
      stage.classList.toggle("mirror", true);
      deviceEl.style.setProperty("--u", (Math.min(cw, ch) / 100) + "px");
      const oi = overlay.querySelector(".dev-outline"), li = overlay.querySelector(".dev-label");
      oi.style.left = fL + "px"; oi.style.top = fT + "px"; oi.style.width = fW + "px"; oi.style.height = fH + "px";
      li.style.left = fL + "px"; li.style.top = fT + "px"; li.textContent = "🖼 " + cw + " × " + ch;
      applyGrid(); return;
    }
    let ref = amRef() ? null : refSize();
    // 상대 크기 미수신 시 모드별 기본 비율로 (M1=가로 16:9, M2=폰 세로) — 세로/가로가 뒤집혀 보이는 것 방지
    if (!amRef() && !ref) ref = slideMode() === 2 ? { w: 390, h: 844 } : { w: 1920, h: 1080 };
    if (!ref) {                                   // 기준(자기 화면 채움)
      canvas = { w: sw, h: sh };
      deviceEl.style.width = "100%"; deviceEl.style.height = "100%";
      deviceEl.style.transform = "none"; deviceEl.style.left = "0"; deviceEl.style.top = "0";
      fL = 0; fT = 0; fW = sw; fH = sh;
      stage.classList.toggle("mirror", false);
    } else {                                      // 비-기준 → 기준 크기로 렌더 후 축소(레터박스)
      canvas = { w: ref.w, h: ref.h };
      const s = Math.min(sw / ref.w, sh / ref.h);
      fW = Math.round(ref.w * s); fH = Math.round(ref.h * s);
      fL = Math.round((sw - fW) / 2); fT = Math.round((sh - fH) / 2);
      deviceEl.style.width = ref.w + "px"; deviceEl.style.height = ref.h + "px";
      deviceEl.style.transform = "scale(" + s + ")"; deviceEl.style.left = fL + "px"; deviceEl.style.top = fT + "px";
      stage.classList.toggle("mirror", true);
    }
    deviceEl.style.setProperty("--u", (Math.min(canvas.w, canvas.h) / 100) + "px");  // 캔버스 기준 단위(양쪽 동일 글씨 크기)
    const o = overlay.querySelector(".dev-outline"), lb = overlay.querySelector(".dev-label");
    o.style.left = fL + "px"; o.style.top = fT + "px"; o.style.width = fW + "px"; o.style.height = fH + "px";
    lb.style.left = fL + "px"; lb.style.top = fT + "px";
    lb.textContent = "📱 " + Math.round(canvas.w) + " × " + Math.round(canvas.h) + " · M" + slideMode();
    applyGrid();
  }
  function mapX(fx) { return fL + fx * fW; }
  function mapY(fy) { return fT + fy * fH; }

  // ---------- 오버레이 효과(발표) ----------
  function ripple(fx, fy) { if (!overlay) return; const r = document.createElement("div"); r.className = "rip"; r.style.left = mapX(fx) + "px"; r.style.top = mapY(fy) + "px"; overlay.appendChild(r); setTimeout(() => r.remove(), 650); }
  function touchDot(fx, fy, down) { if (!overlay) return; const d = overlay.querySelector(".touchdot"); if (!down) { d.hidden = true; return; } d.hidden = false; d.style.left = mapX(fx) + "px"; d.style.top = mapY(fy) + "px"; }
  function laser(fx, fy, on) { if (!overlay) return; const l = overlay.querySelector(".laser"); if (!on) { l.hidden = true; return; } l.hidden = false; l.style.left = mapX(fx) + "px"; l.style.top = mapY(fy) + "px"; }

  // ---------- 그리드 오버레이 ----------
  function applyGrid() {
    const gc = overlay && overlay.querySelector(".gridcanvas"); if (!gc) return;
    if (!gridOn) { gc.hidden = true; return; }
    gc.hidden = false;
    const dpr = window.devicePixelRatio || 1, w = canvas.w || 1, h = canvas.h || 1, s = fW / w;
    gc.style.left = fL + "px"; gc.style.top = fT + "px"; gc.style.width = fW + "px"; gc.style.height = fH + "px";
    gc.width = Math.max(1, Math.round(fW * dpr)); gc.height = Math.max(1, Math.round(fH * dpr));
    const ctx = gc.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, fW, fH);
    function V(cx) { const px = Math.round(cx * s) + .5; ctx.moveTo(px, 0); ctx.lineTo(px, fH); }
    function H(cy) { const py = Math.round(cy * s) + .5; ctx.moveTo(0, py); ctx.lineTo(fW, py); }
    ctx.strokeStyle = "rgba(80,140,255,.18)"; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 0; x <= w; x += 10) V(x); for (let y = 0; y <= h; y += 10) H(y); ctx.stroke();
    ctx.strokeStyle = "rgba(120,170,255,.42)"; ctx.beginPath();
    for (let x = 0; x <= w; x += 50) V(x); for (let y = 0; y <= h; y += 50) H(y); ctx.stroke();
    ctx.fillStyle = "rgba(150,190,255,.9)"; ctx.font = "10px monospace"; ctx.textAlign = "left";
    for (let x = 0; x <= w; x += 50) ctx.fillText(x, x * s + 2, 10);
    for (let y = 0; y <= h; y += 50) ctx.fillText(y, 2, y * s + 10);
    ctx.strokeStyle = "rgba(49,130,246,.7)"; ctx.beginPath();
    for (let x = 0; x <= w; x += 100) V(x); for (let y = 0; y <= h; y += 100) H(y); ctx.stroke();
    ctx.strokeStyle = "#ff3b3b"; ctx.lineWidth = 2; ctx.strokeRect(1, 1, fW - 2, fH - 2);
    ctx.fillStyle = "#ff3b3b"; ctx.fillRect(0, 0, 8, 8); ctx.fillRect(fW - 8, fH - 8, 8, 8);
    ctx.fillStyle = "rgba(130,175,255,.85)"; ctx.textAlign = "center";
    ctx.font = "800 " + Math.max(15, Math.min(40, fW * 0.085)) + "px system-ui,sans-serif";
    ctx.fillText(Math.round(w) + " × " + Math.round(h), fW / 2, fH / 2); ctx.textAlign = "left";
  }
  function updateGridBtn() { const b = document.getElementById("gridbtn"); if (b) b.classList.toggle("on", gridOn); }
  function toggleGrid() { gridOn = !gridOn; emit({ t: "grid", on: gridOn }); applyGrid(); updateGridBtn(); }

  // ---------- 전체화면(슬라이드 뷰) — 동기화 토글 + 데스크톱은 OS 전체화면도 시도 ----------
  let slideviewOn = false, fsPromptEl = null;
  function fsActive() { return document.fullscreenElement || document.webkitFullscreenElement; }
  function showFsPrompt(on) {                       // 발표: 원격 전체화면 요청 시 1클릭 프롬프트(브라우저 보안상 필요)
    if (!isPresent) return;
    if (on) {
      if (!fsPromptEl) {
        fsPromptEl = document.createElement("div"); fsPromptEl.className = "fsprompt";
        fsPromptEl.innerHTML = '<button>▶ 전체화면 시작</button><small>화면 아무 곳이나 클릭(또는 아무 키)하면 전체화면이 됩니다 — 브라우저 보안상 이 기기의 제스처 1회가 필요합니다</small>';
        fsPromptEl.querySelector("button").onclick = (e) => { e.stopPropagation(); osFS(true); showFsPrompt(false); };
        document.body.appendChild(fsPromptEl);
      }
      fsPromptEl.hidden = false;
    } else if (fsPromptEl) fsPromptEl.hidden = true;
  }
  function applySlideview() {
    document.body.classList.toggle("slideview", slideviewOn); updateFsBtn();
    if (isPresent) {
      if (slideviewOn && !fsActive()) {
        osFS(true);                                            // 자동 진입 시도(활성화 남아있으면 성공)
        setTimeout(() => { if (slideviewOn && !fsActive()) showFsPrompt(true); }, 120);  // 막히면 1제스처 프롬프트
      } else showFsPrompt(false);
      if (!slideviewOn && fsActive()) osFS(false);             // OFF: 진짜 전체화면 종료(원격 자동)
    }
    setTimeout(reportSize, 60);
  }
  // 프롬프트 표시 중엔 발표 화면의 "아무 클릭/키"로도 진입 (버튼 조준 불필요)
  function anyGestureFS(e) {
    if (!fsPromptEl || fsPromptEl.hidden) return;
    osFS(true); showFsPrompt(false);
  }
  document.addEventListener("pointerdown", anyGestureFS, true);
  document.addEventListener("keydown", anyGestureFS, true);
  function updateFsBtn() { const b = document.getElementById("fsbtn"); if (b) b.classList.toggle("on", slideviewOn); }
  function osFS(on) {                              // iOS Safari는 미지원 → 무시(슬라이드뷰만 적용)
    try {
      if (on) { const el = document.documentElement; if (el.requestFullscreen) el.requestFullscreen().catch(function () {}); else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen(); }
      else { if (document.exitFullscreen) document.exitFullscreen().catch(function () {}); else if (document.webkitExitFullscreen) document.webkitExitFullscreen(); }
    } catch (e) {}
  }
  function toggleFS() { slideviewOn = !slideviewOn; emit({ t: "slideview", on: slideviewOn }); applySlideview(); osFS(slideviewOn); }
  ["fullscreenchange", "webkitfullscreenchange"].forEach((ev) => document.addEventListener(ev, () => {
    if (fsActive()) showFsPrompt(false);            // 전체화면 진입 시 프롬프트 제거
    setTimeout(reportSize, 60);
  }));

  // ---------- 단방향제어 (켜면 발표는 입력 차단, 미러는 유지) ----------
  function applyOneway() { if (isPresent && blockEl) blockEl.hidden = !onewayOn; document.body.classList.toggle("oneway", onewayOn); }
  function updateOnewayBtn() { const b = document.getElementById("onewaybtn"); if (b) b.classList.toggle("on", onewayOn); }
  function toggleOneway() { onewayOn = !onewayOn; emit({ t: "oneway", on: onewayOn }); applyOneway(); updateOnewayBtn(); }

  // ---------- 레이저 모드(제어) ----------
  function updateLaserBtn() { const b = document.getElementById("laserbtn"); if (b) b.classList.toggle("on", laserModeOn); }
  function setLaserMode(on) {
    laserModeOn = on; ensure();
    if (laserLayer) laserLayer.hidden = !laserModeOn;
    if (!laserModeOn && ldown) { ldown = false; emit({ t: "laser", on: false }); laser(0, 0, false); }
    updateLaserBtn();
  }
  function toggleLaserMode() { setLaserMode(!laserModeOn); }
  // 슬라이드 타입별 자동 전환: iframe(시연)=끔, 이미지/텍스트=켬
  function autoLaser() { if (isCtl) setLaserMode(curType() !== "iframe"); }

  // ---------- 렌더 ----------
  function curType() { return (slides[cur] || {}).type || "image"; }
  let renderTok = 0;
  function buildSlide(s) {
    const wrap = document.createElement("div"); wrap.className = "slide slide-" + (s.type || "image");
    if (s.bg) wrap.style.background = s.bg;
    if (s.type === "iframe") {
      const f = document.createElement("iframe"); f.className = "embed"; f.src = s.url;
      f.setAttribute("allow", "autoplay; fullscreen; clipboard-read; clipboard-write"); wrap.appendChild(f);
    } else if (s.type === "html") {
      const b = document.createElement("div"); b.className = "htmlbox"; b.innerHTML = s.html || ""; wrap.appendChild(b);
    } else { const img = document.createElement("img"); img.className = "img fit-" + (s.fit || "contain"); img.decoding = "async"; img.src = s.src; wrap.appendChild(img); }
    return wrap;
  }
  function render(i) {
    ensure(); const s = slides[i]; const wrap = buildSlide(s);
    if (s.type === "image") {                     // 껌벅임 방지: 새 이미지 로드 완료 후에만 이전 슬라이드를 덮어쓴다
      const img = wrap.querySelector("img"), tok = ++renderTok;
      if (img.complete && img.naturalWidth > 0) { deviceEl.replaceChildren(wrap); relayout(); }
      else { img.onload = img.onerror = function () { if (tok === renderTok) { deviceEl.replaceChildren(wrap); relayout(); } }; }
    } else { deviceEl.replaceChildren(wrap); }
  }
  function go(i, remote) {
    if (i < 0 || i >= slides.length) return;
    const changed = i !== cur; cur = i;
    relayout(); render(i);
    preload((slides[i] || {}).src); preload((slides[i + 1] || {}).src); preload((slides[i + 2] || {}).src); preload((slides[i - 1] || {}).src);
    if (idxLabel) idxLabel.textContent = (i + 1) + " / " + slides.length;
    syncPageSelect(); autoLaser();
    if (changed && !remote) { emit({ t: "slide", i }); if (!isPresent) laserEnd(); }
  }

  // ---------- 스크롤 미러 ----------
  let rafS = false;
  function onScroll() {
    if (applying || !isCtl) return;               // 제어만 스크롤 송신(참가자는 read-only)
    if (rafS) return; rafS = true;
    requestAnimationFrame(() => { rafS = false; const sc = deviceEl; const mx = sc.scrollWidth - sc.clientWidth || 1, my = sc.scrollHeight - sc.clientHeight || 1; emit({ t: "scroll", target: "container", x: sc.scrollLeft / mx, y: sc.scrollTop / my }); });
  }
  function applyScroll(m) {
    if (m.target === "iframe") { const f = deviceEl && deviceEl.querySelector("iframe.embed"); if (f && f.contentWindow) f.contentWindow.postMessage({ __ps: 1, t: "applyScroll", fx: m.x, fy: m.y, sel: m.sel || null }, "*"); }
    else { applying = true; const sc = deviceEl; const mx = sc.scrollWidth - sc.clientWidth || 1, my = sc.scrollHeight - sc.clientHeight || 1; sc.scrollTo({ left: (m.x || 0) * mx, top: (m.y || 0) * my, behavior: "auto" }); requestAnimationFrame(() => { applying = false; }); }
  }
  function applyTapIframe(fx, fy) { const f = deviceEl && deviceEl.querySelector("iframe.embed"); if (f && f.contentWindow) f.contentWindow.postMessage({ __ps: 1, t: "applyTap", fx, fy }, "*"); }

  // iframe(embed-agent) → 제어기면 중계
  window.addEventListener("message", (e) => {
    const d = e.data; if (!d || d.__ps !== 1 || !isCtl) return;
    if (d.t === "agentScroll") emit({ t: "scroll", target: "iframe", x: d.fx, y: d.fy, sel: d.sel || null });
    else if (d.t === "agentTap") emit({ t: "tap", kind: "iframe", x: d.fx, y: d.fy });
    else if (d.t === "agentTouch") emit({ t: "touch", x: d.fx, y: d.fy, down: d.down });
  });

  // ---------- 제어: 이미지/텍스트 포인터(터치점·롱프레스 레이저) ----------
  let lp = null;
  function pf(ev) { const r = deviceEl.getBoundingClientRect(); return { x: (ev.clientX - r.left) / (r.width || 1), y: (ev.clientY - r.top) / (r.height || 1) }; }
  function laserEnd() { if (lp) emit({ t: "touch", down: false }); lp = null; }
  function bindPointer() {
    if (!isCtl) return;
    stage.addEventListener("pointerdown", (ev) => {
      if (curType() === "iframe") return;
      const f = pf(ev); lp = { x0: ev.clientX, y0: ev.clientY, moved: false };
      emit({ t: "touch", x: f.x, y: f.y, down: true });
    }, { passive: true });
    stage.addEventListener("pointermove", (ev) => {
      if (!lp) return; if (Math.abs(ev.clientX - lp.x0) + Math.abs(ev.clientY - lp.y0) > 12) lp.moved = true;
      const f = pf(ev); emit({ t: "touch", x: f.x, y: f.y, down: true });
    }, { passive: true });
    const up = (ev) => { if (!lp) return; if (!lp.moved) { const f = pf(ev); emit({ t: "tap", kind: "page", x: f.x, y: f.y }); } laserEnd(); };
    ["pointerup", "pointercancel", "pointerleave"].forEach(t => stage.addEventListener(t, up));
  }

  // ---------- 입력 ----------
  // ---------- 음성 제어(제어 전용): 전사 → 키워드/슬라이드명 매칭 → 자율 액션 ----------
  let rec = null, voiceOn = false, vT = null;
  function vPill(text, cmd) {
    const p = document.getElementById("vpill"); if (!p) return;
    clearTimeout(vT);
    if (!text) { p.hidden = true; return; }
    p.hidden = false; p.textContent = "";
    if (cmd) { const b = document.createElement("b"); b.textContent = "⚡" + cmd + " "; p.appendChild(b); }
    p.appendChild(document.createTextNode(text));
    vT = setTimeout(() => { p.hidden = true; }, 4000);
  }
  function vScroll(f) {
    if (curType() === "iframe") { const fr = deviceEl.querySelector("iframe.embed"); if (fr && fr.contentWindow) fr.contentWindow.postMessage({ __ps: 1, t: "applyScrollBy", dy: f }, "*"); }
    else { deviceEl.scrollTop += f * deviceEl.clientHeight; }   // onScroll이 자동 미러
  }
  function vTap() {
    const f = { x: 0.5, y: 0.5 };
    if (curType() === "iframe") { const fr = deviceEl.querySelector("iframe.embed"); if (fr && fr.contentWindow) fr.contentWindow.postMessage({ __ps: 1, t: "applyTap", fx: f.x, fy: f.y }, "*"); emit({ t: "tap", kind: "iframe", x: f.x, y: f.y }); }
    else emit({ t: "tap", kind: "page", x: f.x, y: f.y });
  }
  function voiceCmd(txt) {
    const t = txt.replace(/\s+/g, "");
    const num = t.match(/(\d+)(페이지|번|장)/); if (num) { go(+num[1] - 1); return num[1] + "페이지"; }
    // 발표 내용(슬라이드 이름) 매칭 — 이름 있는 슬라이드로 점프 (예: "온톨로지 보여줘")
    for (let i = 0; i < slides.length; i++) {
      const n = (slides[i].name || "").replace(/\s+/g, "").replace(/^데모|^모바일/, "");
      if (n && n.length >= 2 && t.includes(n)) { go(i); return slides[i].name; }
    }
    if (/다음|넘어가|넘겨/.test(t)) { go(cur + 1); return "다음"; }
    if (/이전|뒤로/.test(t)) { go(cur - 1); return "이전"; }
    if (/아래|밑으로|내려/.test(t)) { vScroll(0.4); return "아래로"; }
    if (/위로|올려/.test(t)) { vScroll(-0.4); return "위로"; }
    if (/클릭|눌러|터치/.test(t)) { vTap(); return "클릭"; }
    if (/레이저/.test(t)) { toggleLaserMode(); return "레이저 " + (laserModeOn ? "켬" : "끔"); }
    if (/그리드|격자/.test(t)) { toggleGrid(); return "그리드"; }
    if (/전체화면|풀스크린/.test(t)) { toggleFS(); return "전체화면"; }
    if (/처음|첫페이지|첫장/.test(t)) { go(0); return "처음"; }
    if (/마지막|끝으로/.test(t)) { go(slides.length - 1); return "마지막"; }
    return null;
  }
  function updateMicBtn() { const b = document.getElementById("micbtn"); if (b) b.classList.toggle("on", voiceOn); }
  function toggleVoice() {
    if (voiceOn) { voiceOn = false; try { rec && rec.stop(); } catch (e) {} updateMicBtn(); vPill(""); return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { vPill("이 브라우저는 음성인식 미지원"); return; }
    rec = new SR(); rec.lang = "ko-KR"; rec.continuous = true; rec.interimResults = true;
    rec.onresult = (e) => {
      let fin = "", inter = "";
      for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) fin += r[0].transcript; else inter += r[0].transcript; }
      if (inter) vPill(inter);
      if (fin) { const cmd = voiceCmd(fin); vPill(fin, cmd); }
    };
    rec.onend = () => { if (voiceOn) { try { rec.start(); } catch (e) {} } };  // iOS: 침묵 시 자동종료 → 재시작
    rec.onerror = (e) => { if (e.error === "not-allowed" || e.error === "service-not-allowed") { voiceOn = false; updateMicBtn(); vPill("마이크 권한이 거부되었습니다"); } };
    voiceOn = true; try { rec.start(); } catch (e) {}
    updateMicBtn(); vPill("🎤 듣는 중… (다음/이전·N페이지·아래로·클릭·레이저·이름)");
  }

  // ---------- 제스처 제어(제어 전용, 인라인 카메라) ----------
  const GES_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
  const GES_MODEL = "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task";
  let gesOn = false, gesRec = null, gesStream = null, gesWrap = null, gesRAF = 0;
  let gesZoom = +(localStorage.getItem("psGesZoom") || 1);   // 표시 줌: 1=전체 프레임(contain), >1 확대
  let gesCamId = localStorage.getItem("psGesCam") || "";      // 선택 렌즈(deviceId) — 렌즈 전환=광학 화각 변경
  let gesMirror = true;                                        // 전면=거울, 후면=정방향(자동 감지)
  function updateGesBtn(loading) { const b = document.getElementById("gesbtn"); if (b) { b.classList.toggle("on", gesOn); b.textContent = loading ? "⏳" : "🖐"; } }
  function gesStat(t) { if (gesWrap) gesWrap.querySelector(".gstat").textContent = t; }
  async function toggleGesture() {
    if (gesOn) {
      gesOn = false; cancelAnimationFrame(gesRAF);
      try { gesStream && gesStream.getTracks().forEach((tr) => tr.stop()); } catch (e) {}
      if (gesWrap) gesWrap.hidden = true; updateGesBtn(); return;
    }
    updateGesBtn(true);
    try {
      if (!gesRec) {
        const mod = await import(GES_CDN);
        const fs = await mod.FilesetResolver.forVisionTasks(GES_CDN + "/wasm");
        gesRec = await mod.GestureRecognizer.createFromOptions(fs, { baseOptions: { modelAssetPath: GES_MODEL, delegate: "GPU" }, runningMode: "VIDEO", numHands: 1 });
      }
      if (!gesWrap) {
        gesWrap = document.createElement("div"); gesWrap.className = "geswrap";
        gesWrap.innerHTML = '<video muted playsinline autoplay></video><canvas class="gskel"></canvas><div class="gstat">…</div>'
          + '<div class="gzoom">'
          + '<button class="gcam">📷</button>'
          + '<span>🔍</span><input class="gdz" type="range" min="0.5" max="2" step="0.05"><b class="gzv"></b>'
          + '<span class="gnzw" hidden>· Z</span><input class="gnz" type="range" hidden><b class="gnzv" hidden></b>'
          + '</div>';
        document.body.appendChild(gesWrap);
        const zr = gesWrap.querySelector(".gdz"), zv = gesWrap.querySelector(".gzv");
        zr.value = gesZoom; zv.textContent = gesZoom.toFixed(2) + "×";
        zr.oninput = () => { gesZoom = +zr.value; zv.textContent = gesZoom.toFixed(2) + "×"; try { localStorage.setItem("psGesZoom", gesZoom); } catch (e) {} };
        gesWrap.querySelector(".gcam").onclick = () => cycleCam();
      }
      const v = gesWrap.querySelector("video");
      const camConstraints = () => {
        const p = matchMedia("(orientation:portrait)").matches;
        const base = { width: p ? 360 : 480, height: p ? 480 : 360 };
        return gesCamId ? Object.assign({ deviceId: { exact: gesCamId } }, base) : Object.assign({ facingMode: "user" }, base);
      };
      async function openCam() {
        try { gesStream && gesStream.getTracks().forEach((tr) => tr.stop()); } catch (e) {}
        gesStream = await navigator.mediaDevices.getUserMedia({ video: camConstraints(), audio: false });
        v.srcObject = gesStream; await v.play();
        const st0 = gesStream.getVideoTracks()[0].getSettings();
        gesMirror = st0.facingMode ? st0.facingMode === "user" : !/back|후면|environment/i.test(gesStream.getVideoTracks()[0].label || "");
        setupNativeZoom(); labelCam();
      }
      // ---- 렌즈 전환(전면/후면/초광각/망원 = 광학 화각) ----
      async function cycleCam() {
        try {
          const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
          if (cams.length < 2) { gesStat("렌즈 1개뿐"); return; }
          const i = Math.max(0, cams.findIndex((d) => d.deviceId === gesCamId));
          gesCamId = cams[(i + 1) % cams.length].deviceId;
          try { localStorage.setItem("psGesCam", gesCamId); } catch (e) {}
          await openCam();
        } catch (e) { gesStat("렌즈 전환 실패"); }
      }
      async function labelCam() {
        try {
          const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
          const cur = gesStream.getVideoTracks()[0];
          const name = (cur.label || "").replace(/camera/i, "").trim() || ("렌즈 " + (cams.findIndex((d) => d.deviceId === (cur.getSettings().deviceId)) + 1));
          gesStat("📷 " + name.slice(0, 22));
        } catch (e) {}
      }
      // ---- 네이티브(하드웨어) 줌: 트랙이 zoom 능력 지원 시 슬라이더 노출 ----
      function setupNativeZoom() {
        const tr = gesStream.getVideoTracks()[0];
        const caps = tr.getCapabilities ? tr.getCapabilities() : null;
        const nz = gesWrap.querySelector(".gnz"), nzv = gesWrap.querySelector(".gnzv"), nzw = gesWrap.querySelector(".gnzw");
        if (caps && caps.zoom && typeof caps.zoom.min === "number") {
          nz.min = caps.zoom.min; nz.max = caps.zoom.max; nz.step = caps.zoom.step || 0.1;
          nz.value = (tr.getSettings().zoom || caps.zoom.min);
          nz.hidden = nzv.hidden = nzw.hidden = false;
          nzv.textContent = (+nz.value).toFixed(1) + "×";
          nz.oninput = () => { nzv.textContent = (+nz.value).toFixed(1) + "×"; tr.applyConstraints({ advanced: [{ zoom: +nz.value }] }).catch(() => {}); };
        } else { nz.hidden = nzv.hidden = nzw.hidden = true; }   // 미지원 기기(대부분 iOS) → 렌즈 전환으로 광학 화각 변경
      }
      addEventListener("orientationchange", () => setTimeout(() => { if (gesOn) openCam().catch(() => {}); }, 400));  // 회전 → 카메라 재시작
      await openCam();
      gesWrap.hidden = false; gesOn = true; updateGesBtn(); gesStat("🖐 손 대기");
      // --- 상태 머신 ---
      let cool = 0, palmTrail = [], pinchHeld = false, fistY = null, lasering = false, lastVT = -1;
      const mx = (x) => (gesMirror ? 1 - x : x), gnow = () => performance.now();
      const gdist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      // --- 비디오+스켈레톤을 캔버스에 "같은 수식"으로 직접 렌더 → 방향/줌 무관 정합 보장 ---
      const skel = gesWrap.querySelector(".gskel"), skctx = skel.getContext("2d");
      const CONN = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
      // 오버레이를 "슬라이드(디바이스 프레임)"에 정확히 일치시킴 → 카메라·슬라이드 중앙 정렬, 줌도 프레임 중앙 고정
      let M = { s: 1, dx: 0, dy: 0, cw: 1, ch: 1, vw: 1, vh: 1 };   // 마지막 표시 매핑(손끝→표시좌표 변환용)
      function syncGesWrap() {
        const r = stage.getBoundingClientRect();
        const L = Math.round(r.left + fL), T = Math.round(r.top + fT);
        if (gesWrap.__L !== L || gesWrap.__T !== T || gesWrap.__W !== fW || gesWrap.__H !== fH) {
          gesWrap.__L = L; gesWrap.__T = T; gesWrap.__W = fW; gesWrap.__H = fH;
          gesWrap.style.left = L + "px"; gesWrap.style.top = T + "px";
          gesWrap.style.width = fW + "px"; gesWrap.style.height = fH + "px";
        }
      }
      // 손끝(카메라 정규좌표) → "화면에 보이는 위치"의 프레임 분수좌표 (레이저/클릭이 손끝 표시 지점에 정확히 붙음)
      function dispFrac(p) {
        const x = (M.dx + (gesMirror ? (1 - p.x) : p.x) * M.vw * M.s) / (M.cw || 1);
        const y = (M.dy + p.y * M.vh * M.s) / (M.ch || 1);
        return { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
      }
      // 중간 캔버스: drawImage는 회전 메타데이터를 적용하므로, 추론도 이 캔버스에서 돌려
      // iOS의 "WebGL 프레임 회전 미적용" 문제를 제거(표시·추론이 같은 픽셀)
      const srcC = document.createElement("canvas"), srcX = srcC.getContext("2d");
      function grabFrame() {
        const vw = v.videoWidth || 1, vh = v.videoHeight || 1;
        if (srcC.width !== vw || srcC.height !== vh) { srcC.width = vw; srcC.height = vh; }
        srcX.drawImage(v, 0, 0, vw, vh);
        return srcC;
      }
      function drawSkel(lm) {
        syncGesWrap();                                        // 프레임(슬라이드 영역)에 위치·크기 고정
        const cw = gesWrap.clientWidth, ch = gesWrap.clientHeight;
        if (skel.width !== cw || skel.height !== ch) { skel.width = cw; skel.height = ch; }
        skctx.clearRect(0, 0, cw, ch);
        const vw = srcC.width || 1, vh = srcC.height || 1;
        const s = Math.min(cw / vw, ch / vh) * gesZoom;       // contain 기준 × 줌 — 중앙(dx,dy) 앵커라 확대·축소 시 중앙 고정
        const dx = (cw - vw * s) / 2, dy = (ch - vh * s) / 2;
        M = { s, dx, dy, cw, ch, vw, vh };                    // 손끝→표시좌표 매핑 저장
        // ① 프레임(중간 캔버스)을 반투명으로 표시 (전면=거울, 후면=정방향)
        skctx.save(); skctx.globalAlpha = 0.32;
        if (gesMirror) { skctx.translate(cw, 0); skctx.scale(-1, 1); }
        try { skctx.drawImage(srcC, dx, dy, vw * s, vh * s); } catch (e) {}
        skctx.restore();
        if (!lm) return;
        // ② 같은 매핑으로 스켈레톤
        const P = lm.map((p) => [dx + (gesMirror ? (1 - p.x) : p.x) * vw * s, dy + p.y * vh * s]);
        skctx.strokeStyle = "rgba(124,242,176,.95)"; skctx.lineWidth = 3; skctx.beginPath();
        CONN.forEach(([a, b]) => { skctx.moveTo(P[a][0], P[a][1]); skctx.lineTo(P[b][0], P[b][1]); });
        skctx.stroke();
        skctx.fillStyle = "rgba(255,255,255,.95)";
        P.forEach((p, i) => { if (i !== 8) { skctx.beginPath(); skctx.arc(p[0], p[1], 3.4, 0, 7); skctx.fill(); } });
        skctx.beginPath(); skctx.arc(P[8][0], P[8][1], 7, 0, 7); skctx.fillStyle = "#3182F6"; skctx.fill();  // 검지끝 강조
      }
      const loop = () => {
        if (!gesOn) return;
        if (v.videoWidth && v.currentTime !== lastVT) {
          lastVT = v.currentTime;
          const r = gesRec.recognizeForVideo(grabFrame(), gnow());   // 회전 적용된 캔버스에서 추론(표시와 동일 픽셀)
          const g = (r.gestures && r.gestures[0] && r.gestures[0][0] || {}).categoryName || null;
          const lm = (r.landmarks && r.landmarks[0]) || null;
          drawSkel(lm);
          const t = gnow();
          if (g === "Pointing_Up" && lm) { const f = dispFrac(lm[8]); emit({ t: "laser", x: f.x, y: f.y, on: true }); laser(f.x, f.y, true); lasering = true; gesStat("☝️ 레이저"); }
          else {
            if (lasering) { emit({ t: "laser", on: false }); laser(0, 0, false); lasering = false; }
            if (lm && !pinchHeld && gdist(lm[4], lm[8]) < 0.055 && t > cool) { pinchHeld = true; cool = t + 900; const c = dispFrac({ x: (lm[4].x + lm[8].x) / 2, y: (lm[4].y + lm[8].y) / 2 }); if (curType() === "iframe") { const fr = deviceEl.querySelector("iframe.embed"); if (fr && fr.contentWindow) fr.contentWindow.postMessage({ __ps: 1, t: "applyTap", fx: c.x, fy: c.y }, "*"); emit({ t: "tap", kind: "iframe", x: c.x, y: c.y }); } else emit({ t: "tap", kind: "page", x: c.x, y: c.y }); gesStat("🤏 클릭"); }
            else if (lm && pinchHeld && gdist(lm[4], lm[8]) > 0.09) pinchHeld = false;
            if (g === "Closed_Fist" && lm) { const y = lm[0].y; if (fistY === null) fistY = y; const dy = y - fistY; if (Math.abs(dy) > 0.025) { vScroll(dy * 2.2); fistY = y; } gesStat("✊ 스크롤"); palmTrail = []; }
            else { fistY = null;
              if (g === "Open_Palm" && lm) { const x = mx(lm[0].x); palmTrail.push({ x, t }); palmTrail = palmTrail.filter((p) => t - p.t < 380); const dx = x - palmTrail[0].x; if (Math.abs(dx) > 0.24 && t > cool) { cool = t + 1000; palmTrail = []; go(cur + (dx > 0 ? 1 : -1)); gesStat(dx > 0 ? "👋 다음 ▶" : "👋 ◀ 이전"); } else gesStat("👋 스와이프"); }
              else { palmTrail = [];
                if (g === "Victory" && t > cool) { cool = t + 1200; toggleGrid(); gesStat("✌️ 그리드"); }
                else gesStat(g && g !== "None" ? g : "🖐 손 대기");
              }
            }
          }
        }
        gesRAF = requestAnimationFrame(loop);
      };
      loop();
    } catch (e) { gesOn = false; updateGesBtn(); vPill("제스처 시작 실패: " + (e && e.message || e)); }
  }

  // ---------- 페이지 선택 콤보박스 ----------
  function buildPageSelect() {
    const sel = document.getElementById("pagesel"); if (!sel) return;
    const imgs = [], demos = [];
    slides.forEach((s, i) => {
      const label = s.name ? (i + 1) + ". " + s.name : String(i + 1);
      (s.name ? demos : imgs).push('<option value="' + i + '">' + label + '</option>');
    });
    sel.innerHTML = (imgs.length ? '<optgroup label="발표 슬라이드">' + imgs.join("") + '</optgroup>' : "")
      + (demos.length ? '<optgroup label="데모">' + demos.join("") + '</optgroup>' : "");
    sel.onchange = () => { const i = +sel.value; if (i >= 0 && i < slides.length) go(i); };
    syncPageSelect();
  }
  function syncPageSelect() { const sel = document.getElementById("pagesel"); if (sel && sel.value !== String(cur)) sel.value = String(cur); }

  window.PS = { prev: () => go(cur - 1), next: () => go(cur + 1), grid: () => toggleGrid(), fs: () => toggleFS(), oneway: () => toggleOneway(), laser: () => toggleLaserMode(), voice: () => toggleVoice(), gesture: () => toggleGesture(), chat: (name, text) => emit({ t: "chat", name, text }), _vc: (t) => voiceCmd(t) };
  document.addEventListener("keydown", (e) => {
    if (!isPresent && !isCtl) return;             // 참가자는 키보드 조작 없음(read-only)
    if (isPresent && onewayOn && (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "PageUp" || e.key === "PageDown" || e.key === " ")) return;  // 단방향: 발표에서 페이지넘김 차단
    if (e.key === "ArrowLeft" || e.key === "PageUp") go(cur - 1);
    else if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); go(cur + 1); }
    else if (e.key === "g" || e.key === "G") toggleGrid();
    else if (e.key === "f" || e.key === "F") toggleFS();
  });
  addEventListener("resize", reportSize);
  addEventListener("orientationchange", () => setTimeout(reportSize, 300));

  // ---------- 시작 ----------
  stage.addEventListener("scroll", onScroll, { passive: true });
  bindPointer();
  fetch(deckURL()).then(r => {
    if (r.status === 410) throw new Error("EXPIRED");
    return r.json();
  }).then(data => {
    slides = data.slides || [];
    document.title = (data.title || "AirCast") + (isPresent ? "" : isCtl ? " · 제어" : " · 참가");
    buildPageSelect();
    reportSize(); go(0, true);
    if (pending) { handle(pending); pending = null; }
  }).catch((e) => {
    ensure();
    deviceEl.innerHTML = (e && e.message === "EXPIRED")
      ? '<div class="err">⏳ 이 룸은 만료되었습니다 (24시간 경과).<br>발표자에게 새 룸을 요청하세요.</div>'
      : '<div class="err">slides.json 로드 실패</div>';
  });
  connect();
})();
