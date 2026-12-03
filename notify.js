/* Guildin notifications + unread badges.  Load on any page:  <script src="notify.js" defer></script>
   - asks (politely, at most once every 3 days) to allow phone notifications and saves the device with push_save_subscription
   - fills badges: any element with data-badge="chat" | "games" | "game:<key>" | "tests" gets the unread number (hidden at 0)
   Needs core.js (PH). The VAPID public key goes in config.js:  VAPID_PUBLIC_KEY: '...'  (without it only badges work). */
(function () {
  const cfg = window.PEERHUB || {}, KEY = 'ph_push_ask';
  let counts = null, timer = null;

  const b64 = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4), r = (s + p).replace(/-/g, '+').replace(/_/g, '/'), raw = atob(r); return Uint8Array.from([...raw].map((c) => c.charCodeAt(0))); };
  const ab64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  // ---------- badges ----------
  function paint() {
    if (!counts) return;
    document.querySelectorAll('[data-badge]').forEach((el) => {
      const k = el.dataset.badge; let n = 0;
      if (k.startsWith('game:')) n = +((counts.per_game || {})[k.slice(5)] || 0); else n = +(counts[k] || 0);
      el.textContent = n > 99 ? '99+' : n ? String(n) : ''; el.classList.toggle('on', n > 0);
    });
    try { const t = (+counts.chat || 0) + (+counts.games || 0) + (+counts.tests || 0); if (navigator.setAppBadge) (t ? navigator.setAppBadge(t) : navigator.clearAppBadge()).catch(() => {}); } catch (_) {}
  }
  async function refresh() {
    if (document.hidden || !window.PH || !PH.db) return;
    try { counts = await PH.rpc('my_unread_counts'); paint(); PH.rpc('chat_delivered_ping').catch(() => {}); } catch (_) {}
  }
  function loop() { clearInterval(timer); timer = setInterval(refresh, 90000); }   // paused automatically while hidden (refresh() returns early)

  // ---------- push subscription ----------
  async function subscribe() {
    const pub = cfg.VAPID_PUBLIC_KEY;
    if (!pub) { console.info('Guildin: add VAPID_PUBLIC_KEY to config.js to turn on phone notifications.'); return false; }
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
    try {
      const reg = await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(pub) });
      const j = sub.toJSON(), k = j.keys || {};
      await PH.rpc('push_save_subscription', { p_endpoint: sub.endpoint, p_p256dh: k.p256dh || ab64(sub.getKey('p256dh')), p_auth: k.auth || ab64(sub.getKey('auth')), p_ua: navigator.userAgent.slice(0, 190) });
      return true;
    } catch (e) { console.info('Guildin push:', e.message); return false; }
  }
  function ask() {
    const s = PH.sheet(`<h2>🔔 Turn on notifications?</h2><p class="muted small" style="margin:6px 0 14px;line-height:1.5">Get a phone alert for new messages, game requests, new tests and notices from your CR — even when the app is closed. You can switch it off any time in your phone settings.</p>
      <div class="stack"><button class="btn" id="npOn">Turn on</button><button class="btn ghost" id="npNo">Not now</button></div>`);
    s.el.querySelector('#npNo').onclick = () => s.close();
    s.el.querySelector('#npOn').onclick = async () => {
      s.close();
      let p = 'denied'; try { p = await Notification.requestPermission(); } catch (_) {}
      if (p === 'granted') { const ok = await subscribe(); PH.toast(ok ? 'Notifications are on ✓' : 'Notifications allowed, but setup is not finished yet', ok ? 'success' : 'info'); }
    };
  }
  async function setupPush() {
    try { if (localStorage.getItem('ph_notif_off') === '1') return; } catch (_) {}
    if (!('Notification' in window) || !('serviceWorker' in navigator)) return;
    if (Notification.permission === 'granted') { subscribe(); return; }
    if (Notification.permission !== 'default' || !cfg.VAPID_PUBLIC_KEY) return;
    let last = 0; try { last = +localStorage.getItem(KEY) || 0; } catch (_) {}
    if (Date.now() - last < 3 * 86400000) return;
    try { localStorage.setItem(KEY, String(Date.now())); } catch (_) {}
    setTimeout(ask, 2500);
  }

  async function init() {
    if (!window.PH || !PH.db) return;
    const { data: { session } } = await PH.db.auth.getSession(); if (!session) return;
    refresh(); loop(); setupPush();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  }

  window.PHNotify = { init, refresh, paint: () => paint(), subscribe,
    // tell the server a chat was read (chat.html already does this itself with chat_mark_read; this is the same call)
    markChatRead: (groupId, peerId, lastId) => PH.rpc('chat_mark_read', { p_group: groupId, p_peer: peerId || null, p_last: lastId || 0 }).then(refresh).catch(() => {}) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(init, 300)); else setTimeout(init, 300);
})();
