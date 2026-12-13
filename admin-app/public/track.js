/* Thirdbots website tracking. Add to the public site:
 *   <script src="https://<workspace-domain>/track.js" defer></script>
 * Sends page views and clicks on links and buttons to the workspace's Analytics.
 * No cookies: a random id lives in sessionStorage for one visit only.
 * Forms with data-thirdbots-lead are also sent to Leads (fields: name, email, company, service, timing, message). */
(() => {
  const me = document.currentScript;
  const base = new URL(me ? me.src : location.href).origin;
  let sid;
  try { sid = sessionStorage.getItem('tb-sid') || (sessionStorage.setItem('tb-sid', crypto.randomUUID()), sessionStorage.getItem('tb-sid')) } catch (_) { sid = Math.random().toString(36).slice(2) }
  const device = innerWidth < 768 ? 'mobile' : innerWidth < 1100 && matchMedia('(pointer:coarse)').matches ? 'tablet' : 'desktop';
  const path = () => location.pathname + location.hash;
  const send = (event, extra) => {
    const body = JSON.stringify({ event, path: path().slice(0, 300), session_id: sid, device, referrer: document.referrer || undefined, ...extra });
    if (navigator.sendBeacon && event !== 'form_submit') navigator.sendBeacon(base + '/api/public/track', new Blob([body], { type: 'text/plain' }));
    else fetch(base + '/api/public/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
  };
  // Other scripts on the site can record events too, e.g. thirdbotsTrack('form_submit', { label: 'Contact form' }).
  window.thirdbotsTrack = send;
  send('pageview');
  // A hash that opens a page inside the site (an element with class "view", like #privacy) counts as a page view;
  // jumping to a section of the same page (#services) does not.
  addEventListener('hashchange', () => {
    let el = null;
    try { el = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1))) } catch (_) {}
    if (el && el.classList.contains('view')) send('pageview');
  });
  document.addEventListener('click', e => {
    const el = e.target.closest('a,button');
    if (!el) return;
    const label = (el.getAttribute('data-track') || el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (label) send('click', { label });
  }, true);
  document.addEventListener('submit', async e => {
    const f = e.target.closest('form[data-thirdbots-lead]');
    if (!f) return;
    e.preventDefault();
    const data = Object.fromEntries(new FormData(f));
    const btn = f.querySelector('[type=submit]');
    if (btn) btn.disabled = true;
    try {
      const r = await fetch(base + '/api/public/lead', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Could not send');
      send('form_submit', { label: f.getAttribute('data-thirdbots-lead') || 'Contact form' });
      f.dispatchEvent(new CustomEvent('thirdbots:sent', { bubbles: true }));
    } catch (err) {
      f.dispatchEvent(new CustomEvent('thirdbots:error', { bubbles: true, detail: String(err.message || err) }));
    } finally {
      if (btn) btn.disabled = false;
    }
  });
})();
