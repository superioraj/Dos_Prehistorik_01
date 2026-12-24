/* 고인돌 (Prehistorik) 웹 플레이어
 * - js-dos v7 (emulators 0.73 / emulators-ui) 기반
 * - 브라우저(IndexedDB)에 진행 저장, 백업 내보내기/가져오기
 * - 터치 → 마우스 변환, 화면 버튼(방향키/Enter/Esc 등)
 */
(function () {
  "use strict";

  const BUNDLE_URL = "game/game.jsdos";
  const AUTOSAVE_MS = 15 * 1000; // 실시간 자동 저장 간격
  const LONGPRESS_MS = 550;
  const DRAG_PX = 12;

  emulators.pathPrefix = "vendor/emulators/";

  const $ = (id) => document.getElementById(id);
  const app = $("app");
  const dosEl = $("dos");
  const toastEl = $("toast");

  let ci = null;
  let layers = null;
  let muted = false;
  let saving = null;
  let rightClickMode = false;
  let lastSaveHash = 0;

  // ---------- 공통 UI ----------
  let toastTimer = 0;
  function toast(msg, ms = 1800) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), ms);
  }

  function fmtTime(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function quickHash(u8) {
    // 바뀐 게 없으면 IndexedDB 쓰기를 건너뛰기 위한 간단한 해시
    let h = 2166136261 ^ u8.length;
    const step = Math.max(1, Math.floor(u8.length / 65536));
    for (let i = 0; i < u8.length; i += step) h = Math.imul(h ^ u8[i], 16777619);
    return h >>> 0;
  }

  // ---------- 번들 다운로드 (진행률 표시) ----------
  async function fetchBundle(onProgress) {
    let res;
    try {
      res = await fetch(BUNDLE_URL, { cache: "no-cache" });
    } catch (e) {
      throw new Error(location.protocol === "file:"
        ? "파일을 직접 열면 실행되지 않습니다. 웹 서버(GitHub Pages)로 여세요"
        : "게임 파일(" + BUNDLE_URL + ")을 받지 못했습니다. 인터넷 연결과 파일 업로드를 확인하세요");
    }
    if (!res.ok) throw new Error("게임 파일을 불러오지 못했습니다 (" + res.status + ")");
    const total = Number(res.headers.get("content-length")) || 0;
    if (!res.body || !total) return new Uint8Array(await res.arrayBuffer());
    const reader = res.body.getReader();
    const chunks = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      onProgress(got / total);
    }
    const out = new Uint8Array(got);
    let o = 0;
    for (const c of chunks) { out.set(c, o); o += c.length; }
    return out;
  }

  // ---------- 저장 ----------
  async function saveNow(silent) {
    if (!ci) return;
    if (saving) return saving;
    saving = (async () => {
      try {
        const changes = await ci.persist();
        const h = quickHash(changes);
        if (h === lastSaveHash) { if (!silent) toast("저장됨 (변경 없음)"); return; }
        await HeroStorage.save(changes);
        lastSaveHash = h;
        if (!silent) toast("💾 브라우저에 저장했습니다");
      } catch (e) {
        console.error(e);
        toast("저장 실패: " + (e && e.message ? e.message : e), 3000);
      } finally {
        saving = null;
      }
    })();
    return saving;
  }

  async function exportSave() {
    if (ci) await saveNow(true);
    const rec = await HeroStorage.load();
    if (!rec) { toast("내보낼 저장 데이터가 없습니다"); return; }
    const blob = new Blob([rec.data], { type: "application/zip" });
    const a = document.createElement("a");
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    a.download = `goindol1-save-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.zip`;
    a.href = URL.createObjectURL(blob);
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  async function importSave(file) {
    const buf = new Uint8Array(await file.arrayBuffer());
    // zip 시그니처(PK\x03\x04) 확인
    if (!(buf[0] === 0x50 && buf[1] === 0x4b)) { toast("올바른 백업 파일이 아닙니다", 3000); return; }
    if (!confirm("현재 브라우저 저장을 이 백업으로 바꾸고 게임을 다시 시작할까요?")) return;
    await HeroStorage.save(buf);
    location.reload();
  }

  // ---------- 키 입력 ----------
  function bindKeyButtons() {
    document.querySelectorAll(".key[data-key]").forEach((btn) => {
      const code = Number(btn.dataset.key);
      let down = false;
      const press = (e) => {
        e.preventDefault();
        if (!ci || down) return;
        down = true;
        btn.classList.add("active");
        ci.sendKeyEvent(code, true);
        if (navigator.vibrate) navigator.vibrate(8);
      };
      const release = (e) => {
        e.preventDefault();
        if (!down) return;
        down = false;
        btn.classList.remove("active");
        if (ci) ci.sendKeyEvent(code, false);
      };
      btn.addEventListener("pointerdown", (e) => { try { btn.setPointerCapture(e.pointerId); } catch (_) {} press(e); });
      btn.addEventListener("pointerup", release);
      btn.addEventListener("pointercancel", release);
      btn.addEventListener("lostpointercapture", release);
      btn.addEventListener("contextmenu", (e) => e.preventDefault());
    });

    const rbtn = $("btn-rclick");
    if (rbtn) rbtn.addEventListener("click", (e) => {
      e.preventDefault();
      rightClickMode = !rightClickMode;
      rbtn.classList.toggle("on", rightClickMode);
      toast(rightClickMode ? "탭 = 오른쪽 클릭 (취소)" : "탭 = 왼쪽 클릭");
    });
  }

  // ---------- 모바일 글자 입력 (숨은 input → DOS 키) ----------
  function charToKey(ch) {
    const c = ch.toLowerCase();
    if (c >= "a" && c <= "z") return { code: c.toUpperCase().charCodeAt(0), shift: ch !== c };
    if (c >= "0" && c <= "9") return { code: c.charCodeAt(0), shift: false };
    const map = { " ": 32, "-": 45, "=": 61, ".": 46, ",": 44, "/": 47, ";": 59, "'": 39, "[": 91, "]": 93, "\\": 92, "`": 96 };
    return map[ch] !== undefined ? { code: map[ch], shift: false } : null;
  }
  function typeChar(ch) {
    const k = charToKey(ch);
    if (!k || !ci) return;
    if (k.shift) { ci.sendKeyEvent(340, true); ci.simulateKeyPress(k.code); setTimeout(() => ci.sendKeyEvent(340, false), 60); }
    else ci.simulateKeyPress(k.code);
  }
  function bindTextInput() {
    const inp = $("kbd-input");
    const btn = $("btn-kbd");
    const SENT = "··"; // 백스페이스 감지용 여분 글자
    const reset = () => { inp.value = SENT; try { inp.setSelectionRange(SENT.length, SENT.length); } catch (_) {} };
    btn.addEventListener("click", () => {
      if (document.activeElement === inp) { inp.blur(); return; }
      reset();
      inp.focus();
    });
    inp.addEventListener("focus", () => btn.classList.add("on"));
    inp.addEventListener("blur", () => btn.classList.remove("on"));
    // 물리 키보드/Enter/Backspace 처리 (emulators-ui 키보드 핸들러와 중복 방지)
    inp.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (!ci) return;
      if (e.key === "Enter") { e.preventDefault(); ci.simulateKeyPress(257); return; }
      if (e.key === "Escape") { e.preventDefault(); ci.simulateKeyPress(256); inp.blur(); return; }
      if (e.key === "Backspace" && e.keyCode !== 229) { e.preventDefault(); ci.simulateKeyPress(259); return; }
      if (e.key && e.key.length === 1 && e.keyCode !== 229 && !e.isComposing) { e.preventDefault(); typeChar(e.key); }
    });
    inp.addEventListener("keyup", (e) => e.stopPropagation());
    inp.addEventListener("keypress", (e) => e.stopPropagation());
    // 가상 키보드(안드로이드 등 keyCode 229)
    inp.addEventListener("input", (e) => {
      const v = inp.value;
      if (e.inputType && e.inputType.startsWith("delete")) {
        const n = Math.max(1, SENT.length - v.length);
        for (let i = 0; i < n; i++) ci && ci.simulateKeyPress(259);
      } else if (e.inputType === "insertLineBreak") {
        ci && ci.simulateKeyPress(257);
      } else {
        const added = v.startsWith(SENT) ? v.slice(SENT.length) : (e.data || "");
        for (const ch of added) typeChar(ch);
      }
      reset();
    });
    inp.addEventListener("beforeinput", (e) => {
      if (e.inputType === "insertLineBreak") { e.preventDefault(); ci && ci.simulateKeyPress(257); }
    });
  }

  // ---------- 터치/마우스 → DOS 마우스 ----------
  function mapXY(clientX, clientY) {
    const r = dosEl.getBoundingClientRect();
    const fw = ci.width() || 640, fh = ci.height() || 400;
    const aspect = fw / fh;
    let w = r.width, h = r.width / aspect;
    if (h > r.height) { h = r.height; w = h * aspect; }
    const ox = r.left + (r.width - w) / 2, oy = r.top + (r.height - h) / 2;
    const clamp = (v) => Math.max(0, Math.min(1, v));
    return { x: clamp((clientX - ox) / w), y: clamp((clientY - oy) / h) };
  }

  function bindPointer() {
    const el = layers.mouseOverlay;
    el.style.touchAction = "none";
    // 기본 emulators-ui 마우스 대신 직접 처리
    let touch = null; // {id, sx, sy, moved, timer, long}

    // 이 게임은 절대 좌표를 무시하고 상대 이동(2 미키 = 1픽셀)만 받음.
    // → 왼쪽 위 끝으로 보낸 뒤(home) 목표까지 상대 이동. 이후엔 차이만큼 이동.
    const MICKEY = 2;
    let cur = null; // 추정 커서 위치 (게임 픽셀)
    const toPx = (e) => { const p = mapXY(e.clientX, e.clientY); return { x: Math.round(p.x * (ci.width() - 1)), y: Math.round(p.y * (ci.height() - 1)) }; };
    const moveTo = (t, home) => {
      if (home || !cur) { ci.sendMouseRelativeMotion(-4000, -4000); cur = { x: 0, y: 0 }; }
      const dx = t.x - cur.x, dy = t.y - cur.y;
      if (dx || dy) ci.sendMouseRelativeMotion(dx * MICKEY, dy * MICKEY);
      cur = t;
    };
    const move = (e, home) => moveTo(toPx(e), home);
    const click = (button) => {
      ci.sendMouseButton(button, true);
      setTimeout(() => ci && ci.sendMouseButton(button, false), 70);
    };

    el.addEventListener("pointerdown", (e) => {
      if (!ci) return;
      e.preventDefault();
      if (e.pointerType === "mouse") {
        move(e, true);
        ci.sendMouseButton(e.button === 2 ? 1 : 0, true);
        return;
      }
      if (touch) return; // 멀티터치 무시
      el.setPointerCapture && el.setPointerCapture(e.pointerId);
      move(e, true);
      touch = { id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, long: false };
      touch.timer = setTimeout(() => {
        if (touch && !touch.moved) {
          touch.long = true;
          if (navigator.vibrate) navigator.vibrate(25);
          click(1); // 길게 누르기 = 오른쪽 클릭
        }
      }, LONGPRESS_MS);
    });

    el.addEventListener("pointermove", (e) => {
      if (!ci) return;
      if (e.pointerType === "mouse") { move(e); return; }
      if (!touch || e.pointerId !== touch.id) return;
      if (Math.hypot(e.clientX - touch.sx, e.clientY - touch.sy) > DRAG_PX) {
        touch.moved = true;
        clearTimeout(touch.timer);
      }
      move(e);
    });

    const end = (e) => {
      if (!ci) return;
      if (e.pointerType === "mouse") {
        move(e);
        ci.sendMouseButton(e.button === 2 ? 1 : 0, false);
        return;
      }
      if (!touch || e.pointerId !== touch.id) return;
      clearTimeout(touch.timer);
      const t = touch;
      touch = null;
      if (e.type === "pointercancel" || t.long || t.moved) return;
      move(e, true);
      // 커서가 먼저 도착하도록 살짝 지연 후 클릭
      setTimeout(() => click(rightClickMode ? 1 : 0), 60);
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  }


  function restartGame() {
    try { sessionStorage.setItem("game-autostart", "1"); } catch (_) {}
    saveNow(true).finally(() => location.reload());
  }

  // ---------- 상단 버튼/메뉴 ----------
  function bindChrome() {
    $("btn-save").addEventListener("click", () => saveNow(false));

    $("btn-sound").addEventListener("click", () => {
      if (!ci) return;
      muted = !muted;
      muted ? ci.mute() : ci.unmute();
      $("btn-sound").textContent = muted ? "🔇" : "🔊";
    });

    $("btn-full").addEventListener("click", toggleFullscreen);

    const menu = $("menu");
    $("btn-menu").addEventListener("click", () => menu.classList.remove("hidden"));
    $("m-close").addEventListener("click", () => menu.classList.add("hidden"));
    menu.addEventListener("click", (e) => { if (e.target === menu) menu.classList.add("hidden"); });
    $("m-export").addEventListener("click", exportSave);
    $("m-import").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) importSave(f); e.target.value = ""; });
    $("m-keys").addEventListener("click", () => { app.classList.toggle("no-pads"); menu.classList.add("hidden"); setTimeout(fireResize, 50); });
    $("m-reset").addEventListener("click", async () => {
      if (!confirm("브라우저에 저장된 진행 상황을 모두 지울까요? (되돌릴 수 없음)")) return;
      await HeroStorage.clear();
      lastSaveHash = 0;
      toast("저장 데이터를 삭제했습니다");
      menu.classList.add("hidden");
    });
    $("m-reload").addEventListener("click", restartGame);
  }

  function toggleFullscreen() {
    const d = document;
    const fsEl = d.fullscreenElement || d.webkitFullscreenElement;
    if (fsEl) {
      (d.exitFullscreen || d.webkitExitFullscreen).call(d);
      return;
    }
    const req = app.requestFullscreen || app.webkitRequestFullscreen;
    if (req) {
      Promise.resolve(req.call(app)).then(() => {
        if (screen.orientation && screen.orientation.lock) screen.orientation.lock("landscape").catch(() => {});
      }).catch(() => toast("이 브라우저는 전체 화면을 지원하지 않습니다"));
    } else {
      toast("iPhone은 공유 → '홈 화면에 추가'로 전체 화면 실행하세요", 3500);
    }
  }

  function fireResize() { window.dispatchEvent(new Event("resize")); }

  // ---------- 시작 ----------
  async function showSaveInfo() {
    const rec = await HeroStorage.load();
    if (rec) {
      $("save-info").textContent = "저장된 진행: " + fmtTime(rec.savedAt);
      $("save-info").classList.add("has");
      $("btn-start").textContent = "이어서 하기";
      $("btn-fresh").classList.remove("hidden");
    }
  }

  async function start(useSave) {
    $("start").classList.add("hidden");
    layers = emulatorsUi.dom.layers(dosEl, { fullscreenElement: app });
    layers.showLoadingLayer();
    layers.setLoadingMessage("게임 파일 받는 중…");

    try {
      const bundle = await fetchBundle((p) => layers.setLoadingMessage(`게임 파일 받는 중… ${Math.round(p * 100)}%`));
      const rec = useSave ? await HeroStorage.load() : null;
      if (rec) lastSaveHash = quickHash(rec.data);
      layers.setLoadingMessage("DOS 부팅 중…");

      ci = await emulators.dosWorker(rec ? [bundle, rec.data] : bundle);

      try { emulatorsUi.graphics.webGl(layers, ci); }
      catch (e) { console.warn("WebGL 실패, 2D로 전환", e); emulatorsUi.graphics._2d(layers, ci); }
      emulatorsUi.sound.audioNode(ci);
      emulatorsUi.controls.keyboard(layers, ci);
      // 이 게임은 마우스를 쓰지 않음 → 화면 터치는 무시
      layers.hideLoadingLayer();
      app.classList.add("running");
      window.__ci = ci; // 디버그용

      if (rec) toast("저장된 진행을 불러왔습니다");

      setInterval(() => saveNow(true), AUTOSAVE_MS);
      document.addEventListener("visibilitychange", () => {
        if (!ci) return;
        if (document.hidden) { saveNow(true); ci.pause(); }
        else ci.resume();
      });
      window.addEventListener("pagehide", () => saveNow(true));
    } catch (e) {
      console.error(e);
      layers.setLoadingMessage("오류: " + (e && e.message ? e.message : e));
    }
  }

  // 마우스가 있는 큰 화면(PC)에서는 화면 버튼을 기본으로 숨김
  if (matchMedia("(hover: hover) and (pointer: fine) and (min-width: 900px)").matches) app.classList.add("no-pads");
  // index.html 을 더블클릭해서(file://) 열면 브라우저가 게임 파일 읽기를 막는다
  if (location.protocol === "file:") {
    $("save-info").innerHTML = "⚠️ <b>index.html을 직접 열면 실행되지 않습니다.</b><br>" +
      "GitHub Pages 주소(https://아이디.github.io/저장소/)로 열거나,<br>" +
      "이 폴더에서 <code>python -m http.server</code> 실행 후 http://localhost:8000 으로 여세요.";
    $("save-info").classList.add("has");
    $("btn-start").disabled = true;
    $("btn-start").textContent = "웹 서버로 열어 주세요";
  }
  bindKeyButtons();
  bindTextInput();
  bindChrome();
  showSaveInfo();
  $("btn-start").addEventListener("click", () => start(true));
  $("btn-fresh").addEventListener("click", () => {
    if (confirm("저장된 진행을 무시하고 처음부터 시작할까요? (저장 데이터는 다음 저장 때 덮어써집니다)")) start(false);
  });
  // '다시 시작'으로 새로고침된 경우 시작 화면 없이 바로 실행
  try {
    if (sessionStorage.getItem("game-autostart")) { sessionStorage.removeItem("game-autostart"); start(true); }
  } catch (_) {}
  window.addEventListener("orientationchange", () => setTimeout(fireResize, 300));
})();
