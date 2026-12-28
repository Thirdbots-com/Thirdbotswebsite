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
      const d = await r.json().catch(() => ({}));
      if (r.status === 422 && d.field === 'email') return { bad: d.error }; // the address can't receive email
      if (!r.ok) return false;
      if (window.thirdbotsTrack) window.thirdbotsTrack('form_submit', { label: 'Contact form' });
      return { confirm: d.confirm || '' }; // set when a 6-digit code was emailed to the visitor
    },
    // Both answer with '' when it worked, or with what went wrong.
    async code(what, body) {
      try {
        const r = await fetch(WS + '/api/public/' + what, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        return r.ok ? '' : (await r.json()).error || 'Something went wrong.';
      } catch { return 'We couldn’t connect. Please try again.'; }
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
  const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];
  const ARROW = '<svg class="ar" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8h10M8.5 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /* ---------- home page ---------- */

  // The hand-made picture at the top of each service card, kept for services that have one.
  const ART = {};
  $$('.svs .sv').forEach((a) => { const h = $('h3', a); const art = $('.art', a); if (h && art) ART[h.textContent.trim().toLowerCase()] = art.outerHTML; });

  function setText(el, text) {
    if (!el || !text) return;
    // Keep any icon (like the arrow in a button) and replace only the words.
    const node = [...el.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    if (node) node.textContent = text + (el.children.length ? ' ' : '');
    else el.textContent = text;
  }

  function renderServices(list) {
    const box = $('.svs');
    if (!box || !Array.isArray(list)) return;
    box.innerHTML = list.map((s, i) => {
      const art = ART[String(s.name).trim().toLowerCase()] || `<div class="art ${i % 2 ? 'p2' : 'p1'} gen" aria-hidden="true"><span>${esc(s.name)}</span></div>`;
      const points = (s.bullets || []).filter(Boolean);
      return `<article class="sv">${art}<div class="body">
        <div class="tt"><h3>${esc(s.name)}</h3>${s.tag ? `<span class="tag${/soon|waitlist/i.test(s.tag) ? ' dk' : ''}">${esc(s.tag)}</span>` : ''}</div>
        ${s.description ? `<p class="lede">${esc(s.description)}</p>` : ''}
        ${points.length ? `<ul>${points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
        <div class="bt"><a class="btn b-ink" href="#contact" data-svc="${esc(s.name)}">${esc(s.cta_label || 'Ask about ' + s.name)} ${ARROW}</a></div>
      </div></article>`;
    }).join('');
    box.classList.toggle('one', list.length === 1);
    // An odd last card (the third of three) spans the row, picture beside text.
    const cards = box.querySelectorAll('.sv');
    if (cards.length > 1 && cards.length % 2) cards[cards.length - 1].classList.add('wide');
    const lede = $('#services .head .lede');
    if (lede && /^Use one or (both|more)\./.test(lede.textContent)) lede.textContent = lede.textContent.replace(/^Use one or (both|more)\./, list.length === 2 ? 'Use one or both.' : 'Use one or more.');
    const h = $('#h-sv');
    if (h && /services?\./i.test(h.textContent)) h.textContent = list.length === 1 ? 'One service. One standard.' : `${WORDS[list.length] || 'Our'} services. One standard.`;

    // The "What do you need?" choices in the contact form follow the services.
    const chips = $('#form input[name=svc]')?.closest('.chips');
    if (chips && list.length) {
      const opts = list.map((s) => s.name);
      if (list.length > 1) opts.push(list.length === 2 ? 'Both' : 'More than one');
      chips.innerHTML = opts.map((o, i) => `<label><input type="radio" name="svc" value="${esc(o)}"${i ? '' : ' checked'}><span>${esc(o)}</span></label>`).join('');
    }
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
    const foot = $('footer p');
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
      setText($('.hero h1'), hero.headline);
      if (hero.headline && window.tbSplit) window.tbSplit($('.hero h1'));
      setText($('.hero .lede'), hero.intro);
      setText($('.hero .cta .btn'), hero.cta);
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
