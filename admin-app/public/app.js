/* Thirdbots workspace: the screens. Data comes from /api/v1 (Neon), Claude from /api/claude. */
/* The assistant's name, as the server wrote it into the page. */
const AI = document.getElementById('cp')?.getAttribute('aria-label') || 'Claude';
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const I = n => `<svg class="ic"><use href="#i-${n}"/></svg>`;
const MK = `<svg class="mark" viewBox="0 0 3803 1527" aria-hidden="true"><use href="#tb-m" x="-492" y="-499" width="4792" height="2560"/></svg>`;
const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), 2600) };

/* ---------- server calls ---------- */
async function api(method, path, body) {
  const r = await fetch('/api/v1/' + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 401) { location.assign('/sign-in'); throw new Error('Signed out') }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Could not save. Check your connection and try again.');
  return data;
}
const fail = e => { console.error(e); toast(e.message || 'Something went wrong') };
/* Debounced saves, keyed, so typing doesn't send a request per keystroke. flush() sends one now. */
const pending = new Map();
function later(key, fn, ms = 700) { clearTimeout(pending.get(key)?.t); const job = { fn, t: setTimeout(() => flush(key), ms) }; pending.set(key, job) }
/* Saves that are running, so Publish can wait for one that started a moment ago. */
const running = new Map();
async function flush(key) {
  const job = pending.get(key);
  if (job) {
    clearTimeout(job.t); pending.delete(key);
    const run = Promise.resolve(running.get(key)).then(() => job.fn()).catch(fail);
    running.set(key, run);
    run.finally(() => { if (running.get(key) === run) running.delete(key) });
  }
  await running.get(key);
}
addEventListener('beforeunload', e => { if (pending.size) { [...pending.keys()].forEach(flush); e.preventDefault() } });

/* ---------- state ---------- */
let S = null, PEOPLE = {}, PJ = {}, ME = null, loadedAt = 0;
const COLORS = ['#5a6b4e', '#a0603a', '#3d5a99', '#7a4f7a', '#2f6f6a', '#8a6d2f', '#6b4e3d', '#4e5a6b'];
const initials = s => (s || '?').replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
const firstName = m => (m?.name || m?.email || '').split(/[\s@]/)[0];
function index() {
  ME = S.me; PEOPLE = {};
  S.team.forEach((m, i) => { PEOPLE[m.id] = { name: m.id === ME.id ? (m.name || 'You') : (m.name || m.email.split('@')[0]), color: m.id === ME.id ? '#141413' : COLORS[i % COLORS.length], title: m.title || '', ini: initials(m.name || m.email), email: m.email, role: m.role, active: m.active, signed: m.signed_up } });
  PJ = {}; S.projects.forEach(p => PJ[p.id] = [p.name, p.color]);
}
const canEdit = () => ME.role === 'admin' || ME.role === 'editor';
const isAdmin = () => ME.role === 'admin';
async function refresh(render = true) {
  S = await api('GET', 'state'); index(); loadedAt = Date.now(); meCard(); counts();
  if (render && !$('#peek').classList.contains('on')) go();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - loadedAt > 60000 && !pending.size) refresh().catch(() => {}) });

const av = k => { const p = PEOPLE[k]; return p ? `<span class="av" style="background:${p.color}" title="${esc(p.name)}">${esc(p.ini)}</span>` : `<span class="av" style="background:#c9c5bd" title="Unassigned">–</span>` };
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dd = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d) };
const fmt = s => { if (!s) return ''; const d = new Date(s + 'T00:00'); const diff = Math.round((d - new Date(new Date().toDateString())) / 864e5); return diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) };
const ago = t => { const s = (Date.now() - new Date(t)) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago'; if (s < 86400) return Math.round(s / 3600) + ' h ago'; if (s < 172800) return 'yesterday'; return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) };
const ST = [['backlog', 'Backlog'], ['todo', 'To do'], ['prog', 'In progress'], ['review', 'In review'], ['done', 'Done']];
const stName = k => (ST.find(s => s[0] === k) || [, k])[1];
const empty = (title, text) => `<div class="empty"><b>${title}</b>${text}</div>`;

/* ---------- router ---------- */
const T = { home: 'My day', inbox: 'Inbox', analytics: 'Analytics', homepage: 'Home page', pages: 'Pages and policies', leads: 'Leads', settings: 'Settings', tasks: 'Tasks', projects: 'Projects', docs: 'Docs', team: 'Team' };
const GRP = { analytics: 'Website', homepage: 'Website', pages: 'Website', leads: 'Website', settings: 'Website', tasks: 'Team', projects: 'Team', docs: 'Team', team: 'Team' };
let ui = { range: 30, view: 'board', mine: false, pj: '', pol: 'privacy', set: 'brand' };
function go() {
  const [r, arg] = (location.hash.slice(1) || 'home').split('/'); const k = T[r] ? r : 'home';
  $$('.nv[href]').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + k));
  $('#crumb').innerHTML = (GRP[k] ? `<span>${GRP[k]}</span><span>/</span>` : '') + `<b>${T[k]}</b>`;
  $('#view').innerHTML = R[k](); (A[k] || (() => {}))();
  $('#mn').scrollTop = 0; $('#app').classList.remove('nav'); counts();
  if (k === 'tasks' && arg) openTask(+arg);
}
function counts() {
  if (!S) return;
  $('#taskct').textContent = S.tasks.filter(t => t.s !== 'done' && t.a === ME.id).length || '';
  $('#leadct').textContent = S.leads.filter(l => l.st === 'New').length || '';
  const dot = $('.dotn'); if (dot) dot.style.display = S.inbox.some(n => !n.read_at) ? '' : 'none';
}
function meCard() {
  const p = PEOPLE[ME.id];
  $('#me').innerHTML = `<span class="av lg" style="background:#141413">${esc(p.ini)}</span><span><b>${esc(ME.name || ME.email.split('@')[0])}</b><small>${ME.role[0].toUpperCase() + ME.role.slice(1)}</small></span>`;
}
const R = {}, A = {};

/* ---------- My day ---------- */
R.home = () => {
  const open = S.tasks.filter(t => t.s !== 'done');
  const mine = open.filter(t => t.a === ME.id), due = open.filter(t => t.d && t.d <= dd(0)), rev = open.filter(t => t.s === 'review'), nl = S.leads.filter(l => l.st === 'New');
  const h = new Date().getHours(), greet = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const myCk = S.checkins.find(c => c.member_id === ME.id);
  const others = S.team.filter(m => m.active && m.id !== ME.id);
  const brief = [
    due.length ? `${due.length} task${due.length > 1 ? 's are' : ' is'} due today or overdue, ${due.filter(t => t.a === ME.id).length} of them yours.` : 'Nothing is due today or overdue.',
    rev.length ? `${rev.length} waiting for review: ${rev.slice(0, 3).map(t => `<a data-task="${t.id}">${esc(t.t)}</a>`).join('; ')}.` : 'Nothing is waiting for review.',
    nl.length ? `${nl.length} new lead${nl.length > 1 ? 's' : ''} from the website: ${nl.slice(0, 3).map(l => esc(l.c || l.n)).join(', ')}.` : 'No new leads.',
  ];
  return `<div class="ph"><div><h1>${greet}, ${esc(firstName(ME))}.</h1><p>${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div><button class="btn ink" id="hnew">${I('plus')}New task</button></div>
  <div class="stack">
  <div class="brief"><span class="av lg claudeav">${I('spark')}</span><div><h3>Today at a glance</h3><ul>${brief.map(b => `<li>${b}</li>`).join('')}</ul>
   <div class="row"><button class="btn sm" data-ask="What's pending for the team today? Flag anything overdue.">Ask ${AI} what's pending</button>${nl.length ? `<button class="btn sm" data-ask="Draft short replies to the new leads for me to send.">Draft lead replies</button>` : ''}<a class="btn sm" href="#analytics">Open analytics</a></div></div></div>
  <div class="g21">
   <div class="card"><div class="hd"><h3>My tasks</h3><a class="btn ghost sm" href="#tasks">View all</a></div><div>${mine.map(trow).join('') || empty('Nothing assigned to you.', 'New tasks for you will show up here.')}</div></div>
   <div class="stack">
    <div class="card"><div class="hd"><h3>Daily check-in</h3><span class="muted small">Shared with the team</span></div><div class="bd"><label class="f">What are you working on today?<textarea id="ck" placeholder="One line is enough">${esc(myCk?.body || '')}</textarea></label><div style="margin-top:10px;display:flex;justify-content:flex-end"><button class="btn sm ink" id="cksave">${myCk ? 'Update check-in' : 'Post check-in'}</button></div></div></div>
    <div class="card"><div class="hd"><h3>Team today</h3></div>${others.map(m => { const ck = S.checkins.find(c => c.member_id === m.id); const t = open.find(x => x.a === m.id && x.s === 'prog'); return `<div class="li">${av(m.id)}<span class="t"><b>${esc(PEOPLE[m.id].name)}</b><small>${esc(ck ? ck.body : t ? t.t : m.signed_up ? 'No check-in yet' : 'Invited, not signed in yet')}</small></span></div>` }).join('') || empty('Just you so far.', `<a href="#settings" data-acc>Invite your team</a>`)}</div>
   </div>
  </div>
  <div class="card"><div class="hd"><h3>Recent activity</h3></div>${S.activity.map(actRow).join('') || empty('No activity yet.', 'Changes the team makes will show up here.')}</div></div>`
};
function actRow(a) {
  const d = a.detail || {}; const what = d.title || d.name || d.email || '';
  const who = a.by_claude ? `<b>${AI}</b> for ${esc(PEOPLE[a.actor_id]?.name || 'someone')}` : a.actor_id ? `<b>${esc(PEOPLE[a.actor_id]?.name || 'Someone')}</b>` : '<b>Website</b>';
  const ent = a.entity === 'task' && a.entity_id ? `TB-${a.entity_id}` : a.entity;
  const extra = a.entity === 'task' && d.status && (d.changed || []).includes('s') ? ` to ${stName(d.status)}` : '';
  return `<div class="li act">${a.by_claude ? `<span class="av claudeav">${I('spark')}</span>` : a.actor_id ? av(a.actor_id) : `<span class="av" style="background:#949089">${I('user')}</span>`}<span class="t">${who} ${esc(a.action)} ${esc(ent)}${what ? ` “${esc(what)}”` : ''}${extra}<small>${ago(a.created_at)}</small></span></div>`;
}
const trow = t => `<button class="li" type="button" data-task="${t.id}"><span class="st ${t.s}"></span><span class="t"><b>${esc(t.t)}</b><small>TB-${t.id}${PJ[t.pj] ? ' · ' + esc(PJ[t.pj][0]) : ''}</small></span><span class="pr p${t.p}"><i></i><i></i><i></i></span><span class="due ${t.d && t.d < dd(0) && t.s !== 'done' ? 'late' : ''}">${fmt(t.d)}</span>${av(t.a)}</button>`;
A.home = () => {
  $('#hnew').onclick = () => newTask('todo');
  $('#cksave').onclick = async () => { const v = $('#ck').value.trim(); if (!v) return toast('Write a line first'); try { await api('POST', 'checkins', { body: v }); const c = S.checkins.find(c => c.member_id === ME.id); c ? c.body = v : S.checkins.push({ member_id: ME.id, body: v }); toast('Check-in shared with the team'); $('#cksave').textContent = 'Update check-in' } catch (e) { fail(e) } };
};

/* ---------- Inbox ---------- */
const KIND = { mention: ['info', 'Comment'], review: ['', 'Review'], assigned: ['', 'Assigned'], overdue: ['bad', 'Overdue'], lead: ['ok', 'Lead'], system: ['', 'Update'] };
R.inbox = () => `<div class="ph"><div><h1>Inbox</h1><p>Assignments, reviews, comments and new leads.</p></div>${S.inbox.some(n => !n.read_at) ? '<button class="btn" id="readall">Mark all read</button>' : ''}</div>
<div class="card">${S.inbox.map(n => `<div class="li" style="${n.read_at ? 'opacity:.6' : ''}"><span class="av" style="background:#949089">${I(n.kind === 'lead' ? 'user' : 'bell')}</span><span class="t"><b>${esc(n.title)}</b><small>${ago(n.created_at)}</small></span><span class="chip ${KIND[n.kind]?.[0] || ''}">${KIND[n.kind]?.[1] || ''}</span>${n.link ? `<a class="btn sm" href="${esc(n.link)}">Open</a>` : ''}</div>`).join('') || empty('All caught up.', 'When someone assigns you a task or a lead comes in, it shows up here.')}</div>`;
A.inbox = () => { const b = $('#readall'); if (b) b.onclick = async () => { try { await api('POST', 'inbox/read'); S.inbox.forEach(n => n.read_at = n.read_at || new Date().toISOString()); go() } catch (e) { fail(e) } } };

/* ---------- Analytics ---------- */
const AN = {};
R.analytics = () => `<div class="ph"><div><h1>Analytics</h1><p>Who visits thirdbots.com and what they click.</p></div><div class="seg" id="rg">${[7, 30, 90].map(n => `<button class="${ui.range === n ? 'on' : ''}" data-r="${n}">${n} days</button>`).join('')}</div></div><div id="anv"><p class="muted">Loading…</p></div>`;
A.analytics = async () => {
  $$('#rg button').forEach(b => b.onclick = () => { ui.range = +b.dataset.r; go() });
  const n = ui.range;
  try { if (!AN[n] || Date.now() - AN[n].at > 60000) AN[n] = { at: Date.now(), d: await api('GET', 'analytics?days=' + n) } } catch (e) { $('#anv').innerHTML = `<div class="err-banner">${esc(e.message)}</div>`; return }
  if (ui.range !== n || !$('#anv')) return;
  const a = AN[n].d, t = a.totals, p = a.previous;
  const pct = (x, y) => !y ? '' : `${x >= y ? '+' : ''}${Math.round((x - y) / y * 100)}% vs previous ${n} days`;
  const bars = (rows, color) => { const mx = Math.max(1, ...rows.map(r => r.n)), tot = rows.reduce((s, r) => s + r.n, 0) || 1; return rows.map(r => `<div class="bl"><span>${esc(r.k[0].toUpperCase() + r.k.slice(1))}</span><span class="tr"><i style="width:${r.n / mx * 100}%${color ? ';background:' + color : ''}"></i></span><b>${Math.round(r.n / tot * 100)}%</b></div>`).join('') };
  if (!t.views) {
    $('#anv').innerHTML = `<div class="card bd"><h3 style="margin-bottom:8px">No visits recorded yet</h3><p class="muted" style="margin-bottom:12px">Numbers appear here once thirdbots.com sends page views and clicks to this workspace. Add this line to the website, just before &lt;/body&gt;, and list the website's address in PUBLIC_SITE_ORIGINS on the server.</p><pre style="white-space:pre-wrap;font-size:12.5px;background:var(--side);padding:12px;border-radius:8px">&lt;script src="${esc(location.origin)}/track.js" defer&gt;&lt;/script&gt;</pre></div>`;
    return;
  }
  $('#anv').innerHTML = `<div class="stack"><div class="kp">
   <div class="card kpi"><span>Visitors</span><b>${t.visitors.toLocaleString()}</b><small class="${t.visitors >= p.visitors ? 'up' : 'muted'}">${pct(t.visitors, p.visitors)}</small></div>
   <div class="card kpi"><span>Page views</span><b>${t.views.toLocaleString()}</b><small class="muted">${(t.views / Math.max(1, t.visitors)).toFixed(1)} per visitor</small></div>
   <div class="card kpi"><span>Button clicks</span><b>${t.clicks.toLocaleString()}</b><small class="${t.clicks >= p.clicks ? 'up' : 'muted'}">${pct(t.clicks, p.clicks)}</small></div>
   <div class="card kpi"><span>Briefs sent</span><b>${t.briefs}</b><small class="muted">${(t.briefs / Math.max(1, t.visitors) * 100).toFixed(1)}% of visitors</small></div></div>
  <div class="card"><div class="hd"><h3>Visitors and clicks</h3><div class="legend"><span><i></i>Visitors</span><span><i class="b"></i>Clicks</span></div></div><div class="bd"><div class="chart" id="chart"></div></div></div>
  <div class="g2"><div class="card"><div class="hd"><h3>Most clicked</h3></div><table><thead><tr><th>Button or link</th><th>Page</th><th class="n">Clicks</th></tr></thead><tbody>${a.clicks.map(c => `<tr><td>${esc(c.label || '(no label)')}</td><td class="muted">${esc(c.path)}</td><td class="n">${c.n}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">No clicks yet.</td></tr>'}</tbody></table></div>
   <div class="card"><div class="hd"><h3>Where visitors come from</h3></div><div class="bd barc">${bars(a.sources)}</div></div></div>
  <div class="g2"><div class="card"><div class="hd"><h3>Top pages</h3></div><table><thead><tr><th>Page</th><th class="n">Views</th></tr></thead><tbody>${a.pages.map(r => `<tr><td>${esc(r.k)}</td><td class="n">${r.n}</td></tr>`).join('')}</tbody></table></div>
   <div class="card"><div class="hd"><h3>Devices and countries</h3></div><div class="bd barc">${bars(a.devices)}<div style="height:6px"></div>${bars(a.countries, '#c9b8a6')}</div></div></div></div>`;
  drawChart(a.series);
};
function drawChart(d) {
  const el = $('#chart'); if (!el || d.length < 2) return; const W = el.clientWidth || 800, H = 240, p = { l: 36, r: 8, t: 10, b: 24 };
  const raw = Math.max(4, ...d.map(x => Math.max(x.v, x.c))) * 1.1 / 4, p10 = 10 ** Math.floor(Math.log10(raw)), stp = p10 * (raw / p10 <= 1 ? 1 : raw / p10 <= 2 ? 2 : raw / p10 <= 5 ? 5 : 10), mx = stp * 4, x = i => p.l + i * (W - p.l - p.r) / (d.length - 1), y = v => H - p.b - v / mx * (H - p.t - p.b);
  const line = k => d.map((o, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(o[k]).toFixed(1)}`).join('');
  const ticks = [0, 1, 2, 3, 4].map(i => Math.round(stp * i));
  const lab = i => new Date(d[i].day + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const step = Math.ceil(d.length / 7);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Line chart of daily visitors and clicks over the last ${d.length} days">
  ${ticks.map(t => `<line x1="${p.l}" x2="${W - p.r}" y1="${y(t)}" y2="${y(t)}" stroke="rgba(20,20,19,.07)"/><text x="${p.l - 8}" y="${y(t) + 4}" text-anchor="end" font-size="11" fill="#949089">${t}</text>`).join('')}
  ${d.map((_, i) => i % step === 0 || i === d.length - 1 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="#949089">${lab(i)}</text>` : '').join('')}
  <path d="${line('v')} L${x(d.length - 1)},${H - p.b} L${p.l},${H - p.b}Z" fill="rgba(20,20,19,.05)"/>
  <path d="${line('v')}" fill="none" stroke="#141413" stroke-width="1.8"/><path d="${line('c')}" fill="none" stroke="#c9b8a6" stroke-width="1.8"/>
  <line id="hl" y1="${p.t}" y2="${H - p.b}" stroke="rgba(20,20,19,.25)" opacity="0"/><circle id="hd" r="4" fill="#141413" opacity="0"/>
  <rect x="${p.l}" y="0" width="${W - p.l - p.r}" height="${H}" fill="transparent" id="hz"/></svg><div class="tip" id="tip"></div>`;
  const hz = $('#hz'), tip = $('#tip'), hl = $('#hl'), hd = $('#hd');
  hz.onmousemove = e => { const r = el.getBoundingClientRect(), mxp = (e.clientX - r.left) * W / r.width; const i = Math.max(0, Math.min(d.length - 1, Math.round((mxp - p.l) / ((W - p.l - p.r) / (d.length - 1)))));
    hl.setAttribute('x1', x(i)); hl.setAttribute('x2', x(i)); hl.setAttribute('opacity', 1); hd.setAttribute('cx', x(i)); hd.setAttribute('cy', y(d[i].v)); hd.setAttribute('opacity', 1);
    tip.style.left = x(i) / W * r.width + 'px'; tip.style.top = y(d[i].v) / H * r.height + 'px'; tip.style.opacity = 1; tip.textContent = `${lab(i)}: ${d[i].v} visitors, ${d[i].c} clicks` };
  hz.onmouseleave = () => { tip.style.opacity = 0; hl.setAttribute('opacity', 0); hd.setAttribute('opacity', 0) };
}
addEventListener('resize', () => { if (location.hash === '#analytics' && AN[ui.range]) drawChart(AN[ui.range].d.series) });

/* ---------- Home page editor ---------- */
const roNote = what => `<div class="err-banner" style="background:var(--infob);color:var(--info)">You can view ${what}. Editing needs the editor or admin role.</div>`;
R.homepage = () => `<div class="ph"><div><h1>Home page</h1><p>Edit the text and services on thirdbots.com. Your edits save as a draft; Publish puts them live.</p></div><div style="display:flex;gap:8px;align-items:center"><span class="chip warn" id="dirty" ${S.site.dirty ? '' : 'hidden'}>Unpublished changes</span>${canEdit() ? '<button class="btn ink" id="pub">Publish</button>' : ''}</div></div>
${canEdit() ? '' : roNote('the home page')}
<div class="ed"><div class="stack">
 <div class="card"><div class="hd"><h3>Hero</h3></div><div class="bd form">
  <label class="f">Headline<input type="text" id="hh" maxlength="160" value="${esc(S.site.hero.h)}"></label>
  <label class="f">Intro<textarea id="hp" maxlength="600">${esc(S.site.hero.p)}</textarea></label>
  <label class="f">Button text<input type="text" id="hc" maxlength="40" value="${esc(S.site.hero.cta)}"></label></div></div>
 <div class="card"><div class="hd"><h3>Services</h3>${canEdit() ? `<button class="btn sm" id="addsv">${I('plus')}Add service</button>` : ''}</div><div class="bd stack" id="svl"></div></div>
 <div class="card"><div class="hd"><h3>Sections</h3><span class="muted small">Show, hide or reorder</span></div><div class="bd secl" id="secl"></div></div>
</div>
<div class="prev" aria-label="Live preview"><div class="pbar"><i></i><i></i><i></i><span>thirdbots.com</span></div><div class="pv" id="pv"></div></div></div>`;
A.homepage = () => {
  const site = S.site;
  const saveSite = () => later('site', async () => {
    const res = await api('PUT', 'site', { hero: site.hero, sections: site.sections, services: site.services.map(s => ({ id: s.id, name: s.name, tag: s.tag, desc: s.desc, on: s.on, points: (s.points || []).filter(Boolean), button: s.button || '' })) });
    if (res.services && res.services.length === site.services.length) res.services.forEach((r, i) => site.services[i].id = r.id);
  });
  const dirty = () => { site.dirty = true; $('#dirty').hidden = false; saveSite() };
  const pv = () => { $('#pv').innerHTML = `<div class="pn"><span class="logo">${MK}${esc(S.settings.name || 'Thirdbots')}</span><span>Services · Approach · FAQ</span></div><h2>${esc(site.hero.h)}</h2><p>${esc(site.hero.p)}</p><span class="pb">${esc(site.hero.cta)}</span>${(site.sections.find(s => s[0] === 'Services') || [, 1])[1] ? `<div class="ps">${site.services.filter(s => s.on).map(s => `<div><b>${esc(s.name)}<em>${esc(s.tag)}</em></b>${esc(s.desc)}</div>`).join('')}</div>` : ''}` };
  const svl = () => {
    $('#svl').innerHTML = site.services.map((s, i) => `<div class="svc ${s.on ? '' : 'off'}"><div class="tt"><b>${esc(s.name) || 'New service'}</b><button class="sw" role="switch" aria-checked="${s.on}" aria-label="Show ${esc(s.name)} on the website" data-sv-on="${i}"></button><button class="btn ghost sm" data-sv-up="${i}" aria-label="Move up">${I('up')}</button><button class="btn ghost sm danger" data-sv-del="${i}" aria-label="Delete ${esc(s.name)}">${I('trash')}</button></div>
    <div class="form" style="max-width:none"><div class="r2"><label class="f">Name<input type="text" maxlength="60" data-sv="${i}" data-k="name" value="${esc(s.name)}"></label><label class="f">Label<select data-sv="${i}" data-k="tag">${['Booking now', 'Launching soon', 'New', 'Waitlist'].map(o => `<option ${o === s.tag ? 'selected' : ''}>${o}</option>`).join('')}</select></label></div><label class="f">Description<textarea maxlength="600" data-sv="${i}" data-k="desc">${esc(s.desc)}</textarea></label><div class="r2"><label class="f">Points, one per line<textarea maxlength="900" data-sv="${i}" data-k="points">${esc((s.points || []).join('\n'))}</textarea></label><label class="f">Button text<input type="text" maxlength="40" data-sv="${i}" data-k="button" value="${esc(s.button || '')}" placeholder="Ask about ${esc(s.name || 'this service')}"></label></div></div></div>`).join('') || '<p class="muted">No services yet.</p>';
    $$('[data-sv]').forEach(e => e.oninput = () => { site.services[e.dataset.sv][e.dataset.k] = e.dataset.k === 'points' ? e.value.split('\n').map(x => x.trim()).slice(0, 8) : e.value; pv(); dirty(); if (e.dataset.k === 'name') e.closest('.svc').querySelector('.tt b').textContent = e.value || 'New service' });
    $$('[data-sv-on]').forEach(b => b.onclick = () => { const s = site.services[b.dataset.svOn]; s.on = !s.on; svl(); pv(); dirty() });
    $$('[data-sv-del]').forEach(b => b.onclick = () => { const s = site.services[b.dataset.svDel]; if (confirm(`Delete the "${s.name || 'new'}" service? This removes it from the draft; the live site changes when you publish.`)) { site.services.splice(b.dataset.svDel, 1); svl(); pv(); dirty(); toast('Service deleted from the draft') } });
    $$('[data-sv-up]').forEach(b => b.onclick = () => { const i = +b.dataset.svUp; if (!i) return; [site.services[i - 1], site.services[i]] = [site.services[i], site.services[i - 1]]; svl(); pv(); dirty() });
    lock();
  };
  const secl = () => {
    $('#secl').innerHTML = site.sections.map((s, i) => `<div class="sec"><span class="grip" aria-hidden="true">⋮⋮</span><b>${esc(s[0])}</b><button class="btn ghost sm" data-se-up="${i}" aria-label="Move ${esc(s[0])} up">${I('up')}</button><button class="sw" role="switch" aria-checked="${!!s[1]}" aria-label="Show ${esc(s[0])}" data-se="${i}"></button></div>`).join('');
    $$('[data-se]').forEach(b => b.onclick = () => { const s = site.sections[b.dataset.se]; s[1] = s[1] ? 0 : 1; secl(); pv(); dirty() });
    $$('[data-se-up]').forEach(b => b.onclick = () => { const i = +b.dataset.seUp; if (!i) return; [site.sections[i - 1], site.sections[i]] = [site.sections[i], site.sections[i - 1]]; secl(); dirty() });
    lock();
  };
  const lock = () => { if (!canEdit()) $$('#view input,#view textarea,#view select,#view .sw,#view [data-sv-up],#view [data-sv-del],#view [data-se-up]').forEach(e => e.disabled = true) };
  [['hh', 'h'], ['hp', 'p'], ['hc', 'cta']].forEach(([id, k]) => $('#' + id).oninput = e => { site.hero[k] = e.target.value; pv(); dirty() });
  if (canEdit()) {
    $('#addsv').onclick = () => { site.services.push({ name: '', tag: 'New', desc: '', on: true, points: [], button: '' }); svl(); pv(); dirty(); $$('[data-k=name]').pop().focus() };
    $('#pub').onclick = async () => {
      if (site.services.some(s => !s.name.trim())) return toast('Give every service a name first');
      if (!confirm('Publish these changes to thirdbots.com?')) return;
      try { await flush('site'); await api('POST', 'site/publish'); site.dirty = false; $('#dirty').hidden = true; toast('Published to thirdbots.com') } catch (e) { fail(e) }
    };
  }
  pv(); svl(); secl(); lock();
};

/* ---------- Pages and policies ---------- */
R.pages = () => { const pg = S.pages.find(p => p.slug === ui.pol) || S.pages[0]; ui.pol = pg?.slug;
  return `<div class="ph"><div><h1>Pages and policies</h1><p>Edit any page like a document. Publish when it reads right.</p></div><div style="display:flex;gap:8px">${pg ? `<button class="btn" data-ask="Review the ${esc(pg.title.toLowerCase())} draft for anything unclear or missing. Don't change it, just tell me.">${I('spark')}Ask ${AI} to review</button>` : ''}${canEdit() ? '<button class="btn ink" id="ppub">Publish</button>' : ''}</div></div>
${canEdit() ? '' : roNote('pages')}
<div class="pol"><div class="card"><div class="hd"><h3>Pages</h3></div>${S.pages.map(p => `<button class="li" type="button" data-pol="${p.slug}" style="${ui.pol === p.slug ? 'background:var(--sel)' : ''}">${I('file')}<span class="t"><b>${esc(p.title)}</b><small>${p.dirty ? 'Draft has unpublished changes' : 'Published'}${p.published_at ? ' · ' + ago(p.published_at) : ''}</small></span></button>`).join('')}
 <div class="li"><span class="t"><b class="muted">Home</b><small>Edit in Home page</small></span><a class="btn ghost sm" href="#homepage">Open</a></div></div>
 <div class="card"><div class="tb" role="toolbar" aria-label="Formatting">${[['bold', 'B', 'Bold'], ['italic', 'I', 'Italic'], ['formatBlock:h2', 'H', 'Heading'], ['formatBlock:p', '¶', 'Paragraph'], ['insertUnorderedList', '•', 'Bullet list'], ['createLink', 'Link', 'Add link'], ['undo', '↶', 'Undo'], ['redo', '↷', 'Redo']].map(([c, l, a]) => `<button type="button" data-ex="${c}" aria-label="${a}" title="${a}"><b>${l}</b></button>`).join('')}<span style="margin-left:auto" class="muted small" id="saved">${pg?.dirty ? 'Draft, not published yet' : 'Up to date'}</span></div>
 <div class="rich" id="rich" contenteditable="${canEdit()}" spellcheck="true" aria-label="Page content"></div></div></div>` };
A.pages = () => {
  const pg = S.pages.find(p => p.slug === ui.pol); if (!pg) return;
  $('#rich').innerHTML = pg.draft_html;
  $$('[data-pol]').forEach(b => b.onclick = async () => { await flush('page-' + ui.pol); ui.pol = b.dataset.pol; go() });
  if (!canEdit()) { $$('[data-ex]').forEach(b => b.disabled = true); return }
  $('#rich').oninput = () => { pg.draft_html = $('#rich').innerHTML; pg.dirty = true; $('#saved').textContent = 'Saving…'; later('page-' + pg.slug, async () => { await api('PUT', 'pages/' + pg.slug, { html: pg.draft_html }); if ($('#saved')) $('#saved').textContent = 'Draft saved' }) };
  $$('[data-ex]').forEach(b => b.onmousedown = e => { e.preventDefault(); const [c, v] = b.dataset.ex.split(':'); if (c === 'createLink') { const u = prompt('Link address (https://…)'); if (u && /^(https?:|mailto:|#|\/)/i.test(u)) document.execCommand('createLink', false, u) } else document.execCommand(c, false, v || null); $('#rich').oninput() });
  $('#ppub').onclick = async () => { if (!confirm(`Publish the ${pg.title.toLowerCase()} to thirdbots.com?`)) return; try { await flush('page-' + pg.slug); await api('POST', `pages/${pg.slug}/publish`); pg.dirty = false; pg.published_at = new Date().toISOString(); toast(`${pg.title} published`); go() } catch (e) { fail(e) } };
};

/* ---------- Leads ---------- */
const LST = { New: 'info', Contacted: '', 'Proposal sent': 'warn', Won: 'ok', Lost: 'bad' };
R.leads = () => `<div class="ph"><div><h1>Leads</h1><p>Every brief sent from the website's contact form lands here.</p></div>${S.leads.some(l => l.st === 'New') ? `<button class="btn" data-ask="Draft short replies to the new leads for me to send.">${I('spark')}Draft replies with Claude</button>` : ''}</div>
<div class="card" style="overflow-x:auto">${S.leads.length ? `<table style="min-width:720px"><thead><tr><th>Name</th><th>Wants</th><th>When</th><th>Status</th><th class="n">Received</th></tr></thead><tbody>
${S.leads.map((l, i) => `<tr><td><b style="font-weight:500">${esc(l.n)}</b>${l.c ? ' · ' + esc(l.c) : ''}<br><a class="small" href="mailto:${esc(l.e)}">${esc(l.e)}</a><br><span class="muted small">${esc(l.m)}</span></td><td>${esc(l.s)}</td><td class="muted">${esc(l.w)}</td><td><select data-lead="${i}" style="height:30px;width:auto">${Object.keys(LST).map(s => `<option ${s === l.st ? 'selected' : ''}>${s}</option>`).join('')}</select></td><td class="n muted">${fmt(l.d)}</td></tr>`).join('')}</tbody></table>` : empty('No leads yet.', 'Briefs from the contact form on thirdbots.com will appear here once the form is connected.')}</div>`;
A.leads = () => $$('[data-lead]').forEach(s => s.onchange = async () => { const l = S.leads[s.dataset.lead], before = l.st; l.st = s.value; counts(); try { await api('PATCH', 'leads/' + l.id, { st: l.st }); toast('Lead updated') } catch (e) { l.st = before; s.value = before; counts(); fail(e) } });

/* ---------- Settings ---------- */
const SETT = [['brand', 'Brand'], ['contact', 'Contact'], ['social', 'Social'], ['seo', 'SEO'], ['style', 'Brand style'], ['access', 'Team access']];
const fld = (k, l, t = 'text', ph = '') => `<label class="f">${l}<input type="${t}" data-set="${k}" value="${esc(S.settings[k] || '')}" placeholder="${ph}"></label>`;
R.settings = () => `<div class="ph"><div><h1>Settings</h1><p>Brand, contact details, social links, search and who can sign in.</p></div>${ui.set !== 'access' && ui.set !== 'style' && canEdit() ? '<button class="btn ink" id="ssave">Save changes</button>' : ''}</div>
<div class="tabs" role="tablist">${SETT.map(([k, n]) => `<button role="tab" aria-selected="${ui.set === k}" class="${ui.set === k ? 'on' : ''}" data-st="${k}">${n}</button>`).join('')}</div>${!canEdit() && ui.set !== 'access' ? roNote('settings') : ''}<div id="stb">${ST_[ui.set]()}</div>`;
const ST_ = {
  brand: () => `<div class="form">${fld('name', 'Brand name')}${fld('tagline', 'Tagline')}<div class="f"><span class="muted small">Logo</span><div class="drop"><span class="logo" style="font-size:28px">${MK}${esc(S.settings.name || 'Thirdbots')}</span><span>The logo is part of the website code. Ask a developer, or Claude in code, to replace it.</span></div></div></div>`,
  contact: () => `<div class="form">${fld('email', 'Contact email', 'email')}<div class="r2">${fld('phone', 'Phone', 'text', '+91 …')}${fld('whatsapp', 'WhatsApp', 'text', 'Optional')}</div>${fld('address', 'Business address', 'text', 'Shown in the footer and legal pages')}</div>`,
  social: () => `<div class="form">${fld('insta', 'Instagram', 'url', 'https://instagram.com/…')}${fld('linkedin', 'LinkedIn', 'url', 'https://linkedin.com/company/…')}${fld('x', 'X', 'url', 'https://x.com/…')}${fld('youtube', 'YouTube', 'url', 'https://youtube.com/@…')}<p class="muted small">Filled links appear as icons in the website footer.</p></div>`,
  seo: () => `<div class="form">${fld('title', 'Page title')}<label class="f">Meta description<textarea data-set="desc" maxlength="400">${esc(S.settings.desc)}</textarea></label><div class="f"><span class="muted small">Google preview</span><div class="serp" id="serp"></div></div></div>`,
  style: () => `<div class="form"><div class="f"><span class="muted small">Colours</span><div class="swatches">${[['Ivory', '#f6f4ef'], ['Card', '#fbfaf7'], ['Ink', '#141413'], ['Muted', '#6b6862'], ['Sage', '#aab3a0'], ['Sand', '#d4c7b2']].map(([n, c]) => `<span class="swt"><i style="background:${c}"></i>${n}<code class="small muted">${c}</code></span>`).join('')}</div></div>
  <div class="r2"><div class="f"><span class="muted small">Headline font</span><b class="serif" style="font-size:24px;font-weight:400">Instrument Serif</b></div><div class="f"><span class="muted small">Body font</span><b style="font-weight:500">Geist</b></div></div>
  <div class="card bd" style="text-align:center"><span class="serif" style="font-size:34px">Intelligent agents and websites.</span><p class="muted" style="margin-top:6px">Body text in Geist looks like this.</p><span class="btn ink" style="margin-top:12px">Book a call</span></div><p class="muted small">The brand style is a reference for the team. Colours and fonts are set in the website code.</p></div>`,
  access: () => `<div class="form" style="max-width:760px">${isAdmin() ? `<form id="invf" style="display:flex;gap:8px;flex-wrap:wrap"><input type="email" id="inv" placeholder="Work or personal email" required style="flex:1;min-width:200px"><input type="text" id="invn" placeholder="Name" style="width:150px"><select id="invr" style="width:120px"><option value="member">Member</option><option value="editor">Editor</option><option value="admin">Admin</option></select><button class="btn ink" type="submit">Invite</button></form>` : '<p class="muted">Only admins can invite people or change roles.</p>'}
  <div class="card">${S.team.map(m => `<div class="li" style="${m.active ? '' : 'opacity:.55'}">${av(m.id)}<span class="t"><b data-nm="${m.id}">${esc(PEOPLE[m.id].name)}${m.id === ME.id ? ' (you)' : ''}${isAdmin() || m.id === ME.id ? ` <button class="btn ghost sm" type="button" data-ren="${m.id}" aria-label="Change name of ${esc(PEOPLE[m.id].name)}" style="height:24px;padding:0 8px;margin-left:4px;font-weight:400">Edit name</button>` : ''}</b><small>${esc(m.email)}${/@thirdbots\.com$/i.test(m.email) ? '' : ' (personal)'} · ${!m.active ? 'Access removed' : m.signed_up ? 'Signed in' : 'Invited, not signed in yet'}</small></span>${isAdmin() ? `<select data-role="${m.id}" style="width:110px;height:30px">${['admin', 'editor', 'member'].map(r => `<option value="${r}" ${r === m.role ? 'selected' : ''}>${r[0].toUpperCase() + r.slice(1)}</option>`).join('')}</select>${m.id !== ME.id ? `<button class="btn ghost sm" data-act="${m.id}">${m.active ? 'Remove' : 'Restore'}</button>` : ''}` : `<span class="chip">${m.role}</span>`}</div>`).join('')}</div>
  <p class="muted small">Admins change everything, including who has access. Editors edit the website, pages and settings. Members use tasks, projects, docs and leads. Invite a @thirdbots.com or a personal email such as Gmail. Invited people create their account on the sign-in page with that same email, or use Continue with Google if it is a Google account. Remove someone here and they lose access at once.</p></div>`,
};
A.settings = () => {
  $$('[data-st]').forEach(b => b.onclick = () => { ui.set = b.dataset.st; go() });
  const serp = () => { const e = $('#serp'); if (e) e.innerHTML = `<small>thirdbots.com</small><b>${esc(S.settings.title)}</b><p>${esc(S.settings.desc)}</p>` }; serp();
  const changed = {};
  $$('[data-set]').forEach(i => { i.disabled = !canEdit(); i.oninput = () => { S.settings[i.dataset.set] = i.value; changed[i.dataset.set] = i.value; serp() } });
  const sb = $('#ssave'); if (sb) sb.onclick = async () => { if (!Object.keys(changed).length) return toast('Nothing to save'); try { await api('PUT', 'settings', changed); Object.keys(changed).forEach(k => delete changed[k]); toast('Settings saved') } catch (e) { fail(e) } };
  const f = $('#invf'); if (f) f.onsubmit = async e => { e.preventDefault(); const email = $('#inv').value.trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast('Enter a valid email address');
    try { await api('POST', 'team', { email, role: $('#invr').value, name: $('#invn').value.trim() || undefined }); toast(`${email} can now create an account and sign in`); await refresh() } catch (e) { fail(e) } };
  $$('[data-role]').forEach(s => s.onchange = async () => { try { await api('PATCH', 'team/' + s.dataset.role, { role: s.value }); toast('Role updated'); await refresh() } catch (e) { fail(e); go() } });
  $$('[data-ren]').forEach(b => b.onclick = () => {
    const id = b.dataset.ren, m = S.team.find(x => x.id === id), el = $(`[data-nm="${id}"]`);
    el.innerHTML = `<input class="nmi" maxlength="80" value="${esc(m.name || '')}" placeholder="Full name" aria-label="Name" style="height:30px;width:220px"> <button class="btn ink sm" type="button" data-nok>Save</button> <button class="btn ghost sm" type="button" data-nno>Cancel</button>`;
    const inp = el.querySelector('.nmi'); inp.focus(); inp.select();
    const save = async () => { const name = inp.value.trim(); if (!name) return toast('Enter a name'); if (name === (m.name || '')) return go();
      try { await api('PATCH', 'team/' + id, { name }); toast('Name updated'); await refresh() } catch (e) { fail(e) } };
    el.querySelector('[data-nok]').onclick = save; el.querySelector('[data-nno]').onclick = () => go();
    inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); save() } if (e.key === 'Escape') go() };
  });
  $$('[data-act]').forEach(b => b.onclick = async () => { const m = S.team.find(x => x.id === b.dataset.act); if (m.active && !confirm(`Remove ${m.email}'s access? They won't be able to open the workspace. Their tasks stay.`)) return;
    try { await api('PATCH', 'team/' + m.id, { active: !m.active }); toast(m.active ? 'Access removed' : 'Access restored'); await refresh() } catch (e) { fail(e) } });
};

/* ---------- Tasks ---------- */
R.tasks = () => `<div class="ph"><div><h1>Tasks</h1><p>Everything the team is working on, from backlog to done.</p></div><div style="display:flex;gap:8px"><div class="seg">${[['board', 'Board'], ['list', 'List']].map(([k, n]) => `<button class="${ui.view === k ? 'on' : ''}" data-v="${k}">${n}</button>`).join('')}</div><button class="btn ink" id="newt">${I('plus')}New task</button></div></div>
<div class="filt"><button class="btn sm ${ui.mine ? 'ink' : ''}" id="mine">Assigned to me</button><select id="fpj" style="width:auto;height:28px;font-size:12.5px"><option value="">All projects</option>${Object.entries(PJ).map(([k, [n]]) => `<option value="${k}" ${ui.pj === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select><span class="muted small hide-s">Drag cards between columns to change their status.</span></div>
<div id="tw"></div>`;
const vis = () => S.tasks.filter(t => (!ui.mine || t.a === ME.id) && (!ui.pj || t.pj === ui.pj));
const card = t => `<button class="tc" type="button" draggable="true" data-task="${t.id}"><span class="id">TB-${t.id}</span><b>${esc(t.t)}</b><span class="meta"><span class="pr p${t.p}" title="Priority"><i></i><i></i><i></i></span>${t.l ? `<span class="chip">${esc(t.l)}</span>` : ''}${t.d ? `<span class="due ${t.d < dd(0) && t.s !== 'done' ? 'late' : ''}">${fmt(t.d)}</span>` : ''}${av(t.a)}</span></button>`;
function drawTasks() {
  const w = $('#tw'); if (!w) return; const v = vis();
  if (!S.tasks.length) { w.innerHTML = `<div class="card">${empty('No tasks yet.', `Press New task, or ask ${AI}: “Add a task for Riya to design the pricing page, due Friday”.`)}</div>`; return }
  if (ui.view === 'board') {
    w.innerHTML = `<div class="board">${ST.map(([k, n]) => { const c = v.filter(t => t.s === k); return `<div class="col" data-col="${k}"><div class="colh"><span class="st ${k}"></span>${n}<span class="ct">${c.length}</span><button class="btn ghost sm add" data-addin="${k}" aria-label="Add task to ${n}">${I('plus')}</button></div>${c.map(card).join('')}</div>` }).join('')}</div>`;
    $$('.tc').forEach(c => c.ondragstart = e => e.dataTransfer.setData('text', c.dataset.task));
    $$('.col').forEach(col => { col.ondragover = e => { e.preventDefault(); col.classList.add('drag') }; col.ondragleave = () => col.classList.remove('drag'); col.ondrop = async e => { e.preventDefault(); col.classList.remove('drag'); const t = S.tasks.find(x => x.id == e.dataTransfer.getData('text')); if (!t || t.s === col.dataset.col) return; const before = t.s; t.s = col.dataset.col; drawTasks(); counts();
      try { await api('PATCH', 'tasks/' + t.id, { s: t.s }); toast(`TB-${t.id} moved to ${stName(t.s)}`) } catch (er) { t.s = before; drawTasks(); fail(er) } } });
    $$('[data-addin]').forEach(b => b.onclick = () => newTask(b.dataset.addin));
  } else w.innerHTML = ST.map(([k, n]) => { const c = v.filter(t => t.s === k); return c.length ? `<div class="card lst" style="margin-bottom:12px"><div class="hd"><h3 style="display:flex;align-items:center;gap:8px"><span class="st ${k}"></span>${n} <span class="muted">${c.length}</span></h3></div>${c.map(trow).join('')}</div>` : '' }).join('') || `<div class="card">${empty('No tasks match.', 'Clear the filters to see everything.')}</div>`;
}
A.tasks = () => { drawTasks(); $$('[data-v]').forEach(b => b.onclick = () => { ui.view = b.dataset.v; go() }); $('#mine').onclick = () => { ui.mine = !ui.mine; go() }; $('#fpj').onchange = e => { ui.pj = e.target.value; go() }; $('#newt').onclick = () => newTask('todo') };
function newTask(s) { openTask(null, { id: null, t: '', s, p: 2, a: ME.id, d: '', l: '', pj: ui.pj || '', desc: '' }) }

/* task side panel. A new task is created on the server once it has a title. */
let creating = null;
function openTask(id, draft) {
  const t = draft || S.tasks.find(x => x.id == id); if (!t) { if (id) toast(`TB-${id} was not found`); return }
  const opt = (pairs, cur) => pairs.map(([k, n]) => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>${esc(n)}</option>`).join('');
  $('#peek').innerHTML = `<div class="ph2">${t.id ? 'TB-' + t.id : 'New task'}${PJ[t.pj] ? `<span>·</span>${esc(PJ[t.pj][0])}` : ''}${t.id ? `<button class="btn ghost sm" style="margin-left:auto" id="pdel">${I('trash')}Delete</button>` : '<span style="margin-left:auto"></span>'}<button class="btn ghost sm" id="px" aria-label="Close">${I('x')}</button></div>
  <div class="pb2"><label class="sr" for="ptt">Title</label><textarea id="ptt" class="serif" style="font-size:26px;border:0;padding:0;min-height:0;background:transparent;line-height:1.15" rows="2" maxlength="300" placeholder="Task title">${esc(t.t)}</textarea>
  <div class="props"><span>Status</span><select data-p="s">${opt(ST, t.s)}</select>
  <span>Assignee</span><select data-p="a">${opt([['', 'Unassigned'], ...S.team.filter(m => m.active || m.id === t.a).map(m => [m.id, PEOPLE[m.id].name])], t.a)}</select>
  <span>Priority</span><select data-p="p">${opt([['0', 'None'], ['1', 'Low'], ['2', 'Medium'], ['3', 'Urgent']], String(t.p))}</select>
  <span>Due</span><input type="date" data-p="d" value="${esc(t.d)}">
  <span>Project</span><select data-p="pj">${opt([['', 'No project'], ...Object.entries(PJ).map(([k, [n]]) => [k, n])], t.pj)}</select>
  <span>Label</span><input type="text" data-p="l" maxlength="40" value="${esc(t.l)}" placeholder="e.g. Design"></div>
  <label class="f">Description<textarea data-p="desc" placeholder="Add details, links or a checklist">${esc(t.desc)}</textarea></label>
  <div id="pcm">${t.id ? '<p class="muted small">Loading comments…</p>' : '<p class="muted small">Give the task a title to save it. Comments open after that.</p>'}</div></div>`;
  const dirtyFields = new Set();
  const save = field => { if (field) dirtyFields.add(field); later('task-' + (t.id || 'new'), async () => {
    if (!t.id) {
      if (!t.t.trim() || creating) return;
      creating = api('POST', 'tasks', t);
      try { const r = await creating; Object.assign(t, r); S.tasks.push(t); $('.ph2').firstChild.textContent = 'TB-' + t.id; loadComments(t); counts() } finally { creating = null }
    } else { const patch = {}; dirtyFields.forEach(k => patch[k] = t[k]); dirtyFields.clear(); await api('PATCH', 'tasks/' + t.id, patch) }
  }, field === 'desc' || field === 't' || !t.id ? 800 : 10) };
  const close = async () => { await flush('task-' + (t.id || 'new')); if (creating) await creating.catch(() => {}); $('#peek').classList.remove('on'); $('#scrim').classList.remove('on'); if (location.hash.startsWith('#tasks/')) history.replaceState(null, '', '#tasks'); if (location.hash.startsWith('#tasks')) drawTasks(); else go(); counts() };
  $('#px').onclick = close; $('#scrim').onclick = close;
  const del = $('#pdel'); if (del) del.onclick = async () => { if (!confirm(`Delete TB-${t.id}? This can't be undone.`)) return; try { pending.delete('task-' + t.id); await api('DELETE', 'tasks/' + t.id); S.tasks = S.tasks.filter(x => x !== t); toast('Task deleted'); close() } catch (e) { fail(e) } };
  $('#ptt').oninput = e => { t.t = e.target.value; if (t.id && !t.t.trim()) return; save(t.id ? 't' : null) };
  $$('#peek [data-p]').forEach(i => i.oninput = i.onchange = () => { t[i.dataset.p] = i.dataset.p === 'p' ? +i.value : i.value; save(t.id ? i.dataset.p : null) });
  $('#peek').classList.add('on'); $('#scrim').classList.add('on'); (t.id ? $('#px') : $('#ptt')).focus();
  if (t.id) loadComments(t);
}
async function loadComments(t) {
  const box = $('#pcm'); if (!box) return;
  let list = []; try { list = await api('GET', `tasks/${t.id}/comments`) } catch (e) { box.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; return }
  box.innerHTML = `<h4 style="font-size:13px;margin-bottom:10px">Comments</h4><div class="stack" style="gap:10px">${list.map(c => `<div class="cmt">${c.by_claude ? `<span class="av claudeav">${I('spark')}</span>` : av(c.author_id)}<div><b>${c.by_claude ? AI : esc(PEOPLE[c.author_id]?.name || c.name || 'Someone')}</b> · ${ago(c.created_at)}<br>${esc(c.body).replace(/\n/g, '<br>')}</div></div>`).join('')}
  <form class="cmt-in" id="cmf"><input type="text" id="cmi" placeholder="Write a comment" maxlength="5000"><button class="btn sm" type="submit">Post</button></form></div>`;
  $('#cmf').onsubmit = async e => { e.preventDefault(); const v = $('#cmi').value.trim(); if (!v) return; $('#cmi').disabled = true; try { await api('POST', `tasks/${t.id}/comments`, { body: v }); loadComments(t) } catch (er) { fail(er); $('#cmi').disabled = false } };
}
document.addEventListener('click', e => { const b = e.target.closest('[data-task]'); if (b && b.dataset.task) { e.preventDefault(); openTask(+b.dataset.task) } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#peek').classList.contains('on')) $('#px')?.click() });
document.addEventListener('click', e => { if (e.target.closest('[data-acc]')) ui.set = 'access' }, true);

/* ---------- Projects ---------- */
R.projects = () => `<div class="ph"><div><h1>Projects</h1><p>Bigger goals, each with its own tasks and progress.</p></div><button class="btn ink" id="newp">${I('plus')}New project</button></div>
${S.projects.length ? `<div class="g2">${S.projects.map(p => { const ts = S.tasks.filter(t => t.pj === p.id), d = ts.filter(t => t.s === 'done').length, pc = ts.length ? Math.round(d / ts.length * 100) : 0, people = [...new Set(ts.map(t => t.a).filter(Boolean))];
  return `<div class="card pj"><div style="display:flex;align-items:center;gap:10px"><span style="width:10px;height:10px;border-radius:3px;background:${esc(p.color)}"></span><span class="muted small">${ts.length} tasks · ${ts.length - d} open</span><span class="avs" style="margin-left:auto">${people.map(av).join('')}</span></div><h3>${esc(p.name)}</h3><div class="prog"><i style="width:${pc}%"></i></div><div style="display:flex;justify-content:space-between" class="small muted"><span>${pc}% done</span><span>${p.target_date ? 'Target ' + fmt(String(p.target_date).slice(0, 10)) : p.status === 'active' ? 'Ongoing' : esc(p.status)}</span></div><button class="btn sm" style="justify-self:start" data-pjgo="${p.id}">Open tasks</button></div>` }).join('')}</div>` : `<div class="card">${empty('No projects yet.', 'Group related tasks into a project, like “ZeroLeak launch” or a client name.')}</div>`}`;
const PCOL = ['#5a6b4e', '#141413', '#a0603a', '#7a4f7a', '#3d5a99', '#2f6f6a'];
A.projects = () => {
  $$('[data-pjgo]').forEach(b => b.onclick = () => { ui.pj = b.dataset.pjgo; location.hash = 'tasks' });
  $('#newp').onclick = async () => { const name = (prompt('Project name') || '').trim(); if (!name) return; try { const p = await api('POST', 'projects', { name, color: PCOL[S.projects.length % PCOL.length] }); S.projects.push(p); index(); toast('Project created'); go() } catch (e) { fail(e) } };
};

/* ---------- Docs ---------- */
R.docs = () => `<div class="ph"><div><h1>Docs</h1><p>Guides, checklists and notes the team keeps in one place.</p></div><button class="btn ink" id="newd">${I('plus')}New doc</button></div>
${S.docs.length ? `<div class="g3">${S.docs.map(d => `<button class="card doc" type="button" data-doc="${d.id}">${d.category ? `<span class="chip">${esc(d.category)}</span>` : ''}<b>${esc(d.title)}</b><span class="muted">${esc((d.body || '').replace(/[#*_>`-]/g, '').slice(0, 110)) || 'Empty doc'}</span><span style="display:flex;align-items:center;gap:8px;margin-top:6px">${av(d.author_id)}<small class="muted">Edited ${ago(d.updated_at)}</small></span></button>`).join('')}</div>` : `<div class="card">${empty('No docs yet.', `Start with how you run a client project, or ask ${AI} to draft a launch checklist.`)}</div>`}`;
A.docs = () => {
  $('#newd').onclick = async () => { try { const r = await api('POST', 'docs', { title: 'Untitled' }); const d = { id: r.id, title: 'Untitled', category: '', body: '', author_id: ME.id, updated_at: new Date().toISOString() }; S.docs.unshift(d); openDoc(d, true) } catch (e) { fail(e) } };
  $$('[data-doc]').forEach(b => b.onclick = () => openDoc(S.docs.find(d => d.id === b.dataset.doc)));
};
function openDoc(d, isNew) {
  $('#peek').innerHTML = `<div class="ph2">Doc<button class="btn ghost sm" style="margin-left:auto" id="ddel">${I('trash')}Delete</button><button class="btn ghost sm" id="px" aria-label="Close">${I('x')}</button></div>
  <div class="pb2"><textarea id="dtt" class="serif" style="font-size:26px;border:0;padding:0;min-height:0;background:transparent;line-height:1.15" rows="1" maxlength="160" placeholder="Title">${esc(d.title)}</textarea>
  <div class="props"><span>Category</span><input type="text" id="dcat" maxlength="40" value="${esc(d.category || '')}" placeholder="e.g. Process"></div>
  <label class="sr" for="dbody">Text</label><textarea id="dbody" class="docbody" placeholder="Write here. Simple markdown works: # headings, - lists, **bold**.">${esc(d.body || '')}</textarea></div>`;
  const save = () => { d.updated_at = new Date().toISOString(); later('doc-' + d.id, () => api('PATCH', 'docs/' + d.id, { title: d.title || 'Untitled', category: d.category, body: d.body })) };
  $('#dtt').oninput = e => { d.title = e.target.value; save() }; $('#dcat').oninput = e => { d.category = e.target.value; save() }; $('#dbody').oninput = e => { d.body = e.target.value; save() };
  const close = async () => { await flush('doc-' + d.id); $('#peek').classList.remove('on'); $('#scrim').classList.remove('on'); if (location.hash === '#docs') go() };
  $('#px').onclick = close; $('#scrim').onclick = close;
  $('#ddel').onclick = async () => { if (!confirm(`Delete “${d.title}”? This can't be undone.`)) return; try { pending.delete('doc-' + d.id); await api('DELETE', 'docs/' + d.id); S.docs = S.docs.filter(x => x !== d); toast('Doc deleted'); close() } catch (e) { fail(e) } };
  $('#peek').classList.add('on'); $('#scrim').classList.add('on'); (isNew ? $('#dtt') : $('#px')).focus(); if (isNew) $('#dtt').select();
}

/* ---------- Team ---------- */
R.team = () => `<div class="ph"><div><h1>Team</h1><p>Who's working on what right now.</p></div><a class="btn" href="#settings" data-acc>${isAdmin() ? 'Manage access' : 'See access'}</a></div>
<div class="g2">${S.team.filter(m => m.active).map(m => { const p = PEOPLE[m.id], ts = S.tasks.filter(t => t.a === m.id && t.s !== 'done'), ck = S.checkins.find(c => c.member_id === m.id); return `<div class="card pj"><div style="display:flex;align-items:center;gap:12px"><span class="av lg" style="background:${p.color}">${esc(p.ini)}</span><span><b style="font-weight:500">${esc(p.name)}</b><br><span class="muted small">${esc([p.title, m.role[0].toUpperCase() + m.role.slice(1)].filter(Boolean).join(' · '))} · ${esc(m.email)}</span></span><span class="chip ${ts.length > 5 ? 'warn' : ''}" style="margin-left:auto">${ts.length} open</span></div>${ck ? `<p class="small"><span class="muted">Today:</span> ${esc(ck.body)}</p>` : ''}${ts.slice(0, 3).map(t => `<button class="li" type="button" data-task="${t.id}" style="padding:8px 0"><span class="st ${t.s}"></span><span class="t"><b>${esc(t.t)}</b></span><span class="due">${fmt(t.d)}</span></button>`).join('') || '<p class="muted small">No open tasks.</p>'}</div>` }).join('')}</div>`;

/* ---------- Assistant (Claude or Gemini, set on the server) ---------- */
const cm = $('#cm'); const chat = [];
const SUG = ["What's pending today?", 'Add a task for me: review the privacy policy, due Friday', 'How is the website doing this week?', 'Draft a launch checklist doc for ZeroLeak'];
function bubble(who, html) { const m = document.createElement('div'); m.className = 'm ' + who; m.innerHTML = (who === 'a' ? `<span class="av claudeav">${I('spark')}</span>` : '') + `<div class="bub">${html}</div>`; cm.appendChild(m); cm.scrollTop = cm.scrollHeight; return m }
function sugg(list) { $('#sugg').innerHTML = list.map(s => `<button type="button">${esc(s)}</button>`).join(''); $$('#sugg button').forEach(b => b.onclick = () => ask(b.textContent)) }
function openClaude() { $('#app').classList.add('cl'); if (!cm.children.length) { bubble('a', `Hi ${esc(firstName(ME))}. I can create and update tasks, edit website drafts, write docs, check analytics and draft replies. Publishing and sending stay with you. What do you need?`); sugg(SUG) } setTimeout(() => $('#cq').focus(), 50) }
/* Claude's answers: escaped first, then a little formatting. */
function md(s) {
  const inline = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\bTB-(\d+)\b/g, '<a data-task="$1">TB-$1</a>').replace(/\[([^\]]+)\]\((#[a-z-]+)\)/g, '<a href="$2">$1</a>');
  const out = []; let list = null;
  for (const line of String(s).split('\n')) {
    const li = line.match(/^\s*[-*•]\s+(.*)/) || line.match(/^\s*\d+[.)]\s+(.*)/);
    if (li) { (list ??= []).push(`<li>${inline(li[1])}</li>`); continue }
    if (list) { out.push(`<ul>${list.join('')}</ul>`); list = null }
    if (line.trim()) out.push(`<p>${inline(line.replace(/^#+\s*/, ''))}</p>`);
  }
  if (list) out.push(`<ul>${list.join('')}</ul>`);
  return out.join('');
}
let asking = false;
async function ask(q) {
  q = q.trim(); if (!q || asking) return; asking = true;
  bubble('u', esc(q)); $('#sugg').innerHTML = ''; chat.push({ role: 'user', content: q });
  const t = bubble('a', '<span class="typing"><i></i><i></i><i></i></span>');
  try {
    const r = await fetch('/api/claude', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: chat.slice(-20) }) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `${AI} could not answer. Try again.`);
    chat.push({ role: 'assistant', content: data.text });
    t.querySelector('.bub').innerHTML = md(data.text) + (data.changed?.length ? `<div class="done">${I('check')}Saved to the workspace</div>` : '');
    if (data.changed?.length) { Object.keys(AN).forEach(k => delete AN[k]); await refresh(!$('#peek').classList.contains('on')) }
  } catch (e) { chat.pop(); t.querySelector('.bub').innerHTML = `<span style="color:var(--bad)">${esc(e.message)}</span>` }
  finally { asking = false; cm.scrollTop = cm.scrollHeight }
}
$$('[data-claude]').forEach(b => b.onclick = openClaude); $('#cpx').onclick = () => $('#app').classList.remove('cl');
document.addEventListener('click', e => { const b = e.target.closest('[data-ask]'); if (b) { openClaude(); ask(b.dataset.ask) } });
$$('[data-cmd]').forEach(b => b.onclick = openClaude);
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openClaude() } });
$('#cf').onsubmit = e => { e.preventDefault(); const v = $('#cq').value; $('#cq').value = ''; ask(v) };
$('#cq').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#cf').requestSubmit() } });

/* ---------- shell ---------- */
$('#mbtn').onclick = () => $('#app').classList.toggle('nav');
$('#sb').addEventListener('click', e => { if (e.target.closest('a,button')) $('#app').classList.remove('nav') });
$('#signout').onclick = async () => { try { await fetch('/api/auth/sign-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }) } finally { location.assign('/sign-in') } };
addEventListener('hashchange', () => { if (S) go() });
$('#view').innerHTML = '<p class="muted">Loading your workspace…</p>';
refresh().catch(e => { $('#view').innerHTML = `<div class="err-banner">${esc(e.message)}</div><button class="btn" onclick="location.reload()">Try again</button>` });
})();
