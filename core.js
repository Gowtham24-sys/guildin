/* Guildin shared helpers. Every page loads: config.js -> supabase CDN -> core.js */
(function () {
  const cfg = window.PEERHUB || {};
  const configured = /^https?:\/\//.test(cfg.SUPABASE_URL || '') && cfg.SUPABASE_ANON_KEY && !String(cfg.SUPABASE_ANON_KEY).startsWith('YOUR');
  const db = configured && window.supabase ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;

  const PH = { db, configured };

  // ---------- small utils ----------
  PH.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  PH.initials = (name) => (String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('') || '?').toUpperCase();
  PH.todayISO = () => new Date(Date.now() + 5.5 * 3600 * 1000 - new Date().getTimezoneOffset() * -60000 * 0).toISOString().slice(0, 10);
  // today's date in India time (YYYY-MM-DD)
  PH.todayISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  PH.fmtDate = (iso, opts) => new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', opts || { weekday: 'short', day: 'numeric', month: 'short' });

  // ---------- toast ----------
  PH.toast = (msg, type = 'info') => {
    let box = document.getElementById('toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
    const t = document.createElement('div');
    t.className = 'toast ' + type; t.textContent = msg; box.appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 3200);
  };

  // ---------- backend calls ----------
  PH.rpc = async (name, args) => {
    if (!db) throw new Error('Supabase is not configured. Open config.js and paste your URL and anon key.');
    const { data, error } = await db.rpc(name, args || {});
    if (error) throw new Error(error.message || 'Something went wrong');
    return data;
  };

  // ---------- session + context ----------
  PH.clearCtx = () => sessionStorage.removeItem('ph_ctx');
  PH.context = async (force) => {
    if (!force) { try { const c = JSON.parse(sessionStorage.getItem('ph_ctx') || 'null'); if (c) return c; } catch (_) {} }
    let ctx;
    try { ctx = await PH.rpc('my_context'); }
    catch (e) { const last = PH.lastCtx(); if (last && (!navigator.onLine || /fetch|network|failed/i.test(String(e.message)))) return last; throw e; }
    try { sessionStorage.setItem('ph_ctx', JSON.stringify(ctx)); localStorage.setItem('ph_ctx_last', JSON.stringify(ctx)); } catch (_) {}
    return ctx;
  };
  PH.lastCtx = () => { try { return JSON.parse(localStorage.getItem('ph_ctx_last') || 'null'); } catch (_) { return null; } };
  // is there a saved login on this phone? (works offline)
  PH.hasStoredLogin = () => { try { for (let i = 0; i < localStorage.length; i++) if (/^sb-.*-auth-token$/.test(localStorage.key(i))) return true; } catch (_) {} return false; };

  // ---------- loading screen (Guildin logo + animation + "Please wait") ----------
  PH.bootShow = (msg) => {
    let b = document.getElementById('phBoot');
    if (!b) { b = document.createElement('div'); b.id = 'phBoot'; b.className = 'ph-boot';
      b.innerHTML = '<div class="bt"><svg class="bootlogo" viewBox="0 0 1024 1024" width="150" height="150" aria-hidden="true"><image href="logo-nodot.png" x="0" y="0" width="1024" height="1024"/><g><image href="logo-dot.png" x="-87" y="-87" width="174" height="174"/><animateMotion dur="2.6s" repeatCount="indefinite" path="M517 796 C498 789 435 788 401 757 C367 726 336 659 312 612 C288 565 250 521 256 475 C262 429 310 376 345 338 C380 300 428 266 466 249 C504 232 531 231 571 233 C611 235 685 258 708 263" keyPoints="0;1;0" keyTimes="0;0.5;1" calcMode="spline" keySplines="0.45 0 0.55 1;0.45 0 0.55 1"/></g></svg><p id="phBootMsg">Please wait…</p></div>';
      document.body.appendChild(b); }
    b.classList.remove('out'); const m = b.querySelector('#phBootMsg'); if (m) m.textContent = msg || 'Please wait…';
  };
  PH.bootHide = () => { const b = document.getElementById('phBoot'); if (!b) return; b.classList.add('out'); setTimeout(() => b.remove(), 400); };
  // no internet: keep the loading screen (never the login page) and continue by itself when the network is back
  PH.waitForNet = () => { PH.bootShow('Waiting for internet…'); window.addEventListener('online', () => location.reload(), { once: true }); };
  // Call at the top of every inner page. Sends people to register.html if not logged in / no group yet.
  PH.requireAuth = async () => {
    if (!db) { PH.toast('Add your Supabase keys in config.js', 'error'); return null; }
    let session = null;
    try { session = (await db.auth.getSession()).data.session; } catch (_) {}
    if (!session) {
      if (!navigator.onLine && PH.hasStoredLogin()) { PH.waitForNet(); return null; }
      location.replace('register.html'); return null;
    }
    let ctx;
    try { ctx = await PH.context(); }
    catch (e) { if (!navigator.onLine) { PH.waitForNet(); return null; } PH.toast(e.message, 'error'); return null; }
    if (!ctx.group) { location.replace('register.html'); return null; }
    setTimeout(() => PH.checkCodePending && PH.checkCodePending(), 400);
    return { session, ctx, user: session.user, group: ctx.group, role: ctx.role,
             isStaff: ['admin', 'cr1', 'cr2'].includes(ctx.role), isAdmin: ctx.role === 'admin' };
  };
  PH.logout = async () => { await db.auth.signOut(); PH.clearCtx(); location.replace('register.html'); };

  // ---------- private images (signed URLs) ----------
  const urlCache = new Map();
  PH.signedUrl = async (bucket, path) => {
    if (!path) return null;
    const key = bucket + '/' + path;
    const hit = urlCache.get(key);
    if (hit && hit.exp > Date.now()) return hit.url;
    const { data } = await db.storage.from(bucket).createSignedUrl(path, 3600);
    if (data && data.signedUrl) { urlCache.set(key, { url: data.signedUrl, exp: Date.now() + 3300 * 1000 }); return data.signedUrl; }
    return null;
  };
  // <span class="avatar" data-avatar="path" data-name="Gowtham"></span>  -> call PH.fillAvatars()
  PH.avatarHtml = (name, path, size) =>
    `<span class="avatar" ${size ? `style="--s:${size}px"` : ''} data-avatar="${PH.esc(path || '')}">${PH.esc(PH.initials(name))}</span>`;
  PH.fillAvatars = async (root) => {
    const els = (root || document).querySelectorAll('.avatar[data-avatar]:not([data-done])');
    for (const el of els) {
      el.dataset.done = '1';
      const p = el.dataset.avatar; if (!p) continue;
      PH.signedUrl('avatars', p).then((u) => { if (u) { el.style.backgroundImage = `url("${u}")`; el.textContent = ''; el.classList.add('has-img'); } });
    }
  };

  // ---------- bottom navigation ----------
  const NAV = [
    { id: 'attendance', label: 'Attendance', icon: '📅', href: 'attendance.html' },
    { id: 'study', label: 'Study', icon: '📚', href: 'study.html' },
    { id: 'home', label: 'Home', icon: '🏠', href: 'home.html' },
    { id: 'tests', label: 'Tests', icon: '🧠', href: 'tests.html' },
    { id: 'games', label: 'Games', icon: '🎮', href: 'games.html' },
  ];
  PH.nav = (active) => {
    const nav = document.createElement('nav');
    nav.className = 'bottom-nav'; document.querySelectorAll('.ph-back').forEach((x) => x.remove()); document.body.classList.remove('has-ph-back');
    nav.innerHTML = NAV.map((n) => `<a href="${n.href}" class="${n.id === active ? 'on' : ''}"><span class="ic">${n.icon}</span><span>${n.label}</span></a>`).join('');
    document.body.appendChild(nav);
  };

  PH.setBusy = (btn, busy, text) => {
    if (!btn) return;
    if (busy) { btn.dataset.t = btn.textContent; btn.disabled = true; btn.textContent = text || 'Please wait…'; }
    else { btn.disabled = false; if (btn.dataset.t) btn.textContent = btn.dataset.t; }
  };

  // resize a photo before upload (keeps storage small and fast)
  PH.compress = (file, max = 1280, q = 0.82) => new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => { URL.revokeObjectURL(url); b ? res(b) : rej(new Error('Could not read that photo')); }, 'image/jpeg', q);
    };
    img.onerror = () => rej(new Error('Could not read that photo'));
    img.src = url;
  });
  // Timetable photo -> small grayscale JPEG (target ~200 KB) so the AI reads it fast
  PH.compressForAI = (file, targetKB = 200) => new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      let max = 1500, q = 0.72, tries = 0;
      const run = () => {
        const r = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
        const g = c.getContext('2d'); g.filter = 'grayscale(1) contrast(1.25)'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        c.toBlob((b) => {
          if (!b) { URL.revokeObjectURL(url); return rej(new Error('Could not read that photo')); }
          if (b.size > targetKB * 1024 && tries < 5) { tries++; max = Math.round(max * 0.85); q = Math.max(0.5, q - 0.05); return run(); }
          URL.revokeObjectURL(url); res(b);
        }, 'image/jpeg', q);
      };
      run();
    };
    img.onerror = () => rej(new Error('Could not read that photo'));
    img.src = url;
  });
  PH.upload = async (bucket, path, blob, contentType) => {
    const { error } = await db.storage.from(bucket).upload(path, blob, { upsert: false, contentType: contentType || blob.type || 'image/jpeg' });
    if (error) throw new Error(error.message);
    return path;
  };

  // bottom sheet:  const s = PH.sheet('<h2>Hi</h2>');  s.el = content node,  s.close()
  PH.sheet = (html) => {
    const root = document.createElement('div'); root.className = 'modal';
    root.innerHTML = `<div class="sheet"><div class="handle"></div>${html}</div>`;
    document.body.appendChild(root);
    const close = () => root.remove();
    root.addEventListener('click', (e) => { if (e.target === root) close(); });
    return { el: root.querySelector('.sheet'), root, close };
  };

  // ---------- status look (shared by Home and Games) ----------
  PH.STATUS_BG = {
    sunset: 'linear-gradient(135deg,#ff7a59,#ff5fa2)', ocean: 'linear-gradient(135deg,#2e6fd8,#14c99a)', night: 'linear-gradient(135deg,#1b1b2f,#7c6cff)',
    forest: 'linear-gradient(135deg,#0f9b6b,#a3e635)', royal: 'linear-gradient(135deg,#7c6cff,#c16bff)', rose: 'linear-gradient(135deg,#ff5fa2,#ffb547)',
    gold: 'linear-gradient(135deg,#f4c430,#ff7a59)', slate: 'linear-gradient(135deg,#3a3a5c,#1a1a2e)' };
  PH.STATUS_FONT = { sans: 'inherit', serif: 'Georgia, "Times New Roman", serif', mono: 'ui-monospace, Menlo, monospace', script: '"Brush Script MT", "Segoe Script", cursive' };
  PH.STATUS_FILTER = { none: 'none', bw: 'grayscale(1)', warm: 'sepia(.5) saturate(1.4)', cool: 'hue-rotate(20deg) saturate(1.2) brightness(1.05)', fade: 'contrast(.85) brightness(1.1) saturate(.8)' };
  // quick text status (used for game achievements)
  PH.postStatusText = async (groupId, text, bg = 'gold', hours = 24) => {
    const { error } = await db.from('status_posts').insert({ group_id: groupId, kind: 'text', text_content: text, bg, font: 'sans', hours });
    if (error) throw new Error(error.message);
  };

  // ---------- subject symbols (matched by the subject's NAME, not its position) ----------
  const SUBJ_ICONS = [
    [/chem/i, '🧪'], [/physic/i, '⚛️'], [/bio|botany|zoology|life science/i, '🧬'], [/stat|probab/i, '📊'],
    [/math|calcul|algebra|geometry|trigon|numeric|discrete|aptitude|quant|reasoning/i, '📐'],
    [/data ?struct|algorithm|\bdsa\b|\bdaa\b/i, '🧩'], [/database|dbms|\bsql\b/i, '🗄️'], [/network|\bcn\b|internet/i, '🌐'],
    [/operating|\bos\b/i, '🖥️'], [/\bai\b|machine learning|artificial|deep learning|\bml\b|data ?science/i, '🤖'],
    [/web|html|css|javascript/i, '🕸️'], [/cyber|security|crypto/i, '🔐'],
    [/comput|program|coding|\bc\b|c\+\+|java|python|software|\bit\b|informatics|digital/i, '💻'],
    [/electr|circuit|\beee\b|\bece\b|signal|power|microprocessor|embedded|vlsi/i, '⚡'], [/electronic/i, '📡'],
    [/mechan|thermo|machine|fluid|manufactur|\bcad\b|robot/i, '⚙️'], [/civil|structur|survey|concrete|construction/i, '🏗️'],
    [/environment|\bevs\b|ecology|sustain/i, '🌱'], [/histor/i, '🏛️'], [/geograph/i, '🌍'], [/civic|polity|political|constitution/i, '⚖️'],
    [/econom/i, '💹'], [/account|financ|commerce|business|management|marketing|entrepreneur/i, '💼'], [/\blaw\b|legal/i, '⚖️'],
    [/draw|graphics|design|sketch/i, '✏️'], [/yoga|meditat/i, '🧘'], [/physical|sport|\bpe\b|games|fitness/i, '🏃'],
    [/music/i, '🎵'], [/\bart\b|painting|craft/i, '🎨'], [/commun|soft skill|speaking|presentation/i, '🎤'],
    [/ethic|value|moral|human/i, '🕊️'], [/telugu|hindi|sanskrit|urdu|tamil|kannada|malayalam|marathi|bengali|language/i, '🗣️'],
    [/english|grammar|literature|writing|reading/i, '📖'], [/anatomy|physiology|medic|health|nursing/i, '🫀'], [/pharm|drug/i, '💊'],
    [/agricultur|farming|crop/i, '🌾'], [/social|sociology|psycholog/i, '👥'], [/science|general|gk|knowledge/i, '🔬'],
    [/lab|practical|workshop/i, '🔬'], [/project|seminar|internship|mini/i, '🛠️'],
  ];
  PH.subjectIcon = (name) => { const n = String(name || ''); for (const [re, ic] of SUBJ_ICONS) if (re.test(n)) return ic; return '📘'; };

  // ---------- global back arrow ----------
  // Inner pages get a round back arrow at the top-left when they have none of their own.
  // Skipped on: home / index / register / chat / delete-account, tab pages with the bottom nav (their title sits at the top-left), and pages that already show a back or "←" link.
  PH.ARROW = '<svg class="arw" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  // every round back button that shows the text arrow "←" gets the same centred, thicker symbol
  const fixArrows = (root) => (root.querySelectorAll ? root.querySelectorAll('button.bk, button.ph-back, button#back, button[aria-label="Back"]') : []).forEach((b) => {
    if (b.querySelector('svg.arw') || !/^←/.test(b.firstChild && b.firstChild.nodeType === 3 ? b.firstChild.nodeValue.trim() : '')) return;
    b.firstChild.nodeValue = ''; b.insertAdjacentHTML('afterbegin', PH.ARROW); b.classList.add('arw-btn'); });
  document.addEventListener('DOMContentLoaded', () => { fixArrows(document); new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => n.nodeType === 1 && fixArrows(n)))).observe(document.body, { childList: true, subtree: true }); });
  PH.backBtn = () => {
    const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    if (['home.html', 'index.html', 'register.html', 'chat.html', 'delete-account.html', 'attendance.html', 'study.html', 'tests.html', 'games.html', 'profile.html', ''].includes(page)) return;
    if (document.querySelector('.bottom-nav, .ph-back, .back, [data-back], #back')) return;
    if ([...document.querySelectorAll('a')].some((a) => /^\s*←/.test(a.textContent))) return;
    const b = document.createElement('button'); b.className = 'ph-back'; b.type = 'button'; b.setAttribute('aria-label', 'Back'); b.innerHTML = PH.ARROW;
    b.onclick = () => { if (history.length > 1 && document.referrer) history.back(); else location.href = 'home.html'; };
    document.body.appendChild(b); document.body.classList.add('has-ph-back');
  };
  // run after the page has drawn (pages call PH.nav() during their own start-up)
  window.addEventListener('load', () => setTimeout(PH.backBtn, 400));

  PH.markResume = (url, c) => { try { localStorage.setItem('ph_resume', JSON.stringify({ u: url || location.pathname.split('/').pop(), c: c || '', t: Date.now() })); } catch (_) {} };
  PH.takeResume = () => { try { const r = JSON.parse(localStorage.getItem('ph_resume') || 'null'); localStorage.removeItem('ph_resume'); return r && Date.now() - r.t < 4 * 60000 ? r : null; } catch (_) { return null; } };

  // ---------- photo editor: crop (free or fixed shape), rotate, flip.  Resolves with a JPEG blob, or null when cancelled ----------
  PH.cropEditor = (file, opts) => new Promise((resolve) => {
    opts = Object.assign({ title: 'Edit photo', max: 1800 }, opts || {});
    const url = URL.createObjectURL(file), img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); PH.toast('Could not open that photo', 'error'); resolve(null); };
    img.onload = () => {
      const iw = img.naturalWidth, ih = img.naturalHeight, k0 = Math.min(1, opts.max / Math.max(iw, ih));
      const base = document.createElement('canvas'); base.width = Math.round(iw * k0); base.height = Math.round(ih * k0); base.getContext('2d').drawImage(img, 0, 0, base.width, base.height); URL.revokeObjectURL(url);
      let rot = 0, flip = false, asp = 'free', work = base, fr = { x: 0, y: 0, w: 100, h: 100 }, S = 1, cw = 0, ch = 0;
      const ov = document.createElement('div'); ov.className = 'ph-crop ce';
      ov.innerHTML = `<div class="pc-top"><button type="button" class="pc-x" id="ceNo">Cancel</button><b>${opts.title}</b><span></span></div><div class="pc-stage" id="ceSt"><canvas id="ceCv"></canvas><div class="ce-fr" id="ceFr"><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i></div></div>
        <div class="ce-tools"><button type="button" id="ceRot" aria-label="Rotate">${PH.ICON('rotate', 22)}</button><button type="button" id="ceFlip" aria-label="Flip">${PH.ICON('flip', 22)}</button><div class="ce-asp" id="ceAsp">${[['free', 'Free'], ['orig', 'Original'], ['1:1', '1:1'], ['4:5', '4:5'], ['3:4', '3:4'], ['16:9', '16:9'], ['9:16', '9:16']].map(([v, l]) => `<button type="button" data-a="${v}" class="${v === asp ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="pc-bar"><span class="grow muted small">Drag the corners to crop</span><button type="button" class="btn" id="ceOk">Done</button></div>`;
      document.body.appendChild(ov); const st = ov.querySelector('#ceSt'), cv = ov.querySelector('#ceCv'), fe = ov.querySelector('#ceFr');
      const makeWork = () => { const sw = base.width, sh = base.height, odd = rot % 2 === 1, c = document.createElement('canvas'); c.width = odd ? sh : sw; c.height = odd ? sw : sh; const g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); g.rotate((rot * Math.PI) / 2); if (flip) g.scale(-1, 1); g.drawImage(base, -sw / 2, -sh / 2); return c; };
      const ratio = () => (asp === 'free' ? 0 : asp === 'orig' ? work.width / work.height : (() => { const [a, b] = asp.split(':').map(Number); return a / b; })());
      const paint = () => { fe.style.cssText = `left:${cv.offsetLeft + fr.x}px;top:${cv.offsetTop + fr.y}px;width:${fr.w}px;height:${fr.h}px`; };
      const fit = () => { const r = st.getBoundingClientRect(); S = Math.min((r.width - 24) / work.width, (r.height - 24) / work.height); cw = Math.round(work.width * S); ch = Math.round(work.height * S); cv.width = work.width; cv.height = work.height; cv.style.width = cw + 'px'; cv.style.height = ch + 'px'; cv.style.left = (r.width - cw) / 2 + 'px'; cv.style.top = (r.height - ch) / 2 + 'px'; cv.getContext('2d').drawImage(work, 0, 0); };
      const reset = () => { const a = ratio(); let w = cw, h = ch; if (a) { if (w / h > a) w = h * a; else h = w / a; } else { w = cw * 0.9; h = ch * 0.9; } fr = { x: (cw - w) / 2, y: (ch - h) / 2, w, h }; paint(); };
      const redo = (keep) => { work = makeWork(); fit(); if (keep) { fr.x = Math.min(fr.x, cw - 60); fr.y = Math.min(fr.y, ch - 60); fr.w = Math.min(fr.w, cw); fr.h = Math.min(fr.h, ch); paint(); } else reset(); };
      redo(false);
      let drag = null; const MIN = 60;
      fe.addEventListener('pointerdown', (e) => { fe.setPointerCapture(e.pointerId); drag = { kind: e.target.dataset.h || 'move', sx: e.clientX, sy: e.clientY, f: { ...fr } }; });
      fe.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy, f = drag.f;
        if (drag.kind === 'move') { fr.x = Math.max(0, Math.min(cw - f.w, f.x + dx)); fr.y = Math.max(0, Math.min(ch - f.h, f.y + dy)); }
        else { let x1 = f.x, y1 = f.y, x2 = f.x + f.w, y2 = f.y + f.h; const kd = drag.kind;
          if (kd.includes('w')) x1 = Math.max(0, Math.min(x2 - MIN, f.x + dx)); if (kd.includes('e')) x2 = Math.min(cw, Math.max(x1 + MIN, f.x + f.w + dx)); if (kd.includes('n')) y1 = Math.max(0, Math.min(y2 - MIN, f.y + dy)); if (kd.includes('s')) y2 = Math.min(ch, Math.max(y1 + MIN, f.y + f.h + dy));
          const a = ratio(); if (a) { let w = x2 - x1, h = w / a; if (kd.includes('n')) { y1 = y2 - h; if (y1 < 0) { y1 = 0; h = y2; w = h * a; if (kd.includes('w')) x1 = x2 - w; else x2 = x1 + w; } } else { y2 = y1 + h; if (y2 > ch) { y2 = ch; h = y2 - y1; w = h * a; if (kd.includes('w')) x1 = x2 - w; else x2 = x1 + w; } } }
          fr = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }; }
        paint(); });
      const up = () => { drag = null; }; fe.addEventListener('pointerup', up); fe.addEventListener('pointercancel', up);
      ov.querySelector('#ceRot').onclick = () => { rot = (rot + 1) % 4; redo(false); };
      ov.querySelector('#ceFlip').onclick = () => { flip = !flip; redo(true); };
      ov.querySelector('#ceAsp').onclick = (e) => { const b = e.target.closest('[data-a]'); if (!b) return; asp = b.dataset.a; ov.querySelectorAll('#ceAsp button').forEach((x) => x.classList.toggle('on', x === b)); reset(); };
      const done = (b) => { ov.remove(); resolve(b); };
      ov.querySelector('#ceNo').onclick = () => done(null);
      ov.querySelector('#ceOk').onclick = () => { const sx = fr.x / S, sy = fr.y / S, sw = fr.w / S, sh = fr.h / S, k = Math.min(1, opts.max / Math.max(sw, sh)), o = document.createElement('canvas'); o.width = Math.max(1, Math.round(sw * k)); o.height = Math.max(1, Math.round(sh * k)); o.getContext('2d').drawImage(work, sx, sy, sw, sh, 0, 0, o.width, o.height); o.toBlob((b) => done(b), 'image/jpeg', 0.9); };
    };
    img.src = url;
  });

  // ---------- plain line icons (one colour, like WhatsApp) ----------
  const ICONS = {
    text: '<path d="M4 7V5h16v2M12 5v14M9 19h6"/>', music: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    layout: '<rect x="3" y="3" width="8" height="8" rx="1.6"/><rect x="13" y="3" width="8" height="8" rx="1.6"/><rect x="3" y="13" width="8" height="8" rx="1.6"/><rect x="13" y="13" width="8" height="8" rx="1.6"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>', camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13.5" r="3.5"/>',
rotate: '<path d="M4 12a8 8 0 108-8H8M8 4L5 7l3 3"/>', flip: '<path d="M12 3v18M8 7L3 12l5 5V7zM16 7l5 5-5 5V7z"/>',     x: '<path d="M6 6l12 12M18 6L6 18"/>', checksq: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12.5l3 3 5-6"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>', flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>', trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', clip: '<path d="M20 11.5l-8 8a5 5 0 01-7-7l8.5-8.5a3.3 3.3 0 014.7 4.7l-8.5 8.5a1.7 1.7 0 01-2.4-2.4l7.5-7.5"/>', smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14c.9 1.4 2 2 3.5 2s2.6-.6 3.5-2M9 9.5h.01M15 9.5h.01"/>', ban: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>', group: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M16.5 14.6c2.7.2 4.5 2 4.5 4.9"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>', reply: '<path d="M9 7L4 12l5 5M4 12h9a7 7 0 017 7"/>', plus: '<path d="M12 5v14M5 12h14"/>', send: '<path d="M3 11.5L21 3l-6 18-3.5-7.5z"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>', at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 006 0v-1a10 10 0 10-4 8"/>',
    gallery: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M4 18l5-5 4 4 3-3 4 4"/>', doc: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>', poll: '<path d="M5 20V10M12 20V4M19 20v-7"/>'
  };
  PH.ICON = (name, size) => `<svg viewBox="0 0 24 24" width="${size || 24}" height="${size || 24}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  // ---------- profile photo: round crop with move + zoom (like WhatsApp). Resolves with a JPEG blob, or null if cancelled ----------
  PH.cropPhoto = (file) => new Promise((resolve) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); PH.toast('Could not open that photo', 'error'); resolve(null); };
    img.onload = () => {
      const ov = document.createElement('div'); ov.className = 'ph-crop';
      ov.innerHTML = '<div class="pc-top"><button type="button" class="pc-x" id="pcNo">Cancel</button><b>Move and scale</b><span></span></div><div class="pc-stage" id="pcSt"><img alt=""><div class="pc-ring" id="pcRing"></div></div><div class="pc-bar"><input type="range" id="pcZ" min="0" max="100" value="0" aria-label="Zoom"><button type="button" class="btn" id="pcOk">OK</button></div>';
      document.body.appendChild(ov);
      const st = ov.querySelector('#pcSt'), im = st.querySelector('img'), ring = ov.querySelector('#pcRing'), zr = ov.querySelector('#pcZ'); im.src = url;
      const iw = img.naturalWidth, ih = img.naturalHeight; let S = 0, cx = 0, cy = 0, min = 1, sc = 1, tx = 0, ty = 0;
      const clamp = () => { const hw = (iw * sc) / 2 - S / 2, hh = (ih * sc) / 2 - S / 2; tx = Math.max(-hw, Math.min(hw, tx)); ty = Math.max(-hh, Math.min(hh, ty)); };
      const place = () => { clamp(); im.style.width = iw * sc + 'px'; im.style.height = ih * sc + 'px'; im.style.left = cx + tx - (iw * sc) / 2 + 'px'; im.style.top = cy + ty - (ih * sc) / 2 + 'px'; };
      const layout = () => { const r = st.getBoundingClientRect(); S = Math.min(r.width - 40, r.height - 40, 340); cx = r.width / 2; cy = r.height / 2; ring.style.cssText = `width:${S}px;height:${S}px;left:${cx - S / 2}px;top:${cy - S / 2}px`; min = Math.max(S / iw, S / ih); if (sc < min) sc = min; place(); };
      layout(); sc = min; place(); window.addEventListener('resize', layout);
      zr.oninput = () => { const prev = sc; sc = min * (1 + (zr.value / 100) * 3); tx *= sc / prev; ty *= sc / prev; place(); };
      const ptrs = new Map(); let d0 = 0, s0 = 1;
      st.addEventListener('pointerdown', (e) => { st.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); s0 = sc; } });
      st.addEventListener('pointermove', (e) => { if (!ptrs.has(e.pointerId)) return; const p = ptrs.get(e.pointerId);
        if (ptrs.size === 1) { tx += e.clientX - p[0]; ty += e.clientY - p[1]; }
        ptrs.set(e.pointerId, [e.clientX, e.clientY]);
        if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d0) { const prev = sc; sc = Math.max(min, Math.min(min * 4, s0 * (d / d0))); tx *= sc / prev; ty *= sc / prev; zr.value = Math.round(((sc / min - 1) / 3) * 100); } }
        place(); });
      const up = (e) => { ptrs.delete(e.pointerId); d0 = 0; }; st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
      const done = (blob) => { window.removeEventListener('resize', layout); ov.remove(); URL.revokeObjectURL(url); resolve(blob); };
      ov.querySelector('#pcNo').onclick = () => done(null);
      ov.querySelector('#pcOk').onclick = () => {
        const out = 512, c = document.createElement('canvas'); c.width = c.height = out; const g = c.getContext('2d');
        const sx = ((iw * sc) / 2 - tx - S / 2) / sc, sy = ((ih * sc) / 2 - ty - S / 2) / sc, sw = S / sc;
        g.fillStyle = '#000'; g.fillRect(0, 0, out, out); g.drawImage(img, sx, sy, sw, sw, 0, 0, out, out);
        c.toBlob((b) => done(b), 'image/jpeg', 0.9);
      };
    };
    img.src = url;
  });

  // ---------- pull the handle down to close any bottom sheet (all pages) ----------
  (function () {
    let st = null;
    document.addEventListener('pointerdown', (e) => {
      const h = e.target.closest && e.target.closest('.modal .handle'); if (!h) return;
      const sheet = h.closest('.sheet'), modal = h.closest('.modal'); if (!sheet || !modal) return;
      st = { sheet, modal, y0: e.clientY, t0: Date.now(), dy: 0, id: e.pointerId }; sheet.style.transition = 'none';
      try { h.setPointerCapture(e.pointerId); } catch (_) {}
    });
    document.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.id) return;
      st.dy = Math.max(0, e.clientY - st.y0); st.sheet.style.transform = 'translateY(' + st.dy + 'px)';
      st.modal.style.background = 'rgba(5,5,14,' + Math.max(0.1, 0.82 - st.dy / 500) + ')';
    });
    const end = (e) => {
      if (!st || (e && e.pointerId !== st.id)) return;
      const { sheet, modal, dy, t0 } = st; st = null; const fast = dy > 40 && Date.now() - t0 < 250;
      sheet.style.transition = 'transform .22s ease';
      if (dy > 110 || fast) { sheet.style.transform = 'translateY(105%)'; modal.style.transition = 'opacity .2s'; modal.style.opacity = '0'; setTimeout(() => modal.remove(), 200); }
      else { sheet.style.transform = ''; modal.style.background = ''; }
    };
    document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  })();

  // ---------- count how often each section is opened (used to open the favourite one at start) ----------
  (function () {
    const page = (location.pathname.split('/').pop() || '').toLowerCase();
    if (!['chat.html', 'games.html', 'attendance.html', 'study.html', 'tests.html'].includes(page)) return;
    try { const u = JSON.parse(localStorage.getItem('ph_usage') || '{}'); u[page] = (u[page] || 0) + 1; localStorage.setItem('ph_usage', JSON.stringify(u)); } catch (_) {}
  })();

  // ---------- Code mode: saving the student's work (asked every time until they choose Yes or No) ----------
  PH.CODE_KEY = 'ph_code_pending';
  PH.saveCode = (st) => {
    const first = (st.corrected || []).find((l) => l.trim() && !/^\s*(#|import|from|using|package|\/\/)/.test(l)) || '';
    const title = (first.trim().slice(0, 40) || 'Code') + (st.language ? ' · ' + st.language : '');
    return PH.rpc('code_save', { p_title: title, p_language: st.language || null, p_source: st.src === 'photo' ? 'photo' : 'text',
      p_original: (st.original || []).join('\n'), p_corrected: (st.corrected || []).join('\n'), p_errors: st.errors || [], p_algorithm: st.algorithm || null, p_flowchart: st.flow || null });
  };
  PH.askSaveCode = (st) => new Promise((resolve) => {
    const extra = [st.algorithm ? 'algorithm' : '', st.flow ? 'flowchart' : ''].filter(Boolean);
    const q = extra.length ? `Do you want to save your code, ${extra.join(' and ')}?` : 'Did you want to save your code?';
    const m = document.createElement('div'); m.className = 'ph-modal-lock';
    m.innerHTML = `<div class="box"><h2>Did you want to save this?</h2><p>${q}</p><p class="sm">If you choose No, it is deleted.</p><div class="stack"><button class="btn" id="cdY" type="button">Yes, save it</button><button class="btn ghost" id="cdN" type="button">No, delete it</button></div></div>`;
    document.body.appendChild(m);
    m.querySelector('#cdY').onclick = async (e) => { const b = e.currentTarget; PH.setBusy && PH.setBusy(b, true, 'Saving…'); try { await PH.saveCode(st); m.remove(); resolve('yes'); } catch (err) { PH.setBusy && PH.setBusy(b, false); PH.toast(err.message || 'Could not save. Check your internet and try again.', 'error'); } };
    m.querySelector('#cdN').onclick = () => { m.remove(); resolve('no'); };
  });
  PH.checkCodePending = async () => {
    let st = null; try { st = JSON.parse(localStorage.getItem(PH.CODE_KEY) || 'null'); } catch (_) {}
    if (!st) return;
    if (!(st.errors && st.errors.length) && !st.algorithm && !st.flow) { localStorage.removeItem(PH.CODE_KEY); return; }
    await PH.askSaveCode(st); localStorage.removeItem(PH.CODE_KEY);   // the student has to pick Yes or No before using the app
  };

  window.PH = PH;
})();
