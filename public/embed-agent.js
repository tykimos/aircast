/* Present-Sync embed-agent — 발표에 iframe으로 넣는 "내가 만든 사이트"에 삽입.
   내부 스크롤 + 탭/클릭을 발표↔제어 간에 좌표 동기 미러링한다.
   사용:  <script src="https://<발표서버>/embed-agent.js"></script>                */
(function () {
  if (window.parent === window.self) return;   // iframe으로 임베드됐을 때만 동작(일반 사용엔 영향 없음)
  try {                                        // 임베드 시: ①스크롤바 폭 제거 ②동일 웹폰트 강제(발표=macOS·제어=iOS 줄바꿈/크기 일치)
    var s = document.createElement("style");
    s.textContent =
      "@font-face{font-family:'PSFont';font-style:normal;font-weight:45 920;font-display:block;" +
      "src:url('https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/woff2/PretendardVariable.woff2') format('woff2-variations')}" +
      "html,body{scrollbar-width:none!important}html::-webkit-scrollbar,body::-webkit-scrollbar{width:0!important;height:0!important;display:none!important}" +
      "html,body,button,input,textarea,select,h1,h2,h3,h4,h5,h6,p,span,div,a,li,td,th,label,strong,b,em,small,small *{" +
      "font-family:'PSFont',-apple-system,BlinkMacSystemFont,sans-serif!important}" +
      ".button-medium{touch-action:manipulation!important}button,a,[role=button]{touch-action:manipulation}";
    (document.head || document.documentElement).appendChild(s);
  } catch (e) {}
  function metrics() {
    var de = document.documentElement, b = document.body;
    var sx = window.scrollX || de.scrollLeft || b.scrollLeft || 0;
    var sy = window.scrollY || de.scrollTop || b.scrollTop || 0;
    var maxX = Math.max(0, (de.scrollWidth || b.scrollWidth) - window.innerWidth);
    var maxY = Math.max(0, (de.scrollHeight || b.scrollHeight) - window.innerHeight);
    return { fx: maxX > 0 ? sx / maxX : 0, fy: maxY > 0 ? sy / maxY : 0, maxX: maxX, maxY: maxY };
  }
  function post(o) { try { parent.postMessage(o, "*"); } catch (e) {} }

  var applyingScroll = false, applyingTap = false, raf = false;

  // ── 요소 경로(동일 DOM 전제: 양쪽이 같은 앱이므로 child-index 경로로 매칭) ──
  function elPath(el) {
    var p = [];
    while (el && el !== document.body && el !== document.documentElement) {
      var par = el.parentElement; if (!par) break;
      p.unshift(Array.prototype.indexOf.call(par.children, el)); el = par;
    }
    return p;
  }
  function elFromPath(p) {
    var el = document.body;
    for (var i = 0; i < p.length; i++) { el = el && el.children[p[i]]; if (!el) return null; }
    return el;
  }

  // ── 스크롤 보고 (window + 내부 스크롤 컨테이너(팝업/모달 포함), capture로 포착) ──
  var lastSel = null, lastEl = null;
  window.addEventListener("scroll", function (e) {
    if (applyingScroll) return;
    var t = e.target;
    if (t === document || t === document.documentElement || t === document.body || t === window) { lastSel = null; lastEl = null; }
    else if (t instanceof Element) { if (t !== lastEl) { lastEl = t; lastSel = elPath(t); } }
    if (raf) return; raf = true;
    requestAnimationFrame(function () {
      raf = false;
      if (lastEl) {
        var mx = lastEl.scrollWidth - lastEl.clientWidth, my = lastEl.scrollHeight - lastEl.clientHeight;
        post({ __ps: 1, t: "agentScroll", sel: lastSel, fx: mx > 0 ? lastEl.scrollLeft / mx : 0, fy: my > 0 ? lastEl.scrollTop / my : 0 });
      } else { var m = metrics(); post({ __ps: 1, t: "agentScroll", fx: m.fx, fy: m.fy }); }
    });
  }, { capture: true, passive: true });

  // ── 탭/클릭 보고 (분수 좌표) ──
  window.addEventListener("click", function (e) {
    if (applyingTap) return;                 // 원격 재생분은 되쏘지 않음
    var w = window.innerWidth || 1, h = window.innerHeight || 1;
    post({ __ps: 1, t: "agentTap", fx: (e.clientX || 0) / w, fy: (e.clientY || 0) / h });
  }, true);

  // ── 터치점 추적 보고 (발표에 손가락 위치 표시) ──
  var traf = false;
  function reportTouch(e, down) {
    if (applyingTap) return;
    if (traf) return; traf = true;
    requestAnimationFrame(function () {
      traf = false; var w = window.innerWidth || 1, h = window.innerHeight || 1;
      post({ __ps: 1, t: "agentTouch", fx: (e.clientX || 0) / w, fy: (e.clientY || 0) / h, down: down });
    });
  }
  window.addEventListener("pointerdown", function (e) { reportTouch(e, true); }, true);
  window.addEventListener("pointermove", function (e) { if (e.buttons || e.pressure) reportTouch(e, true); }, true);
  window.addEventListener("pointerup", function () { post({ __ps: 1, t: "agentTouch", down: false }); }, true);
  window.addEventListener("pointercancel", function () { post({ __ps: 1, t: "agentTouch", down: false }); }, true);

  // ── 원격 → 적용 ──
  function synthTap(x, y) {
    var el = document.elementFromPoint(x, y); if (!el) return;
    var base = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: 0 };
    ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach(function (type) {
      try {
        var ev = type.indexOf("pointer") === 0
          ? new PointerEvent(type, Object.assign({ pointerId: 1, pointerType: "touch", isPrimary: true }, base))
          : new MouseEvent(type, base);
        el.dispatchEvent(ev);
      } catch (err) { try { el.dispatchEvent(new MouseEvent(type.replace("pointer", "mouse"), base)); } catch (_) {} }
    });
    try { if (el.focus) el.focus(); } catch (e) {}
  }

  window.addEventListener("message", function (e) {
    var d = e.data; if (!d || d.__ps !== 1) return;
    if (d.t === "applyScroll") {
      applyingScroll = true;
      if (d.sel && d.sel.length) {                       // 내부 스크롤 컨테이너(팝업 등)
        var el = elFromPath(d.sel);
        if (el) {
          el.scrollLeft = (d.fx || 0) * Math.max(0, el.scrollWidth - el.clientWidth);
          el.scrollTop = (d.fy || 0) * Math.max(0, el.scrollHeight - el.clientHeight);
        }
      } else {
        var m = metrics();
        window.scrollTo({ left: (d.fx || 0) * m.maxX, top: (d.fy || 0) * m.maxY, behavior: "auto" });
      }
      setTimeout(function () { applyingScroll = false; }, 60);
    } else if (d.t === "applyScrollBy") {          // 음성 등 상대 스크롤 — 보고 억제 없이(미러되도록)
      window.scrollBy({ top: (d.dy || 0) * window.innerHeight, left: (d.dx || 0) * window.innerWidth, behavior: "smooth" });
    } else if (d.t === "applyTap") {
      applyingTap = true;
      synthTap((d.fx || 0) * (window.innerWidth || 1), (d.fy || 0) * (window.innerHeight || 1));
      setTimeout(function () { applyingTap = false; }, 120);
    }
  });

  post({ __ps: 1, t: "ready" });
})();
