/* Connects thirdbots.com to the Thirdbots Workspace (the admin panel).
 *
 * The workspace address comes from <meta name="thirdbots-workspace" content="https://...">.
 * This script:
 *   - shows the content published in the workspace: home page hero, services, which sections
 *     are shown and in what order, contact email, tagline, social links, SEO title and the
 *     policy pages (Home page, Settings, and Pages and policies in the workspace)
 *   - loads the workspace's track.js, which records visits and clicks for Analytics
 *   - gives the contact form window.thirdbots.sendLead(), which files a brief in Leads
 * The text already in the HTML is the fallback: if the workspace can't be reached, the site
 * still works as written. The last published content is kept in localStorage so repeat
 * visitors see it straight away.
 */
(() => {
  const meta = document.querySelector('meta[name="thirdbots-workspace"]');
  const WS = meta && meta.content ? meta.content.replace(/\/+$/, '') : '';
  const root = document.documentElement;
  const reveal = () => root.classList.remove('tb-wait');
  const api = {
    workspace: WS,
    async sendLead(lead) {
      if (!WS) return false;
      const r = await fetch(WS + '/api/public/lead', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(lead) });
      if (!r.ok) return false;
      if (window.thirdbotsTrack) window.thirdbotsTrack('form_submit', { label: 'Contact form' });
      return true;
    },
  };
  window.thirdbots = api;

  // Email links open a new Gmail message in the browser instead of the computer's mail app (Outlook).
  const gmailUrl = (href) => {
    const [to, q = ''] = href.replace(/^mailto:/i, '').split('?');
    const p = new URLSearchParams(q), u = new URLSearchParams({ view: 'cm', fs: '1', to: decodeURIComponent(to) });
    if (p.get('subject')) u.set('su', p.get('subject'));
    if (p.get('body')) u.set('body', p.get('body'));
    return 'https://mail.google.com/mail/?' + u.toString();
  };
  api.gmailUrl = gmailUrl;
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href^="mailto:"]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    window.open(gmailUrl(a.getAttribute('href')), '_blank', 'noopener');
  });
  if (!WS) { reveal(); return; }

  // Visits and clicks for the workspace's Analytics screen.
  const t = document.createElement('script');
  t.src = WS + '/track.js';
  t.defer = true;
  document.head.appendChild(t);

  const $ = (s, el = document) => el.querySelector(s);
  const HOME = !$('meta[name="thirdbots-page"]'); // other pages keep their own title, description and text
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const slug = (s) => String(s).toLowerCase().replace(/&[a-z]+;/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const PLAIN = '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="14"/></svg>';
  const ARROW = '<svg class="ar" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13L13 3M5 3h8v8"/></svg>';

  /* ---------- home page ---------- */

  // The line icon on each service card, and the page section it opens, kept for services that have one.
  const CARD = {};
  $$('.svs .sv').forEach((a) => { const h = $('h3', a); if (h) CARD[h.textContent.trim().toLowerCase()] = { icon: $('.tp > svg', a).outerHTML, href: a.getAttribute('href') }; });

  function setText(el, text) {
    if (!el || !text) return;
    // Keep any icon (like the arrow in a button) and replace only the words.
    const node = [...el.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    if (node) node.textContent = text + (el.children.length ? ' ' : '');
    else el.textContent = text;
  }

  function renderServices(list) {
    const box = $('.svs');
    if (!box || !list.length) return;
    box.innerHTML = list.map((s) => {
      const own = CARD[String(s.name).trim().toLowerCase()];
      const text = s.description ? `<p>${esc(s.description)}</p>` : '';
      return `<a class="sv" href="${own ? own.href : '#contact'}" data-svc="${esc(s.name)}"><div class="tp">${own ? own.icon : PLAIN}${ARROW}</div><div><h3>${esc(s.name)}</h3>${text}</div></a>`;
    }).join('');
    // The service list in the contact form offers them too.
    const sel = $('#fs');
    if (sel) list.forEach((s) => { if (![...sel.options].some((o) => o.value === s.name)) sel.add(new Option(s.name, s.name)); });
  }

  function applySections(sec) {
    if (!sec || !Array.isArray(sec.order)) return;
    const main = $('main');
    const firstPage = $('main > .view');
    // Sections the workspace doesn't list yet (like a new one) keep their place after the section they follow in the page.
    const order = sec.order.slice();
    const own = [...main.children].filter((el) => el.tagName === 'SECTION' && el.id && !el.classList.contains('view')).map((el) => el.id);
    own.forEach((id, i) => {
      if (order.includes(id)) return;
      const prev = own.slice(0, i).reverse().find((p) => order.includes(p));
      order.splice(prev ? order.indexOf(prev) + 1 : order.length, 0, id);
    });
    for (const id of order) {
      const el = document.getElementById(id);
      if (!el || id === 'hero' || el.parentElement !== main) continue;
      main.insertBefore(el, firstPage); // moves it to the end of the home page, in order
    }
    const hidden = sec.hidden || [];
    for (const id of ['services', 'approach', 'about', 'faq', 'contact']) {
      const el = document.getElementById(id);
      if (!el) continue;
      const off = hidden.includes(id);
      el.toggleAttribute('data-off', off);
      el.style.display = off ? 'none' : '';
      $$(`a[href="#${id}"]`).forEach((a) => { if (!a.closest('#' + id)) (a.closest('li') || a).style.display = off ? 'none' : '' });
    }
  }

  function applySettings(st) {
    if (!st) return;
    const email = st.contact && st.contact.email;
    if (email) {
      $$('a[href^="mailto:"]').forEach((a) => {
        const old = a.getAttribute('href').replace(/^mailto:/, '').split('?')[0];
        a.setAttribute('href', a.getAttribute('href').replace(old, email));
        if (a.textContent.trim() === old) a.textContent = email;
      });
      window.THIRDBOTS_EMAIL = email;
    }
    const tag = st.brand && st.brand.tagline;
    const foot = $('footer .fg p');
    if (tag && foot) foot.textContent = tag;
    const seo = st.seo || {};
    if (seo.title && HOME) document.title = seo.title;
    if (seo.description && HOME) $('meta[name=description]')?.setAttribute('content', seo.description);
    const so = st.social || {};
    const links = [['LinkedIn', so.linkedin], ['X', so.x], ['YouTube', so.youtube]].filter(([, u]) => u && /^https?:\/\//.test(u));
    const list = $$('footer h4').find((h) => h.textContent.trim() === 'Contact')?.nextElementSibling;
    if (list) {
      $$('li[data-social]', list).forEach((li) => li.remove());
      list.insertAdjacentHTML('beforeend', links.map(([n, u]) => `<li data-social><a href="${esc(u)}" target="_blank" rel="noopener">${n}</a></li>`).join(''));
    }
  }

  /* ---------- policy pages ---------- */

  // Policy text is written by the team in the workspace. Strip anything that could run code.
  function clean(html) {
    const t = document.createElement('template');
    t.innerHTML = html;
    $$('script,style,iframe,object,embed,link,meta,form', t.content).forEach((n) => n.remove());
    $$('*', t.content).forEach((n) => [...n.attributes].forEach((a) => {
      if (/^on/i.test(a.name) || (/^(href|src)$/i.test(a.name) && /^\s*javascript:/i.test(a.value))) n.removeAttribute(a.name);
    }));
    return t.content;
  }

  function renderPolicy(article, html) {
    if (!article || !html) return;
    // Section anchors keep the page's existing style: "p-who-we-are" on the home page, "who-we-are" on its own page.
    const first = $('h2[id]', article);
    const firstSlug = first ? slug(first.textContent) : '';
    const prefix = first && firstSlug && first.id.endsWith(firstSlug) ? first.id.slice(0, first.id.length - firstSlug.length) : '';
    const keep = { back: $('.back', article), kick: $('.kick', article), note: $('.note', article), form: $('form', article) };
    const body = clean(html);
    const h1 = $('h1', body);
    if (h1) h1.setAttribute('tabindex', '-1');
    const heads = $$('h2', body);
    heads.forEach((h) => { h.id = prefix + slug(h.textContent); });
    const intro = $('.intro', body) || h1;
    if (heads.length > 2 && intro) {
      const nav = document.createElement('nav');
      nav.className = 'toc';
      nav.setAttribute('aria-label', 'On this page');
      nav.innerHTML = heads.map((h) => `<a href="#${h.id}">${esc(h.textContent)}</a>`).join('');
      intro.after(nav);
    }
    // A form on the page (like the data deletion request) goes back after the first paragraph of the first section.
    if (keep.form && heads[0]) {
      let at = heads[0];
      while (at.nextElementSibling && at.nextElementSibling.tagName === 'P') at = at.nextElementSibling;
      at.after(keep.form);
    }
    article.replaceChildren(...[keep.back, keep.kick, body, keep.note].filter(Boolean));
  }

  function applyPages(pages) {
    if (!Array.isArray(pages)) return;
    for (const p of pages) {
      // On the home page each policy is a section with its slug as id; on its own page,
      // <meta name="thirdbots-page" content="privacy"> says which one it is.
      const own = $('meta[name="thirdbots-page"]');
      const article = own ? (own.content === p.slug ? $('main article.in') : null) : $(`section#${CSS.escape(p.slug)} > article.in`);
      if (article) renderPolicy(article, p.html);
    }
  }

  /* ---------- load ---------- */

  let last = '';
  function apply(site) {
    const json = JSON.stringify(site);
    if (json === last) return;
    last = json;
    try {
      const hero = (HOME && site.hero) || {};
      setText($('.hero .say'), hero.headline); // the big THIRDBOTS stays; the headline is the line under it
      setText($('.hero .lede'), hero.intro);
      setText($('.hero .cta a'), hero.cta);
      if (HOME && Array.isArray(site.services)) renderServices(site.services);
      if (HOME) applySections(site.sections);
      applySettings(site.settings);
      applyPages(site.pages);
      if (location.hash.length > 1) { const el = document.getElementById(decodeURIComponent(location.hash.slice(1))); if (el && !el.closest('.view')) el.scrollIntoView(); }
    } catch (e) {
      console.warn('Thirdbots: could not apply workspace content', e);
    }
  }

  try { const saved = localStorage.getItem('tb-site'); if (saved) apply(JSON.parse(saved)); } catch (_) {}
  // First-time visitors wait a moment for the published text, so they don't see it change.
  const giveUp = setTimeout(reveal, 1200);
  const ctrl = new AbortController();
  setTimeout(() => ctrl.abort(), 8000);
  fetch(WS + '/api/public/site', { signal: ctrl.signal, cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
    .then((site) => {
      apply(site);
      try { localStorage.setItem('tb-site', JSON.stringify(site)); } catch (_) {}
    })
    .catch(() => {})
    .finally(() => { clearTimeout(giveUp); reveal(); });
})();
