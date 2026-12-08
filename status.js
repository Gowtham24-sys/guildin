/* Guildin — status composer + helpers (used by home.html). Needs core.js (PH).
   StatusKit.open({ G, ME, db, members, onPosted })  -> opens the "New status" screen
   StatusKit.fontCss(key) / StatusKit.bgCss(value)    -> how a saved text status looks
   StatusKit.musicHtml(item)                          -> card (+ embedded player) for a music status
   Status kinds: image (photo / layout / camera) · text · voice (recorded here) · music (link card)
   Honest note about MUSIC: Spotify / YouTube / Apple Music / Wynk / JioSaavn do not let a web page pull their songs
   without their own API keys and licences. So we save the LINK, show its title and (Spotify, YouTube, Apple Music)
   an embedded player. Importing a whole playlist into Guildin is NOT possible this way.
   "AI images" is intentionally not built. */
window.StatusKit = (() => {
  const esc = (s) => PH.esc(String(s == null ? '' : s));
  // ---------- looks ----------
  const COLORS = ['#7c6cff', '#c16bff', '#ff5fa2', '#d94f4f', '#ff7a59', '#f4c430', '#22d39a', '#0f9b6b', '#14c99a', '#3ba9ff', '#2e6fd8', '#8b5e3c', '#3a3a5c', '#1b1b2f'];
  const FONTS = {
    sans: ['Sans', 'font-family:inherit'], serif: ['Serif', 'font-family:Georgia,"Times New Roman",serif'],
    italic: ['Italic', 'font-family:Georgia,serif;font-style:italic'], bold: ['Bold', 'font-family:inherit;font-weight:900;letter-spacing:.3px'],
    mono: ['Mono', 'font-family:ui-monospace,Menlo,monospace'], round: ['Round', 'font-family:"Trebuchet MS","Arial Rounded MT Bold",system-ui,sans-serif;font-weight:800'],
    script: ['Script', 'font-family:"Brush Script MT","Segoe Script",cursive;font-size:1.15em'] };
  const fontCss = (k) => (FONTS[k] ? FONTS[k][1] : PH.STATUS_FONT && PH.STATUS_FONT[k] ? 'font-family:' + PH.STATUS_FONT[k] : '');
  const bgCss = (v) => (PH.STATUS_BG && PH.STATUS_BG[v]) || (/^#[0-9a-fA-F]{3,8}$/.test(v || '') ? v : PH.STATUS_BG.night);
  const FILT = PH.STATUS_FILTER || { none: 'none' };

  // ---------- music links ----------
  const PROVIDERS = [['spotify.com', 'Spotify', '🟢'], ['spotify.link', 'Spotify', '🟢'], ['youtu.be', 'YouTube', '▶️'], ['music.youtube.com', 'YouTube Music', '🎵'], ['youtube.com', 'YouTube', '▶️'],
    ['music.apple.com', 'Apple Music', '🍎'], ['wynk.in', 'Wynk', '🎶'], ['wynkmusic.com', 'Wynk', '🎶'], ['jiosaavn.com', 'JioSaavn', '🎧'], ['saavn.com', 'JioSaavn', '🎧'], ['gaana.com', 'Gaana', '🎧'], ['music.amazon.in', 'Amazon Music', '🎧'], ['music.amazon.com', 'Amazon Music', '🎧'], ['soundcloud.com', 'SoundCloud', '☁️']];
  function parseLink(raw) {
    let u; try { u = new URL(String(raw || '').trim()); } catch (_) { return null; }
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const p = PROVIDERS.find(([h]) => host === h || host.endsWith('.' + h)); if (!p) return null;
    const out = { url: u.toString(), provider: p[1], icon: p[2], host, embed: null, h: 0 };
    const ID = /^[A-Za-z0-9_-]{5,64}$/;
    if (p[1] === 'Spotify') { const m = u.pathname.match(/\/(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{10,40})/); if (m) { out.embed = `https://open.spotify.com/embed/${m[1]}/${m[2]}`; out.h = 152; } }
    else if (p[1] === 'YouTube' || p[1] === 'YouTube Music') {
      let id = host === 'youtu.be' ? u.pathname.slice(1) : u.searchParams.get('v'); const list = u.searchParams.get('list');
      if (id && ID.test(id)) { out.embed = `https://www.youtube.com/embed/${id}`; out.h = 200; } else if (list && ID.test(list)) { out.embed = `https://www.youtube.com/embed/videoseries?list=${list}`; out.h = 200; } }
    else if (p[1] === 'SoundCloud') { out.embed = 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(u.toString()) + '&auto_play=true&visual=false'; out.h = 166; }
    else if (p[1] === 'Apple Music') { out.embed = `https://embed.music.apple.com${u.pathname}`.replace(/[^A-Za-z0-9_\-./:%]/g, ''); out.h = 175; }
    return out;
  }
  async function linkTitle(info) {   // best effort; the card still works without a title
    const tries = info.provider === 'Spotify' ? ['https://open.spotify.com/oembed?url=' + encodeURIComponent(info.url)] : [];
    tries.push('https://noembed.com/embed?url=' + encodeURIComponent(info.url));
    for (const t of tries) { try { const c = new AbortController(), id = setTimeout(() => c.abort(), 4000); const r = await fetch(t, { signal: c.signal }); clearTimeout(id); const j = await r.json(); if (j && j.title) return String(j.title).slice(0, 120); } catch (_) {} }
    return '';
  }
  // simple look-alike app icons (swap in the official logo files any time)
  const LOGO = {
    'Spotify': '<circle cx="12" cy="12" r="12" fill="#1DB954"/><path d="M5.3 9c4.2-1.3 9.4-1 13.4 1.5M6 12.5c3.5-1 7.6-.7 10.9 1.2M6.8 15.8c2.9-.8 6-.5 8.5 1" fill="none" stroke="#0b1a10" stroke-width="1.9" stroke-linecap="round"/>',
    'YouTube': '<rect x="1" y="5" width="22" height="14" rx="4.2" fill="#FF0000"/><path d="M10 9l5.2 3L10 15z" fill="#fff"/>',
    'YouTube Music': '<circle cx="12" cy="12" r="12" fill="#FF0000"/><circle cx="12" cy="12" r="6.6" fill="none" stroke="#fff" stroke-width="1.4"/><path d="M10.4 9l4.4 3-4.4 3z" fill="#fff"/>',
    'Apple Music': '<defs><linearGradient id="amg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FB5C74"/><stop offset="1" stop-color="#FA233B"/></linearGradient></defs><rect width="24" height="24" rx="6" fill="url(#amg)"/><path d="M16.2 5.5v9a2.3 2.3 0 11-1.4-2.1V8.4l-5.2 1.1v7.2a2.3 2.3 0 11-1.4-2.1V7.4z" fill="#fff"/>',
    'JioSaavn': '<circle cx="12" cy="12" r="12" fill="#2BC5B4"/><text x="12" y="16.6" text-anchor="middle" font-size="13" font-weight="800" font-family="system-ui,sans-serif" fill="#fff">S</text>',
    'Wynk': '<rect width="24" height="24" rx="6" fill="#E8203F"/><text x="12" y="16.6" text-anchor="middle" font-size="13" font-weight="800" font-family="system-ui,sans-serif" fill="#fff">w</text>',
    'Gaana': '<circle cx="12" cy="12" r="12" fill="#E72C30"/><text x="12" y="16.6" text-anchor="middle" font-size="13" font-weight="800" font-family="system-ui,sans-serif" fill="#fff">G</text>',
    'Amazon Music': '<rect width="24" height="24" rx="6" fill="#25D1DA"/><path d="M15.8 6.2v8.6a2 2 0 11-1.2-1.8V9l-4.4 1v5.8a2 2 0 11-1.2-1.8V8.2z" fill="#0b2b3a"/>',
    'SoundCloud': '<rect width="24" height="24" rx="6" fill="#FF5500"/><path d="M6.5 16.5h10.2a2.8 2.8 0 00.3-5.6 4.2 4.2 0 00-7.9-1 3.4 3.4 0 00-2.6 6.6z" fill="#fff"/>' };
  const logo = (name, size) => `<svg viewBox="0 0 24 24" width="${size || 40}" height="${size || 40}" aria-hidden="true">${LOGO[name] || LOGO.Spotify}</svg>`;
  const APPS = [['Spotify', 'https://open.spotify.com/'], ['YouTube Music', 'https://music.youtube.com/'], ['YouTube', 'https://www.youtube.com/'], ['Apple Music', 'https://music.apple.com/'], ['JioSaavn', 'https://www.jiosaavn.com/'], ['Gaana', 'https://gaana.com/'], ['Wynk', 'https://wynk.in/music'], ['Amazon Music', 'https://music.amazon.in/'], ['SoundCloud', 'https://soundcloud.com/']];
  // "pick the music app" row + the how-to text.  Tapping an app opens it (the phone app if installed, else the website).
  const appPicker = (compact) => `<div class="sk-apps ${compact ? 'sm' : ''}">${APPS.map(([n, u]) => `<a class="sk-app" href="${u}" target="_blank" rel="noopener" aria-label="Open ${n}">${logo(n, compact ? 34 : 44)}<span>${n}</span></a>`).join('')}</div>
    <p class="sk-note">1. Tap your music app and find the song.<br>2. Tap <b>Share</b> and copy the link.<br>3. Come back here and tap <b>Paste</b>.</p>`;
  const pasteBtn = (input, after) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'sk-paste'; b.textContent = 'Paste'; b.onclick = async () => { try { input.value = await navigator.clipboard.readText(); input.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) { PH.toast('Press and hold in the box and choose Paste', 'info'); input.focus(); } }; return b; };
  // the song card: the title the student typed (never "Play" / "Open in ..."), and the song starts by itself when the status opens
  function musicHtml(it, play) {
    const info = parseLink(it.link_url); if (!info) return '<div class="t">🎵</div>';
    const ttl = esc(it.link_title || info.provider);
    let src = info.embed || '';
    if (play && src) { if (/youtube\.com\/embed/.test(src)) src += (src.includes('?') ? '&' : '?') + 'autoplay=1&playsinline=1&rel=0&origin=' + encodeURIComponent(location.origin); }
    const player = play && src ? `<iframe src="${esc(src)}" width="100%" height="${info.h > 200 ? 152 : info.h}" frameborder="0" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" style="border-radius:14px;margin-top:10px;background:#000"></iframe>` : '';
    const card = `<div class="sk-mi">${logo(info.provider, 52)}</div><b>♪ ${ttl}</b>${player}`;
    return play && !src ? `<a class="sk-music" href="${esc(info.url)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit">${card}</a>` : `<div class="sk-music">${card}</div>`;
  }

  // ---------- styles ----------
  const css = document.createElement('style');
  css.textContent = `.sk{position:fixed;inset:0;z-index:140;background:#0d0d1c;color:#fff;display:flex;flex-direction:column;animation:fadeIn .2s both}
  .sk-top{display:flex;align-items:center;gap:10px;padding:max(12px,env(safe-area-inset-top)) 14px 8px}.sk-top h2{flex:1;font-size:18px;margin:0}
  .sk-apps{display:grid;grid-template-columns:repeat(5,1fr);gap:10px 6px;margin:8px 0}.sk-apps.sm{grid-template-columns:repeat(5,1fr);gap:8px 4px}.sk-app{display:grid;justify-items:center;gap:4px;text-decoration:none;color:#fff;font-size:10.5px;text-align:center}.sk-app span{opacity:.85;line-height:1.1}
.sk-lrow{display:flex;gap:8px;align-items:center}.sk-lrow .sk-in{flex:1;min-width:0}.sk-paste{flex:none;border:0;border-radius:12px;padding:12px 16px;font:inherit;font-weight:800;background:linear-gradient(135deg,#7c6cff,#c16bff);color:#fff;cursor:pointer}
.sk-sd2 summary{cursor:pointer;font-weight:700;padding:8px 2px;color:#fff;list-style:none}.sk-sd2 summary::-webkit-details-marker{display:none}
.sk-pl{display:flex;gap:10px;justify-content:center;align-items:center;flex-wrap:wrap;margin-top:10px}.sk-play{border:0;border-radius:99px;padding:11px 20px;font:inherit;font-weight:800;color:#fff;background:linear-gradient(135deg,#7c6cff,#c16bff);cursor:pointer}
.sk-mi{display:grid;place-items:center;margin-bottom:6px}
.sk-song{display:grid;gap:4px}.sk-sd{font-size:12px;color:rgba(255,255,255,.65);padding:0 4px;min-height:14px}.sk-x{width:38px;height:38px;border-radius:50%;border:0;background:rgba(255,255,255,.12);color:#fff;font-size:17px;cursor:pointer}
  .sk-body{flex:1;overflow:auto;padding:6px 14px 20px;display:flex;flex-direction:column;gap:14px}
  .sk-opts{display:flex;gap:10px;overflow-x:auto;padding:4px 0 8px;scrollbar-width:none}.sk-opts::-webkit-scrollbar{display:none}
  .sk-opt{flex:none;width:78px;border:0;background:none;color:#fff;font:inherit;font-size:12px;font-weight:700;cursor:pointer;display:grid;gap:6px;justify-items:center}
  .sk-opt i{font-style:normal;width:56px;height:56px;border-radius:20px;display:grid;place-items:center;font-size:24px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.2);color:#fff}
  .sk-big{display:grid;grid-template-columns:1fr 1fr;gap:12px}.sk-tile{border:1.5px dashed rgba(255,255,255,.3);border-radius:22px;min-height:130px;display:grid;place-items:center;text-align:center;background:rgba(255,255,255,.05);color:#fff;font:inherit;font-weight:800;cursor:pointer;padding:12px}
  .sk-tile span{display:block;font-size:34px;margin-bottom:6px}.sk-note{font-size:12px;color:rgba(255,255,255,.6);line-height:1.5}
  .sk-text{flex:1;display:grid;place-items:center;position:relative;min-height:260px;border-radius:22px;overflow:hidden;transition:background .2s}
  .sk-text textarea{background:transparent;border:0;outline:0;color:#fff;text-align:center;font-size:26px;font-weight:700;width:100%;height:100%;min-height:260px;resize:none;padding:28px 22px;line-height:1.3}
  .sk-text textarea::placeholder{color:rgba(255,255,255,.65)}
  .sk-pal{display:grid;grid-template-columns:repeat(7,1fr);gap:9px}.sk-pal button{aspect-ratio:1;border-radius:50%;border:3px solid transparent;cursor:pointer}.sk-pal button.on{border-color:#fff}
  .sk-fonts{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none}.sk-fonts::-webkit-scrollbar{display:none}
  .sk-chip{flex:none;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.07);color:#fff;border-radius:99px;padding:8px 14px;font:inherit;font-size:13.5px;cursor:pointer}.sk-chip.on{background:#fff;color:#14142c;border-color:#fff}
  .sk-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 14px calc(12px + env(safe-area-inset-bottom));background:rgba(255,255,255,.06);border-top:1px solid rgba(255,255,255,.1)}
  .sk-aud{flex:1;font-size:13px;font-weight:700;display:flex;align-items:center;gap:8px;min-width:0}.sk-aud button{border:1px solid rgba(255,255,255,.3);background:none;color:#fff;border-radius:99px;padding:6px 11px;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
  .sk-send{width:52px;height:52px;border-radius:50%;border:0;background:linear-gradient(135deg,#22d39a,#14c99a);color:#06281d;font-size:22px;cursor:pointer;flex:none}.sk-send[disabled]{opacity:.5}
  .sk-in{width:100%;border:1.5px solid rgba(255,255,255,.25);background:rgba(255,255,255,.07);color:#fff;border-radius:16px;padding:13px 14px;font:inherit;font-size:15px;outline:0}
  .sk-prev{border-radius:22px;overflow:hidden;background:#000;display:grid;place-items:center;max-height:52vh}.sk-prev img,.sk-prev canvas{max-width:100%;max-height:52vh;display:block}
  .sk-rec{display:grid;place-items:center;gap:14px;padding:26px 0}.sk-mic{width:104px;height:104px;border-radius:50%;border:0;font-size:42px;cursor:pointer;color:#fff;background:linear-gradient(135deg,#ff5fa2,#7c6cff);box-shadow:0 0 0 0 rgba(255,95,162,.6)}
  .sk-mic.rec{background:#e5383b;animation:skpulse 1.1s infinite}@keyframes skpulse{70%{box-shadow:0 0 0 22px rgba(229,56,59,0)}100%{box-shadow:0 0 0 0 rgba(229,56,59,0)}}
  .sk-time{font-size:28px;font-weight:800;font-variant-numeric:tabular-nums}
  .sk-music{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);border-radius:22px;padding:18px;text-align:center;width:100%;max-width:420px;color:#fff}.sk-music b{display:block;font-size:17px;line-height:1.3;margin:4px 0}.sk-music span{font-size:12.5px;opacity:.75}.sk-mi{font-size:38px}
  .sk-open{display:inline-block;margin-top:12px;font-weight:800;font-size:13.5px;color:#14142c;background:#fff;border-radius:99px;padding:9px 16px;text-decoration:none}
  .sk-tpl{display:flex;gap:10px;overflow-x:auto}.sk-tpl button{flex:none;width:54px;height:66px;border:2px solid rgba(255,255,255,.25);border-radius:10px;background:rgba(255,255,255,.06);padding:4px;cursor:pointer;position:relative}.sk-tpl button.on{border-color:#fff}
  .sk-tpl i{position:absolute;background:rgba(255,255,255,.7);border-radius:2px}
  .sk-men label{display:flex;align-items:center;gap:10px;padding:9px 2px;border-bottom:1px solid var(--line)}`;
  document.head.appendChild(css);

  // collage templates: rectangles as fractions of the picture [x, y, w, h]
  const TPL = { two_v: [[0, 0, .5, 1], [.5, 0, .5, 1]], two_h: [[0, 0, 1, .5], [0, .5, 1, .5]], one_two: [[0, 0, 1, .56], [0, .56, .5, .44], [.5, .56, .5, .44]],
    four: [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, .5, .5], [.5, .5, .5, .5]], six: [[0, 0, .5, 1 / 3], [.5, 0, .5, 1 / 3], [0, 1 / 3, .5, 1 / 3], [.5, 1 / 3, .5, 1 / 3], [0, 2 / 3, .5, 1 / 3], [.5, 2 / 3, .5, 1 / 3]] };
  const loadImg = (file) => new Promise((res, rej) => { const u = URL.createObjectURL(file), i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not open this photo')); i.src = u; });

  function open(opt) {
    const { G, ME, db, members = [], onPosted } = opt;
    const q = (s) => ov.querySelector(s);
    const ov = document.createElement('div'); ov.className = 'sk'; document.body.appendChild(ov);
    let hours = 24, mentions = [], stop = null;
    const close = () => { if (stop) stop(); ov.remove(); };
    const top = (title, back) => `<div class="sk-top"><button class="sk-x" id="skBack" aria-label="Back">${back ? '‹' : '✕'}</button><h2>${title}</h2></div>`;
    const bindTop = (back) => { q('#skBack').onclick = () => { if (stop) stop(); back ? back() : close(); }; };
    const bar = (extra) => `<div class="sk-bar"><div class="sk-aud">👥 Class <button id="skMen" type="button">@ Mention</button><select id="skHrs" class="sk-chip" style="padding:6px 8px"><option value="24">24 h</option><option value="48">2 days</option><option value="72">3 days</option></select></div>${extra || ''}<button class="sk-send" id="skSend" type="button" aria-label="Post">➤</button></div>`;
    function bindBar(send) {
      song = null; bindSong();
      q('#skHrs').value = String(hours); q('#skHrs').onchange = (e) => (hours = +e.target.value);
      const mb = q('#skMen'), lbl = () => (mb.textContent = mentions.length ? `@ ${mentions.length} mentioned` : '@ Mention'); lbl();
      mb.onclick = () => {
        const s = PH.sheet(`<h2>Mention classmates</h2><div class="sk-men" style="margin-top:8px">${members.filter((m) => m.user_id !== ME).map((m) => `<label><input type="checkbox" value="${m.user_id}" ${mentions.includes(m.user_id) ? 'checked' : ''}/> ${PH.avatarHtml(m.name, m.avatar_path, 30)}<span>${esc(m.name)}</span></label>`).join('') || '<p class="muted">No classmates yet.</p>'}</div><button class="btn" id="mOk" style="margin-top:14px">Done</button>`);
        PH.fillAvatars(s.el); s.el.querySelector('#mOk').onclick = () => { mentions = [...s.el.querySelectorAll('input:checked')].map((i) => i.value).slice(0, 10); lbl(); s.close(); };
      };
      q('#skSend').onclick = async () => { const b = q('#skSend'); b.disabled = true; try { await send(); } catch (e) { PH.toast(e.message, 'error'); } finally { b.disabled = false; } };
    }
    let song = null;   // optional song for photo / layout / text / video statuses
    const songRow = () => `<div class="sk-song"><details class="sk-sd2"><summary>♪ Add a song</summary>${appPicker(true)}<div class="sk-lrow"><input class="sk-in" id="skSong" maxlength="300" placeholder="Paste the song link here" inputmode="url" autocomplete="off" /></div><input class="sk-in" id="skSongTitle" maxlength="60" placeholder="Song title (shown on your status)" style="margin-top:8px" /><div class="sk-sd" id="skSongT"></div></details></div>`;
    function bindSong() {
      const i = q('#skSong'); if (!i) return; let t = null; const lr = i.parentNode; if (!lr.querySelector('.sk-paste')) lr.appendChild(pasteBtn(i));
      i.oninput = () => { clearTimeout(t); t = setTimeout(async () => {
        const v = i.value.trim(), tt = q('#skSongT'); if (!v) { song = null; tt.textContent = ''; return; }
        const info = parseLink(v); if (!info) { song = null; tt.textContent = 'Share the song from a music app, then paste the link here'; return; }
        song = { url: info.url, provider: info.provider, title: '' }; tt.textContent = '♪ ' + info.provider; const ttl = await linkTitle(info); if (song && song.url === info.url) { song.title = ttl; tt.textContent = '♪ ' + (ttl || info.provider); } }, 450); };
    }
    async function save(row) {
      if (song && row.kind !== 'music') row = { ...row, link_url: song.url, link_provider: song.provider, link_title: ((q('#skSongTitle') && q('#skSongTitle').value.trim()) || song.title || null) };
      const r = await db.from('status_posts').insert({ group_id: G, hours, mentions, ...row }); if (r.error) throw new Error(r.error.message);
      close(); PH.toast('Status posted ✓', 'success'); onPosted && onPosted();
    }
    const upload = (blob, name, type) => PH.upload('status-media', `${G}/${ME}/${Date.now()}-${name}`, blob, type);

    // ---------- start screen ----------
    function home() {
      stop = null;
      ov.innerHTML = `${top('New status')}<div class="sk-body">
        <div class="sk-opts">${[['text', PH.ICON('text'), 'Text'], ['music', PH.ICON('music'), 'Music'], ['layout', PH.ICON('layout'), 'Layout'], ['voice', PH.ICON('mic'), 'Voice'], ['cam', PH.ICON('camera'), 'Camera']]
          .map(([k, e, l]) => `<button class="sk-opt" data-k="${k}"><i>${e}</i>${l}</button>`).join('')}</div>
        <div class="sk-big"><button class="sk-tile" id="skCam"><div><span>${PH.ICON('camera', 34)}</span>Take a photo</div></button><button class="sk-tile" id="skGal"><div><span>${PH.ICON('gallery', 34)}</span>Choose photos or video</div></button></div>
        <p class="sk-note">Choose 1 photo or video, or 2–6 photos to make a collage. Videos can be up to 25 MB.</p>
        <input id="fCam" type="file" accept="image/*" capture="environment" hidden /><input id="fGal" type="file" accept="image/*,video/*" multiple hidden /></div>`;
      bindTop();
      ov.querySelectorAll('.sk-opt').forEach((b) => (b.onclick = () => ({ text: textEd, music: musicEd, layout: () => layoutEd([]), voice: voiceEd, cam: () => q('#fCam').click() })[b.dataset.k]()));
      q('#skCam').onclick = () => q('#fCam').click(); q('#skGal').onclick = () => q('#fGal').click();
      const edit1 = async (f) => { const b = await PH.cropEditor(f, { title: 'Crop photo' }); if (b) photoEd(b); };
      q('#fCam').onchange = (e) => e.target.files[0] && edit1(e.target.files[0]);
      q('#fGal').onchange = (e) => { const f = [...e.target.files].slice(0, 6); if (f.length === 1) (/^video\//.test(f[0].type) ? videoEd(f[0]) : edit1(f[0])); else if (f.length > 1) { const imgs = f.filter((x) => /^image\//.test(x.type)); if (imgs.length !== f.length) PH.toast('Only photos can be used in a collage', 'info'); if (imgs.length > 1) layoutEd(imgs); else if (imgs.length === 1) edit1(imgs[0]); } };
    }

    // ---------- text ----------
    function textEd() {
      let color = COLORS[0], font = 'sans';
      ov.innerHTML = `${top('Text status', home)}<div class="sk-body"><div class="sk-text" id="skT" style="background:${color}"><textarea id="skTx" maxlength="500" placeholder="Type a status" style="${fontCss(font)}"></textarea></div>
        <div class="sk-pal" id="skPal">${COLORS.map((c, i) => `<button data-c="${c}" class="${i === 0 ? 'on' : ''}" style="background:${c}"></button>`).join('')}</div>
        <div class="sk-fonts" id="skF">${Object.entries(FONTS).map(([k, [n]]) => `<button class="sk-chip ${k === font ? 'on' : ''}" data-f="${k}" style="${FONTS[k][1]}">${n}</button>`).join('')}</div>${songRow()}</div>${bar()}`;
      bindTop(home);
      q('#skPal').onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b) return; color = b.dataset.c; q('#skT').style.background = color; q('#skPal').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); };
      q('#skF').onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; font = b.dataset.f; q('#skTx').style.cssText = fontCss(font); q('#skF').querySelectorAll('.sk-chip').forEach((x) => x.classList.toggle('on', x === b)); };
      bindBar(async () => { const t = q('#skTx').value.trim(); if (!t) throw new Error('Type something first'); await save({ kind: 'text', text_content: t, bg: color, font }); });
    }

    // ---------- video ----------
    const videoThumb = (url) => new Promise((res) => { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url; let done = false; const fin = (b) => { if (!done) { done = true; res(b); } };
      v.onloadedmetadata = () => { try { v.currentTime = Math.min(0.4, (v.duration || 1) / 2); } catch (_) { fin(null); } };
      v.onseeked = () => { try { const w = 540, k = w / (v.videoWidth || w), c = document.createElement('canvas'); c.width = w; c.height = Math.round((v.videoHeight || w) * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); c.toBlob((b) => fin(b), 'image/jpeg', 0.75); } catch (_) { fin(null); } };
      v.onerror = () => fin(null); setTimeout(() => fin(null), 6000); });
    function videoEd(file) {
      if (file.size > 25e6) return PH.toast('Video is too big (max 25 MB)', 'error');
      const url = URL.createObjectURL(file), ext = (file.name.match(/\.[A-Za-z0-9]{2,4}$/) || ['.mp4'])[0]; let dur = 0;
      ov.innerHTML = `${top('Video status', home)}<div class="sk-body"><div class="sk-prev"><video id="skVid" src="${url}" controls playsinline muted style="max-width:100%;max-height:56vh;border-radius:14px"></video></div>
        <input class="sk-in" id="skCap" maxlength="200" placeholder="Add a caption…" />${songRow()}</div>${bar()}`;
      bindTop(home); const v = q('#skVid'); v.onloadedmetadata = () => { dur = Math.round(v.duration || 0); if (dur > 30) PH.toast('Viewers see the first 30 seconds', 'info'); };
      bindBar(async () => { const th = await videoThumb(url); save({ kind: 'video', video_path: await upload(file, 'video' + ext, file.type || 'video/mp4'), image_path: th ? await upload(th, 'thumb.jpg', 'image/jpeg') : null, duration_s: Math.min(30, dur) || null, caption: q('#skCap').value.trim() || null }); });
    }

    // ---------- one photo ----------
    async function photoEd(file) {
      let blob; try { blob = await PH.compress(file, 1280, 0.85); } catch (e) { return PH.toast(e.message, 'error'); }
      const url = URL.createObjectURL(blob); let filt = 'none';
      ov.innerHTML = `${top('Photo status', home)}<div class="sk-body"><div class="sk-prev"><img id="skIm" src="${url}" alt="" /></div>
        <input class="sk-in" id="skCap" maxlength="200" placeholder="Add a caption…" />${songRow()}
        <div class="sk-fonts" id="skFl">${Object.keys(FILT).map((k) => `<button class="sk-chip ${k === filt ? 'on' : ''}" data-f="${k}">${{ none: 'Original', bw: 'B&W', warm: 'Warm', cool: 'Cool', fade: 'Fade' }[k] || k}</button>`).join('')}</div></div>${bar()}`;
      bindTop(home);
      q('#skFl').onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; filt = b.dataset.f; q('#skIm').style.filter = FILT[filt]; q('#skFl').querySelectorAll('.sk-chip').forEach((x) => x.classList.toggle('on', x === b)); };
      bindBar(async () => save({ kind: 'image', image_path: await upload(blob, 'img.jpg', 'image/jpeg'), filter: filt, caption: q('#skCap').value.trim() || null }));
    }

    // ---------- collage ----------
    function layoutEd(files) {
      let tpl = files.length >= 6 ? 'six' : files.length === 4 || files.length === 5 ? 'four' : files.length === 3 ? 'one_two' : 'two_v';
      const pics = []; let busy = Promise.resolve();
      const W = 1080, H = 1350, GAP = 10;
      ov.innerHTML = `${top('Layout', home)}<div class="sk-body"><div class="sk-tpl" id="skTp">${Object.entries(TPL).map(([k, r]) => `<button data-t="${k}" class="${k === tpl ? 'on' : ''}">${r.map(([x, y, w, h]) => `<i style="left:${4 + x * 42}px;top:${4 + y * 54}px;width:${w * 42 - 2}px;height:${h * 54 - 2}px"></i>`).join('')}</button>`).join('')}</div>
        <div class="sk-prev"><canvas id="skC" width="${W}" height="${H}"></canvas></div><p class="sk-note">Tap a square to add or change its photo.</p>
         <input class="sk-in" id="skCap" maxlength="200" placeholder="Add a caption…" />${songRow()}<input id="fOne" type="file" accept="image/*" hidden /></div>${bar()}`;
      bindTop(home);
      const cv = q('#skC'), g = cv.getContext('2d');
      const draw = () => { g.fillStyle = '#0d0d1c'; g.fillRect(0, 0, W, H);
        TPL[tpl].forEach(([x, y, w, h], i) => { const X = x * W + GAP / 2, Y = y * H + GAP / 2, CW = w * W - GAP, CH = h * H - GAP, im = pics[i];
          g.save(); g.beginPath(); g.roundRect ? g.roundRect(X, Y, CW, CH, 18) : g.rect(X, Y, CW, CH); g.clip();
          if (im) { const s = Math.max(CW / im.width, CH / im.height), dw = im.width * s, dh = im.height * s; g.drawImage(im, X + (CW - dw) / 2, Y + (CH - dh) / 2, dw, dh); }
          else { g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(X, Y, CW, CH); g.fillStyle = 'rgba(255,255,255,.55)'; g.font = '700 90px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('+', X + CW / 2, Y + CH / 2); }
          g.restore(); }); };
      files.forEach((f, i) => (busy = busy.then(() => loadImg(f).then((im) => { pics[i] = im; draw(); }).catch(() => {})))); draw();
      q('#skTp').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; tpl = b.dataset.t; q('#skTp').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); draw(); };
      let slot = 0; cv.onclick = (e) => { const r = cv.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
        slot = TPL[tpl].findIndex(([x, y, w, h]) => fx >= x && fx <= x + w && fy >= y && fy <= y + h); if (slot >= 0) q('#fOne').click(); };
      q('#fOne').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { pics[slot] = await loadImg(f); draw(); } catch (er) { PH.toast(er.message, 'error'); } };
      bindBar(async () => { if (pics.filter(Boolean).length < 2) throw new Error('Add at least 2 photos'); draw();
        const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.85)); if (!blob) throw new Error('Could not make the collage');
        await save({ kind: 'image', image_path: await upload(blob, 'layout.jpg', 'image/jpeg'), filter: 'none', caption: q('#skCap').value.trim() || null }); });
    }

    // ---------- voice ----------
    function voiceEd() {
      let rec = null, chunks = [], t0 = 0, timer = 0, blob = null, secs = 0, stream = null;
      ov.innerHTML = `${top('Voice status', home)}<div class="sk-body"><div class="sk-rec"><button class="sk-mic" id="skMic" type="button" aria-label="Record">🎙️</button><div class="sk-time" id="skTm">0:00</div><p class="sk-note" id="skHint" style="text-align:center">Tap the mic to start. Up to 30 seconds.</p><audio id="skAu" controls hidden style="width:100%"></audio></div></div>${bar()}`;
      bindTop(home); const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      const release = () => { clearInterval(timer); if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; };
      stop = () => { try { if (rec && rec.state === 'recording') rec.stop(); } catch (_) {} release(); };
      const finish = () => { release(); q('#skMic').classList.remove('rec'); q('#skMic').textContent = '🎙️'; if (!chunks.length) return; blob = new Blob(chunks, { type: (rec.mimeType || 'audio/webm').split(';')[0] }); const au = q('#skAu'); au.src = URL.createObjectURL(blob); au.hidden = false; q('#skHint').textContent = 'Tap the mic to record again, or send ➤'; };
      q('#skMic').onclick = async () => {
        if (rec && rec.state === 'recording') return rec.stop();
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (_) { return PH.toast('Allow microphone access to record', 'error'); }
        const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'], mt = types.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
        if (!window.MediaRecorder) { release(); return PH.toast('Voice recording is not supported on this browser', 'error'); }
        chunks = []; blob = null; q('#skAu').hidden = true; rec = new MediaRecorder(stream, mt ? { mimeType: mt } : undefined);
        rec.ondataavailable = (e) => e.data.size && chunks.push(e.data); rec.onstop = finish; rec.start(); t0 = Date.now();
        q('#skMic').classList.add('rec'); q('#skMic').textContent = '⏹'; q('#skHint').textContent = 'Recording… tap to stop';
        timer = setInterval(() => { secs = Math.round((Date.now() - t0) / 1000); q('#skTm').textContent = fmt(secs); if (secs >= 30) rec.stop(); }, 250);
      };
      bindBar(async () => { if (!blob) throw new Error('Record something first');
        const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
        await save({ kind: 'voice', audio_path: await upload(blob, `voice.${ext}`, blob.type), audio_name: 'Voice status', duration_s: Math.min(30, Math.max(1, secs)) }); });
    }

    // ---------- music link ----------
    function musicEd() {
      let info = null, title = '';
      ov.innerHTML = `${top('Music status', home)}<div class="sk-body"><p class="sk-note" style="font-size:13px;color:#fff">Choose your music app</p>${appPicker(false)}<div class="sk-lrow"><input class="sk-in" id="skLink" inputmode="url" placeholder="Paste the song link here" autocomplete="off" /></div><input class="sk-in" id="skTitle" maxlength="60" placeholder="Song title (shown on your status)" style="margin-top:8px" />
        <div id="skCard" style="display:grid;place-items:center"></div><input class="sk-in" id="skCap" maxlength="200" placeholder="Add a caption…" /></div>${bar()}`;
      bindTop(home); let tm = 0; q('.sk-lrow').appendChild(pasteBtn(q('#skLink')));
      q('#skLink').oninput = (e) => { clearTimeout(tm); tm = setTimeout(async () => { info = parseLink(e.target.value); title = ''; const c = q('#skCard');
        if (!info) { c.innerHTML = e.target.value.trim() ? '<p class="sk-note">That link is not supported. Share the song from Spotify, YouTube, YouTube Music, Apple Music, JioSaavn, Gaana, Wynk, Amazon Music or SoundCloud.</p>' : ''; return; }
        c.innerHTML = musicHtml({ link_url: info.url, link_title: '' }); title = await linkTitle(info); if (q('#skLink') && info) c.innerHTML = musicHtml({ link_url: info.url, link_title: title }); }, 450); };
      bindBar(async () => { if (!info) throw new Error('Paste a supported music link'); await save({ kind: 'music', link_url: info.url, link_provider: info.provider, link_title: (q('#skTitle').value.trim() || title || null), caption: q('#skCap').value.trim() || null }); });
    }

    home();
  }
  return { open, fontCss, bgCss, musicHtml, parseLink, appPicker, COLORS, FONTS };
})();
