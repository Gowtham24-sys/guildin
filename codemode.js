/* ============================================================
   codemode.js  -  Guildin "Code mode" (opened from the Tests page)
   1) the student adds code: a PHOTO (handwritten or typed) or TYPES / PASTES it here
   2) AI checks it (it does not run it): corrected code with the fixed lines in green + a short message for every error
   3) optional: AI writes the algorithm and the flowchart
   4) when leaving, the student must choose Yes / No to save (also asked again on the next app start if they left in between)
   ============================================================ */
(function () {
  'use strict';
  const PH = window.PH;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LANGS = ['Auto', 'C', 'C++', 'Java', 'Python', 'JavaScript', 'C#', 'PHP', 'SQL'];
  const ICON = {
    code: '<path d="M8 8l-5 4 5 4M16 8l5 4-5 4M14 5l-4 14"/>', saved: '<path d="M6 3h12v18l-6-4-6 4z"/>', trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    algo: '<path d="M5 6h8M5 12h14M5 18h10M3 6h.01M3 12h.01M3 18h.01"/>', flow: '<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-4h12v4"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>', down: '<path d="M12 4v12M6 12l6 6 6-6M5 21h14"/>'
  };
  const ic = (n, s) => `<svg viewBox="0 0 24 24" width="${s || 22}" height="${s || 22}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n] || ''}</svg>`;

  let ov = null, st = null, pushed = false, cur = 'start';       // st = { src, language, original[], corrected[], changed[], errors[], note, algorithm, flow, saved }
  const store = () => { try { if (st && !st.saved) localStorage.setItem(PH.CODE_KEY, JSON.stringify(st)); } catch (_) {} };
  const $ = (s) => ov.querySelector(s);

  // ---------- which corrected lines changed, and the exact characters that were fixed (shown in red inside the green line) ----------
  function lcsPairs(A, B) {
    const n = A.length, m = B.length, dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const pairs = []; let i = 0, j = 0;
    while (i < n && j < m) { if (A[i] === B[j]) { pairs.push([i, j]); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
    return pairs;
  }
  function charMarks(a, b) {                       // ranges [start, end) in b that are not in a
    const keep = new Set(lcsPairs([...a], [...b]).map((p) => p[1])), out = []; let st = -1;
    for (let k = 0; k <= b.length; k++) { const bad = k < b.length && !keep.has(k); if (bad && st < 0) st = k; if (!bad && st >= 0) { out.push([st, k]); st = -1; } }
    return out;
  }
  function analyze(orig, corr) {
    const norm = (l) => l.replace(/\s+/g, ' ').trim(), pairs = lcsPairs(orig.map(norm), corr.map(norm)), changed = [], marks = {};
    let pi = 0, i0 = 0, j0 = 0;
    const gap = (i1, j1) => {
      const n = i1 - i0, m = j1 - j0;
      for (let k = 0; k < m; k++) {
        const line = j0 + k; changed.push(line + 1);
        if (k < n) { const mk = charMarks(orig[i0 + k], corr[line]); if (mk.length) marks[line + 1] = mk; }
        else { const t = corr[line], st = t.length - t.trimStart().length; if (t.trim()) marks[line + 1] = [[st, t.length]]; }   // a new line: all of it
      }
    };
    for (const [i, j] of pairs) { gap(i, j); i0 = i + 1; j0 = j + 1; }
    gap(orig.length, corr.length);
    return { changed, marks };
  }

  // ---------- photo: smaller file, clearer ink, blur check ----------
  async function prepImage(file) {
    const bmp = await (window.createImageBitmap ? createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null) : null) || await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
    const W0 = bmp.width, H0 = bmp.height; let sc = Math.min(1, 1600 / Math.max(W0, H0));
    const draw = (scale) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W0 * scale)); c.height = Math.max(1, Math.round(H0 * scale)); const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, c.width, c.height); return { c, g }; };
    let { c, g } = draw(sc);
    // grey + stretch the contrast so pencil / pen strokes are clearer
    const img = g.getImageData(0, 0, c.width, c.height), d = img.data, hist = new Uint32Array(256);
    for (let k = 0; k < d.length; k += 4) { const y = (d[k] * 299 + d[k + 1] * 587 + d[k + 2] * 114) / 1000 | 0; d[k] = y; hist[y]++; }
    const tot = c.width * c.height; let lo = 0, hi = 255, acc = 0; for (; lo < 255; lo++) { acc += hist[lo]; if (acc > tot * 0.01) break; } acc = 0; for (; hi > 0; hi--) { acc += hist[hi]; if (acc > tot * 0.01) break; }
    const span = Math.max(40, hi - lo);
    for (let k = 0; k < d.length; k += 4) { const v = Math.max(0, Math.min(255, ((d[k] - lo) * 255) / span)); d[k] = d[k + 1] = d[k + 2] = v; }
    g.putImageData(img, 0, 0);
    // blur: variance of a Laplacian on a small copy
    const sm = document.createElement('canvas'); const ss = 480 / Math.max(c.width, c.height); sm.width = Math.round(c.width * Math.min(1, ss)); sm.height = Math.round(c.height * Math.min(1, ss));
    const sg = sm.getContext('2d', { willReadFrequently: true }); sg.drawImage(c, 0, 0, sm.width, sm.height); const sd = sg.getImageData(0, 0, sm.width, sm.height).data; let sum = 0, sum2 = 0, cnt = 0;
    for (let y = 1; y < sm.height - 1; y++) for (let x = 1; x < sm.width - 1; x++) { const p = (y * sm.width + x) * 4, l = 4 * sd[p] - sd[p - 4] - sd[p + 4] - sd[p - sm.width * 4] - sd[p + sm.width * 4]; sum += l; sum2 += l * l; cnt++; }
    const variance = cnt ? sum2 / cnt - (sum / cnt) ** 2 : 0;
    // as small as possible, but still readable (target about 230 KB)
    const toBlob = (cv, q) => new Promise((r) => cv.toBlob(r, 'image/jpeg', q));
    let blob = null;
    for (let round = 0; round < 4; round++) {
      for (const q of [0.82, 0.7, 0.58, 0.46]) { blob = await toBlob(c, q); if (blob.size <= 230 * 1024) break; }
      if (blob.size <= 230 * 1024) break; sc *= 0.82; ({ c, g } = draw(sc));
      const im2 = g.getImageData(0, 0, c.width, c.height), d2 = im2.data; for (let k = 0; k < d2.length; k += 4) { const y = (d2[k] * 299 + d2[k + 1] * 587 + d2[k + 2] * 114) / 1000; const v = Math.max(0, Math.min(255, ((y - lo) * 255) / span)); d2[k] = d2[k + 1] = d2[k + 2] = v; } g.putImageData(im2, 0, 0);
    }
    const b64 = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(blob); });
    return { b64, kb: Math.round(blob.size / 1024), blurry: variance < 40 };
  }

  // ---------- AI ----------
  async function ask(body) {
    const { data, error } = await PH.db.functions.invoke('analyze-code', { body });
    if (error) { let msg = error.message; try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch (_) {} throw new Error(/non-2xx/i.test(msg) ? 'The AI is busy right now. Please try again in a minute.' : msg); }
    if (!data || !data.ok) throw new Error((data && data.error) || 'The AI did not answer. Please try again.');
    return data.result;
  }
  function busy(msg) {
    const b = document.createElement('div'); b.className = 'cm-busy'; b.innerHTML = `<div class="sp"></div><p>${esc(msg)}</p>`; ov.appendChild(b); return () => b.remove();
  }

  // ---------- flowchart drawing (standard symbols: oval, rectangle, parallelogram, diamond) ----------
  function flowSvg(flow) {
    const isYes = (l) => /^(yes|true|y)$/i.test((l || '').trim());
    const nodes = flow.nodes.map((n) => ({ ...n })), byId = {}; nodes.forEach((n) => (byId[n.id] = n));
    const out = {}; nodes.forEach((n) => (out[n.id] = [])); flow.edges.forEach((e, i) => out[e.from].push({ ...e, i })); Object.values(out).forEach((l) => l.sort((a, b) => isYes(b.label) - isYes(a.label)));
    const start = nodes.find((n) => n.type === 'start') || nodes[0], state = {}, back = new Set();
    const dfs = (u) => { state[u] = 1; for (const e of out[u]) { if (state[e.to] === 1) back.add(e.i); else if (!state[e.to]) dfs(e.to); } state[u] = 2; };
    dfs(start.id); nodes.forEach((n) => { if (!state[n.id]) dfs(n.id); });
    const indeg = {}; nodes.forEach((n) => (indeg[n.id] = 0)); flow.edges.forEach((e, i) => { if (!back.has(i)) indeg[e.to]++; });
    const rank = {}, q = nodes.filter((n) => indeg[n.id] === 0).map((n) => n.id); q.forEach((id) => (rank[id] = 0));
    while (q.length) { const u = q.shift(); for (const e of out[u]) { if (back.has(e.i)) continue; rank[e.to] = Math.max(rank[e.to] || 0, rank[u] + 1); if (--indeg[e.to] === 0) q.push(e.to); } }
    nodes.forEach((n) => { if (rank[n.id] == null) rank[n.id] = 0; });
    const col = {}, occ = {}; const place = (id, c) => { const r = rank[id]; occ[r] = occ[r] || new Set(); while (occ[r].has(c)) c++; occ[r].add(c); col[id] = c; };
    place(start.id, 0);
    [...nodes].sort((a, b) => rank[a.id] - rank[b.id]).forEach((n) => { if (col[n.id] == null) place(n.id, 0); out[n.id].filter((e) => !back.has(e.i)).forEach((e, k) => { if (col[e.to] == null) place(e.to, col[n.id] + k); }); });
    const wrap = (t, n) => { const words = String(t).split(/\s+/); const lines = []; let cur = ''; for (const w of words) { if ((cur + ' ' + w).trim().length > n && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); } if (cur) lines.push(cur); return lines.slice(0, 5); };
    nodes.forEach((n) => { const lim = n.type === 'decision' ? 15 : n.type === 'start' || n.type === 'end' ? 14 : 21; n.lines = wrap(n.text || ' ', lim);
      n.w = n.type === 'decision' ? 196 : n.type === 'io' ? 196 : n.type === 'process' ? 180 : 140; n.h = n.type === 'decision' ? Math.max(80, 40 + n.lines.length * 18) : Math.max(n.type === 'start' || n.type === 'end' ? 44 : 50, 24 + n.lines.length * 17); });
    const nBack = back.size, COLW = 236, GAP = 58, X0 = 34 + nBack * 26, maxRank = Math.max(...Object.values(rank)), maxCol = Math.max(...Object.values(col));
    const rankH = []; for (let r = 0; r <= maxRank; r++) rankH[r] = Math.max(0, ...nodes.filter((n) => rank[n.id] === r).map((n) => n.h)); const top = []; let y = 28; for (let r = 0; r <= maxRank; r++) { top[r] = y; y += rankH[r] + GAP; }
    nodes.forEach((n) => { n.cx = X0 + col[n.id] * COLW + COLW / 2; n.cy = top[rank[n.id]] + rankH[rank[n.id]] / 2; });
    const lanesRight = flow.edges.filter((e, i) => !back.has(i) && rank[e.to] - rank[e.from] > 1).length; const W = X0 + (maxCol + 1) * COLW + lanesRight * 24 + 40, H = y + 10;
    const B = (n) => [n.cx, n.cy + n.h / 2], T = (n) => [n.cx, n.cy - n.h / 2], R = (n) => [n.cx + n.w / 2, n.cy], L = (n) => [n.cx - n.w / 2, n.cy];
    let paths = '', labels = '', backK = 0, longK = 0;
    flow.edges.forEach((e, i) => {
      const u = byId[e.from], v = byId[e.to]; let d = '', lab = [0, 0];
      if (back.has(i)) { const lane = X0 - 22 - backK * 26; backK++; const s = u.type === 'decision' ? L(u) : B(u);
        d = u.type === 'decision' ? `M${s[0]} ${s[1]} L${lane} ${s[1]} L${lane} ${v.cy} L${L(v)[0]} ${v.cy}` : `M${s[0]} ${s[1]} L${s[0]} ${s[1] + 16} L${lane} ${s[1] + 16} L${lane} ${v.cy} L${L(v)[0]} ${v.cy}`; lab = [s[0] - 24, s[1] + (u.type === 'decision' ? -6 : 12)]; }
      else {
        const rd = rank[v.id] - rank[u.id], lo = Math.min(col[u.id], col[v.id]), hi = Math.max(col[u.id], col[v.id]);
        const blocked = rd > 1 && nodes.some((w) => rank[w.id] > rank[u.id] && rank[w.id] < rank[v.id] && col[w.id] >= lo && col[w.id] <= hi);
        if (blocked) { const lane = X0 + (maxCol + 1) * COLW + 14 + longK * 24; longK++; const s = u.type === 'decision' ? R(u) : B(u), ty = T(v)[1] - 20;
          d = u.type === 'decision' ? `M${s[0]} ${s[1]} L${lane} ${s[1]} L${lane} ${ty} L${v.cx} ${ty} L${T(v)[0]} ${T(v)[1]}` : `M${s[0]} ${s[1]} L${s[0]} ${s[1] + 16} L${lane} ${s[1] + 16} L${lane} ${ty} L${v.cx} ${ty} L${T(v)[0]} ${T(v)[1]}`; lab = [s[0] + 6, s[1] - 6]; }
        else if (col[v.id] === col[u.id]) { const s = B(u), t = T(v); d = `M${s[0]} ${s[1]} L${t[0]} ${t[1]}`; lab = [s[0] + 6, s[1] + 15]; }
        else if (u.type === 'decision') { const s = col[v.id] > col[u.id] ? R(u) : L(u), t = T(v); d = `M${s[0]} ${s[1]} L${t[0]} ${s[1]} L${t[0]} ${t[1]}`; lab = [s[0] + (col[v.id] > col[u.id] ? 6 : -26), s[1] - 7]; }
        else { const s = B(u), t = T(v), mid = (s[1] + t[1]) / 2; d = `M${s[0]} ${s[1]} L${s[0]} ${mid} L${t[0]} ${mid} L${t[0]} ${t[1]}`; lab = [s[0] + 6, s[1] + 15]; }
      }
      paths += `<path d="${d}" fill="none" stroke="#222" stroke-width="1.6" marker-end="url(#ah)"/>`;
      if (e.label) labels += `<text x="${lab[0]}" y="${lab[1]}" font-size="12" font-weight="700" fill="#b4232a">${esc(e.label)}</text>`;
    });
    const shape = (n) => { const x = n.cx, y0 = n.cy, w = n.w, h = n.h, st = 'stroke="#222" stroke-width="1.6"';
      if (n.type === 'start' || n.type === 'end') return `<rect x="${x - w / 2}" y="${y0 - h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="#e3f6ea" ${st}/>`;
      if (n.type === 'io') return `<polygon points="${x - w / 2 + 20},${y0 - h / 2} ${x + w / 2},${y0 - h / 2} ${x + w / 2 - 20},${y0 + h / 2} ${x - w / 2},${y0 + h / 2}" fill="#f1e7ff" ${st}/>`;
      if (n.type === 'decision') return `<polygon points="${x},${y0 - h / 2} ${x + w / 2},${y0} ${x},${y0 + h / 2} ${x - w / 2},${y0}" fill="#fff1d6" ${st}/>`;
      return `<rect x="${x - w / 2}" y="${y0 - h / 2}" width="${w}" height="${h}" rx="3" fill="#e8eeff" ${st}/>`; };
    const txt = (n) => { const lh = 16, y1 = n.cy - ((n.lines.length - 1) * lh) / 2 + 5; return `<text text-anchor="middle" font-size="13" fill="#111" font-family="system-ui,Segoe UI,sans-serif">${n.lines.map((l, k) => `<tspan x="${n.cx}" y="${y1 + k * lh}">${esc(l)}</tspan>`).join('')}</text>`; };
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui,Segoe UI,sans-serif"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#222"/></marker></defs><rect width="${W}" height="${H}" fill="#fff"/>${paths}${nodes.map((n) => shape(n) + txt(n)).join('')}${labels}</svg>`;
  }
  async function svgToPng(svg) {
    const w = +svg.match(/width="(\d+)"/)[1], h = +svg.match(/height="(\d+)"/)[1], img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
    const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return new Promise((r) => c.toBlob(r, 'image/png'));
  }

  // ---------- screens ----------
  const mark = (l, mk) => { if (!mk || !mk.length) return esc(l) || '&nbsp;'; let o = '', p = 0; mk.forEach(([a, b]) => { o += esc(l.slice(p, a)) + '<mark class="er">' + esc(l.slice(a, b)) + '</mark>'; p = b; }); return o + esc(l.slice(p)); };
  const rows = (lines, changed, bad, marks) => lines.map((l, i) => `<div class="cl ${changed && changed.has(i + 1) ? 'ch' : ''} ${bad && bad.has(i + 1) ? 'bd' : ''}"><i>${i + 1}</i><code>${marks && changed && changed.has(i + 1) ? mark(l, marks[i + 1]) : esc(l) || '&nbsp;'}</code></div>`).join('');
  function title(t) { $('#cmTitle').textContent = t; }

  function viewStart() {
    cur = 'start'; title('Code mode'); $('#cmBody').innerHTML = `
      <p class="cm-sub">AI checks your code (it does not run it), fixes the mistakes and explains each one. Choose how to add your code.</p>
      <button class="cm-opt" id="oPhoto" type="button"><span class="ico">${PH.ICON('camera', 26)}</span><div><b>Upload a photo</b><small>Handwritten or typed code</small></div></button>
      <button class="cm-opt" id="oType" type="button"><span class="ico">${ic('code', 26)}</span><div><b>Type or paste code</b><small>Use your laptop or phone keyboard</small></div></button>
      <h3 class="cm-h">Saved code</h3><div id="cmList"><p class="muted small">Loading…</p></div>
`;
    $('#oType').onclick = () => viewEditor();
    $('#oPhoto').onclick = () => {
      const sh = PH.sheet(`<h2 class="hrow">${PH.ICON('camera', 22)} Add a photo</h2><p class="muted small" style="margin:4px 0 12px">Keep the whole code in the photo, in good light, and hold the phone steady.</p>
        <div class="tgrid"><button data-a="cam" type="button"><span>${PH.ICON('camera', 28)}</span>Take photo</button><label><input type="file" accept="image/*" id="fGal"><span>${PH.ICON('gallery', 28)}</span>Gallery</label></div>`);
      sh.el.querySelector('[data-a="cam"]').onclick = async () => { sh.close(); const b = await camShot(); if (b) fromPhoto(b); else PH.toast('The camera could not start. Please use Gallery.', 'info'); };
      const gi = sh.el.querySelector('#fGal');
      gi.onclick = () => PH.markResume('tests.html', 'codemode');            // if the phone closes the app while the gallery is open, we come back here
      gi.onchange = () => { try { localStorage.removeItem('ph_resume'); } catch (_) {} const f = gi.files[0]; sh.close(); if (f) fromPhoto(f); };
    };
    PH.rpc('code_list').then((a) => {
      const box = $('#cmList'); if (!box) return;
      box.innerHTML = a && a.length ? a.map((x) => `<div class="cm-sv" data-id="${x.id}"><div class="grow"><b>${esc(x.title)}</b><small>${new Date(x.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · ${x.errors} errors${x.has_algorithm ? ' · algorithm' : ''}${x.has_flowchart ? ' · flowchart' : ''}</small></div><button class="cm-ib" data-del="${x.id}" aria-label="Delete">${ic('trash', 18)}</button></div>`).join('') : '<p class="muted small">Nothing saved yet.</p>';
      box.onclick = (e) => { const d = e.target.closest('[data-del]'); if (d) { if (confirm('Delete this saved code?')) PH.rpc('code_delete', { p_id: +d.dataset.del }).then(viewStart).catch((er) => PH.toast(er.message, 'error')); return; }
        const r = e.target.closest('[data-id]'); if (r) PH.rpc('code_get', { p_id: +r.dataset.id }).then((c) => { st = { src: c.source, language: c.language || '', original: c.original.split('\n'), corrected: c.corrected.split('\n'), errors: c.errors || [], note: '', algorithm: c.algorithm, flow: c.flowchart, saved: c.id }; st.changed = analyze(st.original, st.corrected).changed; viewResult(); }).catch((er) => PH.toast(er.message, 'error')); };
    }).catch(() => { const box = $('#cmList'); if (box) box.innerHTML = '<p class="muted small">Saved code needs the latest backend update.</p>'; });
  }

  function viewEditor() {
    cur = 'editor'; title('Type or paste code'); let draft = ''; try { draft = localStorage.getItem('ph_code_draft') || ''; } catch (_) {}
    $('#cmBody').innerHTML = `
      <div class="cm-lang"><label for="cmLang">Language</label><select id="cmLang">${LANGS.map((l) => `<option>${l}</option>`).join('')}</select></div>
      <div class="cm-ed"><div class="cm-ln" id="cmLn">1</div><textarea id="cmTx" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" placeholder="Type or paste your code here">${esc(draft)}</textarea></div>
      <p class="cm-hint">On a laptop press <b>Ctrl + Enter</b> to check. On a phone tap the button.</p>
      <button class="btn" id="cmGo" type="button">Check my code</button>`;
    const tx = $('#cmTx'), ln = $('#cmLn');
    const upd = () => { const n = tx.value.split('\n').length; ln.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n'); try { localStorage.setItem('ph_code_draft', tx.value); } catch (_) {} };
    tx.oninput = upd; tx.onscroll = () => { ln.scrollTop = tx.scrollTop; }; upd();
    tx.onkeydown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); go(); return; }
      if (e.key === 'Tab') { e.preventDefault(); const s = tx.selectionStart; tx.setRangeText('    ', s, tx.selectionEnd, 'end'); upd(); return; }
      if (e.key === 'Enter' && !e.shiftKey) { const v = tx.value, s = tx.selectionStart, lineStart = v.lastIndexOf('\n', s - 1) + 1, cur = v.slice(lineStart, s), ind = (cur.match(/^\s*/) || [''])[0] + (/[{:(\[]\s*$/.test(cur) ? '    ' : ''); e.preventDefault(); tx.setRangeText('\n' + ind, s, tx.selectionEnd, 'end'); upd(); }
    };
    const go = () => { const code = tx.value; if (code.trim().length < 5) return PH.toast('Type or paste your code first', 'error'); fromText(code, $('#cmLang').value); };
    $('#cmGo').onclick = go; setTimeout(() => tx.focus(), 150);
  }

  async function camShot() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return null;
    let facing = 'environment', stream = null;
    const start = async (v) => { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }); v.srcObject = stream; await v.play().catch(() => {}); };
    const c = document.createElement('div'); c.className = 'cm-cam';
    c.innerHTML = `<video playsinline muted autoplay></video><div class="cb"><button type="button" id="cX" aria-label="Close">${PH.ICON('x', 24)}</button><button type="button" id="cS" class="shut" aria-label="Take photo"></button><button type="button" id="cF" aria-label="Switch camera">${PH.ICON('rotate', 24)}</button></div>`;
    document.body.appendChild(c); const v = c.querySelector('video');
    try { await start(v); } catch (e) { c.remove(); return null; }
    return new Promise((res) => {
      const end = (b) => { if (stream) stream.getTracks().forEach((t) => t.stop()); c.remove(); res(b); };
      c.querySelector('#cX').onclick = () => end(null);
      c.querySelector('#cF').onclick = async () => { facing = facing === 'environment' ? 'user' : 'environment'; try { await start(v); } catch (_) { PH.toast('Could not switch the camera', 'error'); } };
      c.querySelector('#cS').onclick = () => { const w = v.videoWidth || 1280, h = v.videoHeight || 720, cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(v, 0, 0, w, h); cv.toBlob((b) => end(b), 'image/jpeg', 0.92); };
    });
  }
  async function fromText(code, lang) {
    const done = busy('Checking your code…');
    try { const r = await ask({ task: 'check', code_text: code, language: lang }); done(); accept(r, 'text', code.split('\n')); }
    catch (e) { done(); PH.toast(e.message, 'error'); }
  }
  async function fromPhoto(file) {
    const cropped = await PH.cropEditor(file, { title: 'Crop to your code' }); if (!cropped) return;
    let done = busy('Preparing your photo…'), p;
    try { p = await prepImage(cropped); } catch (e) { done(); return PH.toast('Could not open that photo. Try another one.', 'error'); }
    done();
    if (p.blurry) { const go = await new Promise((res) => { const s = PH.sheet(`<h2>This photo looks blurry</h2><p class="muted" style="margin:6px 0 14px;line-height:1.45">The AI reads best from a sharp photo with good light. Retake it if you can.</p><div class="stack"><button class="btn" id="rt" type="button">Retake photo</button><button class="btn ghost" id="ua" type="button">Use this photo anyway</button></div>`); s.el.querySelector('#rt').onclick = () => { s.close(); res(false); }; s.el.querySelector('#ua').onclick = () => { s.close(); res(true); }; }); if (!go) return $('#oPhoto') && $('#oPhoto').click(); }
    done = busy('Reading your code…');
    try { const r = await ask({ task: 'check', image: p.b64 }); done(); accept(r, 'photo'); }
    catch (e) { done(); PH.toast(e.message, 'error'); }
  }
  function accept(r, src, originalLines) {
    if (!r.readable) { const s = PH.sheet(`<h2>Please upload a clearer photo</h2><p class="muted" style="margin:6px 0 14px;line-height:1.45">${esc(r.reason || 'The code could not be read.')}</p><button class="btn" type="button" id="ok">OK</button>`); s.el.querySelector('#ok').onclick = () => s.close(); return; }
    const original = originalLines || r.original;
    st = { src, language: r.language || '', original, corrected: r.corrected, errors: r.errors || [], note: r.note || '', algorithm: null, flow: null, saved: null }; st.changed = analyze(st.original, st.corrected).changed;
    if (src === 'text') { try { localStorage.removeItem('ph_code_draft'); } catch (_) {} }
    store(); viewResult();
  }

  function viewResult() {
    cur = 'result'; title(st.saved ? 'Saved code' : 'Result'); const AN = analyze(st.original, st.corrected), changed = new Set(AN.changed), bad = new Set(st.errors.map((e) => e.line)), n = st.errors.length;
    $('#cmBody').innerHTML = `
      <div class="cm-badges"><span>${esc(st.language || 'Code')}</span><span class="${n ? 'er' : 'ok'}">${n ? n + (n === 1 ? ' error' : ' errors') : 'No errors'}</span></div>
      <h3 class="cm-h">${n ? 'Corrected code' : 'Your code'}</h3>
      <div class="cm-code">${rows(st.corrected, changed, null, AN.marks)}</div>
      ${n ? '<div class="cm-leg"><span class="gd"></span> Green line = corrected &nbsp;·&nbsp; <span class="rd">red</span> = the exact fix</div>' : '<div class="cm-leg ok">No errors found. Your code looks correct.</div>'}
      <details class="cm-orig"><summary>Show my original code</summary><div class="cm-code">${rows(st.original, null, bad)}</div></details>
      ${st.note ? `<p class="cm-note">${esc(st.note)}</p>` : ''}
      ${n ? `<h3 class="cm-h">Errors found</h3>${st.errors.map((e) => `<div class="cm-err"><div class="r1"><span class="ln">Line ${e.line}</span><b>${esc(e.type)}</b></div><p><em>Why:</em> ${esc(e.why)}</p><p><em>Fix:</em> ${esc(e.fix)}</p></div>`).join('')}` : ''}
      <div class="cm-act"><button class="btn ghost small" id="gAlgo" type="button">${ic('algo', 18)} ${st.algorithm ? 'Regenerate' : 'Generate'} algorithm</button><button class="btn small" id="gFlow" type="button">${ic('flow', 18)} ${st.flow ? 'Regenerate' : 'Generate'} flowchart</button></div>
      <div id="cmAlgo"></div><div id="cmFlow"></div>`;
    $('#gAlgo').onclick = () => gen('algorithm'); $('#gFlow').onclick = () => gen('flowchart'); drawAlgo(); drawFlow(); $('#cmBody').scrollTop = 0;
  }
  function drawAlgo() {
    const box = $('#cmAlgo'); if (!box) return; if (!st.algorithm) { box.innerHTML = ''; return; }
    const steps = st.algorithm.steps || [];
    box.innerHTML = `<div class="cm-card"><div class="row between"><h3 class="cm-h" style="margin:0">Algorithm</h3><button class="cm-ib" id="cpAlgo" aria-label="Copy">${ic('copy', 18)}</button></div><p class="muted small" style="margin:2px 0 8px">${esc(st.algorithm.title || '')}</p><ol class="cm-steps">${steps.map((s, i) => `<li><b>Step ${i + 1}:</b> ${esc(String(s).replace(/^step\s*\d+\s*[:.\-]\s*/i, ''))}</li>`).join('')}</ol></div>`;
    $('#cpAlgo').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(steps.map((s, i) => `Step ${i + 1}: ${String(s).replace(/^step\s*\d+\s*[:.\-]\s*/i, '')}`).join('\n')).then(() => PH.toast('Copied', 'success')); };
  }
  function drawFlow() {
    const box = $('#cmFlow'); if (!box) return; if (!st.flow) { box.innerHTML = ''; return; }
    let svg; try { svg = flowSvg(st.flow); } catch (e) { box.innerHTML = '<p class="muted small">Could not draw this flowchart. Tap Regenerate.</p>'; return; }
    box.innerHTML = `<div class="cm-card"><div class="row between"><h3 class="cm-h" style="margin:0">Flowchart</h3><button class="cm-ib" id="dlFlow" aria-label="Save image">${ic('down', 18)}</button></div><div class="cm-flow">${svg}</div></div>`;
    $('#dlFlow').onclick = async () => { try { const b = await svgToPng(svg), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'flowchart.png'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); } catch (_) { PH.toast('Could not save the image', 'error'); } };
  }
  async function gen(task) {
    const done = busy(task === 'algorithm' ? 'Writing the algorithm…' : 'Drawing the flowchart…');
    try { const r = await ask({ task, code: st.corrected, language: st.language }); done(); if (task === 'algorithm') st.algorithm = r; else st.flow = r; store(); viewResultKeep(task); }
    catch (e) { done(); PH.toast(e.message, 'error'); }
  }
  function viewResultKeep(task) { const y = $('#cmBody').scrollTop; viewResult(); const el = $(task === 'algorithm' ? '#cmAlgo' : '#cmFlow'); if (el && el.firstChild) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); else $('#cmBody').scrollTop = y; }

  // ---------- leaving: ask to save (Yes / No), only when there is something worth saving ----------
  async function leaveResult() {
    if (st && !st.saved && ((st.errors && st.errors.length) || st.algorithm || st.flow)) await PH.askSaveCode(st);   // must choose Yes or No
    try { localStorage.removeItem(PH.CODE_KEY); } catch (_) {}
    st = null; viewStart();
  }
  async function onBack() { if (!ov) return; if (cur === 'result') await leaveResult(); else if (cur === 'editor') viewStart(); else closeAll(); }
  function closeAll() { window.removeEventListener('popstate', onPop); if (pushed) { pushed = false; try { history.back(); } catch (_) {} } if (ov) ov.remove(); ov = null; st = null; }
  function onPop() { pushed = false; if (!ov) return; if (cur === 'start') { closeAll(); return; } try { history.pushState({ cm: 1 }, ''); pushed = true; } catch (_) {} onBack(); }

  function open() {
    if (ov) return;
    const css = document.getElementById('cmCss') || Object.assign(document.createElement('style'), { id: 'cmCss', textContent: CSS }); if (!css.parentNode) document.head.appendChild(css);
    ov = document.createElement('div'); ov.className = 'cm';
    ov.innerHTML = `<div class="cm-top"><button class="cm-ib" id="cmBack" aria-label="Back">${PH.ARROW}</button><b id="cmTitle">Code mode</b><span style="width:40px"></span></div><div class="cm-body" id="cmBody"></div>`;
    document.body.appendChild(ov); $('#cmBack').onclick = onBack;
    try { history.pushState({ cm: 1 }, ''); pushed = true; } catch (_) {} window.addEventListener('popstate', onPop);
    viewStart();
  }
  PH.codeMode = { open };

  const CSS = `
  .cm { position: fixed; inset: 0; z-index: 900; background: var(--bg); display: flex; flex-direction: column; animation: cmIn .22s ease; }
  @keyframes cmIn { from { transform: translateY(14px); opacity: 0; } }
  .cm-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: max(10px, env(safe-area-inset-top)) 12px 8px; border-bottom: 1px solid var(--line); } .cm-top b { font-size: 18px; }
  .cm-ib { width: 40px; height: 40px; border-radius: 12px; border: 1px solid var(--line); background: var(--card); color: var(--text); display: grid; place-items: center; cursor: pointer; padding: 0; flex: none; }
  .cm-body { flex: 1; overflow-y: auto; padding: 14px 14px calc(30px + env(safe-area-inset-bottom)); overscroll-behavior: contain; }
  .cm-sub { color: var(--muted); line-height: 1.45; margin-bottom: 14px; }
  .cm-opt { width: 100%; display: flex; align-items: center; gap: 14px; text-align: left; font: inherit; color: var(--text); padding: 16px; margin-bottom: 12px; border-radius: 20px; border: 1px solid var(--line); background: var(--card); cursor: pointer; }
  .cm-opt:active { transform: scale(.985); } .cm-opt .ico { width: 52px; height: 52px; border-radius: 16px; display: grid; place-items: center; background: linear-gradient(135deg, var(--accent), var(--accent2)); color: #fff; flex: none; } .cm-opt b { display: block; font-size: 16.5px; } .cm-opt small { color: var(--muted); font-size: 13px; }
  .cm-h { font-size: 15px; font-weight: 800; margin: 18px 0 8px; } .cm-sv { display: flex; align-items: center; gap: 10px; padding: 12px; margin-bottom: 8px; border: 1px solid var(--line); border-radius: 16px; background: var(--card); cursor: pointer; } .cm-sv b { display: block; font-size: 14.5px; } .cm-sv small { color: var(--muted); font-size: 12px; }
  .cm-lang { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; } .cm-lang label { color: var(--muted); font-size: 13px; font-weight: 700; } .cm-lang select { flex: 1; background: var(--card); color: var(--text); border: 1px solid var(--line); border-radius: 12px; padding: 10px; font: inherit; }
  .cm-ed { display: flex; border: 1px solid var(--line); border-radius: 16px; background: #0d0d1c; overflow: hidden; height: min(52vh, 460px); }
  .cm-ln, .cm-ed textarea { font: 13.5px/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; padding: 12px 8px; } .cm-ln { width: 38px; text-align: right; color: #5b5f8a; background: #0a0a16; white-space: pre; overflow: hidden; user-select: none; flex: none; }
  .cm-ed textarea { flex: 1; min-width: 0; border: 0; outline: 0; resize: none; background: transparent; color: #e8e8ff; white-space: pre; overflow: auto; tab-size: 4; }
  .cm-hint { color: var(--muted); font-size: 12.5px; margin: 8px 2px 12px; }
  .cm-badges { display: flex; gap: 8px; } .cm-badges span { padding: 5px 12px; border-radius: 99px; background: var(--card); border: 1px solid var(--line); font-size: 12.5px; font-weight: 800; } .cm-badges .er { color: #ff8a8a; border-color: rgba(255,93,115,.4); } .cm-badges .ok { color: #5de1a0; border-color: rgba(47,210,127,.4); }
  .cm-code { border: 1px solid var(--line); border-radius: 14px; background: #0d0d1c; overflow-x: auto; padding: 8px 0; font: 13px/1.6 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
  .cl { display: flex; min-width: max-content; } .cl i { width: 38px; text-align: right; padding-right: 10px; color: #5b5f8a; font-style: normal; flex: none; user-select: none; } .cl code { color: #e8e8ff; white-space: pre; padding-right: 14px; font: inherit; }
  .cl.ch { background: rgba(47,210,127,.2); box-shadow: inset 3px 0 0 #2fd27f; } .cl.ch code { color: #c9ffe3; } .cl code mark.er { background: rgba(255,80,80,.38); color: #ffd0d0; font-weight: 800; border-radius: 3px; padding: 0 1px; box-shadow: 0 1px 0 #ff5d73; } .cm-leg .rd { color: #ff8a8a; font-weight: 800; } .cl.bd { background: rgba(255,93,115,.16); box-shadow: inset 3px 0 0 #ff5d73; }
  .cm-leg { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--muted); margin: 8px 2px; } .cm-leg .gd { width: 14px; height: 14px; border-radius: 4px; background: rgba(47,210,127,.4); border-left: 3px solid #2fd27f; } .cm-leg.ok { color: #5de1a0; font-weight: 700; }
  .cm-orig { margin: 10px 0; } .cm-orig summary { cursor: pointer; font-weight: 700; color: var(--muted); padding: 6px 2px; } .cm-note { color: var(--muted); font-size: 13px; margin: 8px 2px; font-style: italic; }
  .cm-err { border: 1px solid var(--line); background: var(--card); border-radius: 16px; padding: 12px 14px; margin-bottom: 10px; } .cm-err .r1 { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; } .cm-err .ln { background: rgba(255,93,115,.18); color: #ff9aa6; border-radius: 8px; padding: 2px 9px; font-weight: 800; font-size: 12.5px; }
  .cm-err p { font-size: 13.5px; line-height: 1.45; margin-top: 3px; } .cm-err em { font-style: normal; color: var(--muted); font-weight: 700; }
  .cm-act { display: flex; justify-content: flex-end; gap: 10px; margin: 18px 0 6px; flex-wrap: wrap; } .cm-act .btn { width: auto; display: inline-flex; align-items: center; gap: 8px; }
  .cm-card { border: 1px solid var(--line); background: var(--card); border-radius: 18px; padding: 14px; margin-top: 14px; } .cm-steps { padding-left: 4px; list-style: none; display: grid; gap: 7px; } .cm-steps li { font-size: 14px; line-height: 1.45; }
  .cm-flow { margin-top: 10px; overflow: auto; border-radius: 12px; background: #fff; max-height: 70vh; } .cm-flow svg { display: block; }
  .tgrid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
  .tgrid > button, .tgrid > label { display: grid; justify-items: center; align-content: center; gap: 8px; min-height: 96px; padding: 14px 6px 12px; border-radius: 18px; border: 1px solid var(--line); background: var(--card); color: var(--text); font: inherit; font-weight: 800; font-size: 13.5px; cursor: pointer; position: relative; }
  .tgrid > button:active, .tgrid > label:active { transform: scale(.97); }
  .tgrid button span svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .tgrid label { display: grid; justify-items: center; gap: 6px; padding: 14px 6px 12px; border-radius: 16px; border: 1px solid var(--line); background: var(--card); font-weight: 700; font-size: 13px; cursor: pointer; position: relative; color: var(--text); }
  .tgrid label input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; }
  .tgrid label span svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .cm-cam { position: fixed; inset: 0; z-index: 9500; background: #000; display: flex; flex-direction: column; } .cm-cam video { flex: 1; min-height: 0; width: 100%; object-fit: contain; background: #000; }
  .cm-cam .cb { display: flex; justify-content: space-around; align-items: center; padding: 18px 10px calc(22px + env(safe-area-inset-bottom)); background: rgba(0,0,0,.7); } .cm-cam .cb button { width: 52px; height: 52px; border-radius: 50%; border: 0; background: rgba(255,255,255,.15); color: #fff; display: grid; place-items: center; cursor: pointer; } .cm-cam .cb button svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; } .cm-cam .cb .shut { width: 70px; height: 70px; background: #fff; border: 5px solid rgba(255,255,255,.5); background-clip: padding-box; }
  .cm-busy { position: absolute; inset: 0; z-index: 5; background: rgba(8,8,18,.82); display: grid; place-content: center; justify-items: center; gap: 14px; color: var(--text); font-weight: 700; } .cm-busy .sp { width: 46px; height: 46px; border-radius: 50%; border: 4px solid rgba(255,255,255,.15); border-top-color: var(--accent2); animation: cmSp .9s linear infinite; } @keyframes cmSp { to { transform: rotate(360deg); } }
  .cm-fab { position: fixed; left: 16px; bottom: calc(var(--nav-h) + 18px + env(safe-area-inset-bottom)); z-index: 40; display: inline-flex; align-items: center; gap: 8px; padding: 13px 18px; border-radius: 18px; border: 1px solid rgba(255,255,255,.28); background: linear-gradient(135deg, #8d939d, #656b75); color: #fff; font: inherit; font-weight: 800; cursor: pointer; box-shadow: 0 10px 24px -10px rgba(0,0,0,.7); }
  `;
  // the "Code mode" button, bottom left of the Tests page
  function mountButton() {
    if (document.getElementById('codeBtn')) return;
    const css = Object.assign(document.createElement('style'), { id: 'cmCss', textContent: CSS }); document.head.appendChild(css);
    const b = document.createElement('button'); b.id = 'codeBtn'; b.type = 'button'; b.className = 'cm-fab'; b.innerHTML = `${ic('code', 20)} Code mode`; b.onclick = open; document.body.appendChild(b);
  }
  const autoOpen = () => { try { if (new URLSearchParams(location.search).get('open') === 'codemode') { history.replaceState(null, '', location.pathname); open(); } } catch (_) {} };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { mountButton(); autoOpen(); }); else { mountButton(); autoOpen(); }
})();
