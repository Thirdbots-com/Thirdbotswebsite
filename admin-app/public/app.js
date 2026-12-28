/* Thirdbots workspace: the screens. Data comes from /api/v1 (Neon). */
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
/* Saves that are running, so flush() can wait for one that started a moment ago. */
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
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - loadedAt > 60000 && !pending.size && !cl.dirty?.()) refresh().catch(() => {}) });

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
const T = { home: 'My day', inbox: 'Inbox', chat: 'Chat', analytics: 'Analytics', leads: 'Leads', clients: 'Clients', settings: 'Settings', tasks: 'Tasks', projects: 'Projects', ideas: 'Ideas', daily: 'Daily notes', docs: 'Docs', money: 'Money', team: 'Team' };
const GRP = { analytics: 'Website', leads: 'Website', clients: 'Website', settings: 'Website', projects: 'Team', daily: 'Team', ideas: 'Team', docs: 'Team', money: 'Team', team: 'Team' };
let ui = { range: 30, view: 'board', mine: false, pj: '', set: 'brand', hq: '', hn: 60 };
function go() {
  const [r, arg] = (location.hash.slice(1) || 'home').split('/'); const k = T[r] ? r : 'home';
  if (k === 'daily') { if (dl.at !== (arg || '')) { dl.q = ''; dl.run++ } dl.at = arg || '' }
  if (k === 'clients') cl.id = arg || '';
  if (k === 'chat' && arg) { tc.goto = +arg; history.replaceState(null, '', '#chat') } // a link to one message
  $$('.nv[href],.tbar a').forEach(a => { const on = a.getAttribute('href') === '#' + k; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current') });
  $('#crumb').innerHTML = (GRP[k] ? `<span>${GRP[k]}</span><span>/</span>` : '') + `<b>${T[k]}</b>`;
  $('#view').classList.toggle('chatv', k === 'chat');
  $('#topnew').hidden = k === 'tasks' || k === 'home'; // those pages have their own New task button
  ['ondragenter', 'ondragover', 'ondragleave', 'ondrop'].forEach(e => $('#view')[e] = null);
  $('#view').innerHTML = R[k](); (A[k] || (() => {}))();
  $('#mn').scrollTop = 0; menu(false); counts();
  if (k === 'tasks' && arg) openTask(+arg);
}
/* The side menu, which slides in on phones from More. */
function menu(open) { $('#app').classList.toggle('nav', open); $('#tmore').setAttribute('aria-expanded', open) }
function counts() {
  if (!S) return;
  $('#taskct').textContent = S.tasks.filter(t => t.s !== 'done' && t.a === ME.id).length || '';
  $('#leadct').textContent = S.leads.filter(l => webLead(l) && l.st === 'New').length || '';
  $('#chatct').textContent = tc.unread || ''; $('#chattab').textContent = tc.unread ? Math.min(tc.unread, 99) : ''; document.title = (tc.unread ? `(${tc.unread}) ` : '') + pageTitle;
  const cs = $('#qchat'); if (cs) cs.textContent = tc.unread ? `${plural(tc.unread, 'new message', 'new messages')}${PEOPLE[tc.by] ? ', latest from ' + PEOPLE[tc.by].name : ''}` : 'Talk with the team and share updates';
  const news = S.inbox.some(n => !n.read_at); $$('.dotn').forEach(d => { d.style.display = news ? '' : 'none' });
}
function meCard() {
  const p = PEOPLE[ME.id];
  $('#me').innerHTML = `<span class="av lg" style="background:#141413">${esc(p.ini)}</span><span><b>${esc(ME.name || ME.email.split('@')[0])}</b><small>${ME.role[0].toUpperCase() + ME.role.slice(1)}</small></span>`;
}
const R = {}, A = {};

/* ---------- Install as an app ---------- */
/* inst.event: the browser's own install window, when it offers one (Chrome and Edge). */
const inst = { event: null };
const hold = (k, on) => { try { if (on) localStorage.setItem(k, '1'); else localStorage.removeItem(k) } catch (_) { /* asks again next time */ } };
const held = k => { try { return localStorage.getItem(k) === '1' } catch (_) { return false } };
const inApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const onPhone = () => /Android|iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPads say they are Macs
function drawInstall() {
  const can = !inApp() && (onPhone() || !!inst.event); $('#getapp').hidden = !can;
  const box = $('#appbox'); if (!box) return;
  if (!can || !onPhone() || held('tb-app-later')) { box.innerHTML = ''; return }
  const how = inst.event ? 'It opens full screen from its own icon and updates by itself.' : /Android/.test(navigator.userAgent) ? 'Open this page in Chrome, tap the ⋮ menu, then Add to Home screen, then Install.' : 'Tap Share in your browser, then Add to Home Screen, then Add.';
  box.innerHTML = `<div class="card pushc"><img src="/icons/icon-192.png" alt="" width="40" height="40" style="border-radius:10px"><span class="t"><b>Get the Thirdbots app</b><small>${how}</small></span><span class="pa"><button class="btn ghost sm" type="button" id="ilater">${inst.event ? 'Not now' : 'Hide'}</button>${inst.event ? '<button class="btn sm ink" type="button" id="iget">Install</button>' : ''}</span></div>`;
  $('#ilater').onclick = () => { hold('tb-app-later', true); drawInstall(); drawPush(); toast('You can install it later from the menu') };
  const get = $('#iget'); if (get) get.onclick = installApp;
}
async function installApp() {
  const e = inst.event; if (!e) return; inst.event = null; // the browser lets each offer be used once
  try { await e.prompt(); await e.userChoice } catch (er) { console.error(er) }
  drawInstall(); drawPush();
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); inst.event = e; drawInstall(); drawPush() });
addEventListener('appinstalled', () => { inst.event = null; hold('tb-app-later', true); drawInstall(); drawPush(); toast('Thirdbots is installed. Open it from its icon.') });

/* ---------- Notifications on this device ---------- */
/* push.state: checking, off, on, blocked (in browser settings), install (iPhone: add to Home Screen first), none (not supported).
   push.pick: what this device is told about. */
const push = { state: 'checking', reg: null, busy: false, pick: { tasks: true, chat: true, morning: true } };
const PICKS = [['morning', 'Morning summary', 'Around 9 am: your tasks due, leads to call and new enquiries. Skipped when nothing needs you'], ['tasks', 'Tasks', 'When a task is assigned to you or gets a voice note'], ['chat', 'Chat', 'When someone writes in Team chat or replies to you']];
const b64bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function initPush() {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) push.state = /iPhone|iPad/.test(navigator.userAgent) ? 'install' : 'none';
    else {
      await navigator.serviceWorker.register('/sw.js');
      push.reg = await navigator.serviceWorker.ready;
      const sub = await push.reg.pushManager.getSubscription();
      push.state = Notification.permission === 'denied' ? 'blocked' : sub && Notification.permission === 'granted' ? 'on' : 'off';
      if (push.state === 'on') push.pick = await api('POST', 'push', sub.toJSON()); // keeps this device tied to whoever is signed in
    }
  } catch (e) { console.error(e); push.state = push.reg ? 'off' : 'none' }
  drawPush();
}
async function pushOn() {
  if (push.busy) return; push.busy = true; drawPush();
  try {
    const ok = await Notification.requestPermission();
    if (ok !== 'granted') { push.state = ok === 'denied' ? 'blocked' : 'off'; return }
    const { key } = await api('GET', 'push');
    const sub = await push.reg.pushManager.getSubscription() || await push.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64bytes(key) });
    push.pick = await api('POST', 'push', sub.toJSON());
    push.state = 'on'; toast($('#pushbox')?.dataset.at === 'inbox' ? 'Notifications are on for this device' : 'Notifications are on. Choose tasks or chat in Inbox.');
  } catch (e) { push.state = 'off'; fail(e) } finally { push.busy = false; drawPush() }
}
/* Takes this device off the list. Also runs at sign-out, so a shared computer doesn't keep getting someone's tasks. */
async function pushOff() {
  const sub = await push.reg?.pushManager.getSubscription();
  if (sub) { await api('POST', 'push/off', { endpoint: sub.endpoint }); await sub.unsubscribe() }
  push.state = 'off';
}
/* Switches tasks or chat on or off for this device. With both off, the device comes off the list. */
async function pushPick(k) {
  if (push.busy) return; const was = push.pick, next = { ...was, [k]: !was[k] }, name = PICKS.find(p => p[0] === k)[1];
  push.busy = true; push.pick = next; drawPush();
  try {
    if (!PICKS.some(([x]) => next[x])) { await pushOff(); push.pick = { tasks: true, chat: true, morning: true }; toast('Notifications are off for this device') }
    else { const sub = await push.reg.pushManager.getSubscription(); push.pick = await api('POST', 'push/choose', { endpoint: sub?.endpoint, ...next }); toast(k === 'morning' ? `The morning summary is ${next[k] ? 'on' : 'off'} for this device` : `${name.replace(/s$/, '')} notifications are ${next[k] ? 'on' : 'off'} for this device`) }
  } catch (e) { push.pick = was; fail(e) } finally { push.busy = false; drawPush(); ($(`[data-pk="${k}"]`) || $('#pon'))?.focus() }
}
/* Tasks remembers its own "Not now", apart from My day and Team chat. */
const laterKey = at => at === 'tasks' ? 'tb-push-later-tasks' : 'tb-push-later';
const pushLater = at => { try { return localStorage.getItem(laterKey(at)) === '1' } catch (_) { return false } };
function drawPush() {
  const box = $('#pushbox'); if (!box) return;
  const at = box.dataset.at, home = at !== 'inbox', s = push.state;
  const only = at === 'tasks' && s === 'on' && !push.pick.tasks; /* chat is on here, tasks are not */
  const ask = s === 'off' || only;
  if (s === 'checking' || (home && (!ask || pushLater(at))) || $('#appbox')?.childElementCount) { /* one card at a time */ box.innerHTML = ''; return }
  const [title, text] = only ? ['Task notifications are off on this device', 'Turn them on to know when a task is assigned to you or gets a voice note.'] : {
    off: ['Get notified on this device', 'New tasks, chat messages and a short morning summary, even when the workspace is closed.'],
    on: ['Notifications are on for this device', 'Choose what this device tells you about. Your other devices keep their own choices.'],
    blocked: ['Notifications are blocked on this device', 'Allow notifications for team.thirdbots.com in your browser settings, then reload this page.'],
    install: ['Add the workspace to your Home Screen first', 'On iPhone and iPad: tap Share, then Add to Home Screen. Open Thirdbots from there and turn notifications on.'],
    none: ['This browser can’t show notifications', 'Open the workspace in Chrome or Edge to turn them on.'],
  }[s];
  box.innerHTML = `<div class="card pushc"><span class="av lg" style="background:var(--ink)">${I('bell')}</span><span class="t"><b>${title}</b><small>${text}</small></span><span class="pa">${ask ? `${home ? '<button class="btn ghost sm" type="button" id="plater">Not now</button>' : ''}<button class="btn sm ink" type="button" id="pon" ${push.busy ? 'disabled' : ''}>${push.busy ? 'Turning on…' : 'Turn on'}</button>` : s === 'on' ? '<button class="btn sm" type="button" id="pmorn">See today’s summary</button><button class="btn sm" type="button" id="ptest">Send a test</button><button class="btn ghost sm" type="button" id="poff">Turn off</button>' : ''}</span>${s === 'on' && !only ? `<div class="pks">${PICKS.map(([k, n, d]) => `<button type="button" class="pkr" role="switch" aria-checked="${push.pick[k]}" data-pk="${k}"><span class="t"><b>${n}</b><small>${d}</small></span><i class="sw"></i></button>`).join('')}</div>` : ''}</div>`;
  $$('[data-pk]', box).forEach(b => b.onclick = () => pushPick(b.dataset.pk));
  const on = (id, fn) => { const b = $(id); if (b) b.onclick = fn };
  on('#pon', only ? () => pushPick('tasks') : pushOn);
  on('#plater', () => { try { localStorage.setItem(laterKey(at), '1') } catch (_) { /* asks again next time */ } drawPush(); toast('You can turn them on later in Inbox') });
  on('#poff', async () => { try { await pushOff(); toast('Notifications are off for this device') } catch (e) { fail(e) } drawPush() });
  on('#pmorn', sendMorning);
  on('#ptest', async () => { try { await api('POST', 'push/test'); toast('Test sent') } catch (e) { fail(e) } });
}
/* Brings in new inbox items and tasks without redrawing the screen, so nothing being typed is lost. */
async function news() {
  const n = await api('GET', 'state'); S.inbox = n.inbox;
  n.tasks.forEach(t => { const old = S.tasks.find(x => x.id === t.id); if (!old) S.tasks.push(t); else if (!pending.has('task-' + t.id) && !running.has('task-' + t.id)) Object.assign(old, t) });
  counts();
}
navigator.serviceWorker?.addEventListener('message', async e => {
  // Team chat is on screen in this window, so a pop-up isn't needed. The answer goes back to sw.js.
  if (e.data?.type === 'looking') return e.ports[0]?.postMessage(!!S && onChat() && !document.hidden);
  if (S && e.data?.type === 'chat') { tc.busyAt = Date.now(); return chatCheck() }
  if (!S || !['news', 'open'].includes(e.data?.type)) return;
  try { await news() } catch (er) { console.error(er) }
  if (e.data.type === 'open') { if (location.hash === e.data.hash) go(); else location.hash = e.data.hash }
  else if (location.hash === '#inbox' && !$('#peek').classList.contains('on')) go();
});

/* ---------- Team chat ---------- */
/* tc.list: messages on screen, oldest first. While the page is open it checks for new ones every 5 seconds, or every 30 when it has been quiet. */
const tc = { list: [], more: false, only: '', kind: 'message', draft: '', img: [], tasks: [], reply: null, voice: null, ups: 0, sending: false, unread: null, busyAt: Date.now(), read: 0, run: 0, seen: '', back: null, goto: 0 };
const onChat = () => /^#chat(\/|$)/.test(location.hash);
const pageTitle = document.title;
/* Who can be tagged: every name, a first name when only one person has it, and everyone. lib/chat.ts (taggedIn) decides who is told by the same rules, so keep the two in step. */
const tagName = m => m.name?.trim() || m.email.split('@')[0];
let rules = { team: null };
function tagRules() {
  if (rules.team === S.team) return rules;
  const team = S.team.filter(m => m.active), names = team.map(m => ({ id: m.id, name: tagName(m).toLowerCase() })), first = n => n.split(/\s+/)[0], ids = new Map();
  names.forEach(m => ids.set(m.name, [...(ids.get(m.name) || []), m.id]));
  names.forEach(m => { const f = first(m.name); if (f !== m.name && names.filter(x => first(x.name) === f).length === 1) ids.set(f, [...(ids.get(f) || []), m.id]) });
  ['everyone', 'all'].forEach(l => ids.set(l, team.map(m => m.id)));
  // Matched against text that is already escaped, so the names are escaped too.
  const safe = new Map([...ids].map(([l, v]) => [esc(l), v])), any = [...safe.keys()].sort((a, b) => b.length - a.length).map(l => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const tag = `(^|[^\\p{L}\\p{N}_.@/=-])@(${any})(?![\\p{L}\\p{N}_])`;
  return rules = { team: S.team, ids: safe, tag: new RegExp(tag, 'giu'), all: new RegExp(`(https?://[^\\s<]+?)(?=(?:&quot;|&#39;|&gt;|[.,;:!?)])*(?:\\s|$))|\\bTB-(\\d+)\\b|${tag}`, 'giu') };
}
const tagsMe = m => m.by !== ME.id && [...esc(m.body).matchAll(tagRules().tag)].some(f => tagRules().ids.get(f[2].toLowerCase())?.includes(ME.id));
const chatText = s => esc(s).replace(tagRules().all, (m, url, n, pre, who) => url ? `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>` : n ? (m.startsWith('TB') ? `<a href="#tasks/${n}">TB-${n}</a>` : m)
  : `${pre}<span class="tctag${tagRules().ids.get(who.toLowerCase())?.includes(ME.id) ? ' you' : ''}">@${who}</span>`).replace(/\n/g, '<br>');
const clock = t => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const chatDay = t => { const d = iso(new Date(t)), f = fmt(d); return f === 'Today' || f === 'Yesterday' ? f : new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) };

R.chat = () => `<div class="ph"><div><h1>Team chat</h1><p>Talk about work and post what you’ve finished. Everyone on the team can see it.</p></div>
 <div class="seg">${[['', 'Everything'], ['update', 'Work updates']].map(([k, n]) => `<button type="button" class="${tc.only === k ? 'on' : ''}" data-tco="${k}" aria-pressed="${tc.only === k}">${n}</button>`).join('')}</div></div>
<div id="pushbox" data-at="chat"></div>
<div class="card tcw"><div class="tcl" id="tcl" tabindex="0" role="log" aria-label="Messages"></div><button type="button" class="btn sm ink tcn" id="tcn" hidden>${I('down')}New messages</button>
<form class="tcf" id="tcf"><div class="tct2"><div class="seg">${[['message', 'Message'], ['update', 'Work update']].map(([k, n]) => `<button type="button" class="${tc.kind === k ? 'on' : ''}" data-tck="${k}" aria-pressed="${tc.kind === k}">${n}</button>`).join('')}</div><div class="tcadd"><button type="button" class="btn sm" id="tcat" aria-label="Tag someone"><b>@</b><span>Tag</span></button><button type="button" class="btn sm" id="tclb" aria-expanded="false" aria-controls="tcpick">${I('check')}Link task</button></div></div>
<div class="tcpick" id="tcpick" hidden></div><div class="tcre" id="tcre"></div><div class="tclinks" id="tclinks"></div><div class="timgs" id="tcimg"></div><div class="tcvr" id="tcvr"></div><div class="tcwho" id="tcwho" role="listbox" aria-label="People to tag" hidden></div>
<div class="tci"><button type="button" class="btn ghost" id="tca" aria-label="Add image">${I('img')}</button><input type="file" id="tcfile" accept="image/png,image/jpeg,image/webp" multiple hidden><button type="button" class="btn ghost" id="tcmic" aria-label="Record a voice note">${I('mic')}</button>
<label class="sr" for="tct">Message</label><textarea id="tct" rows="1" maxlength="4000" aria-autocomplete="list" aria-controls="tcwho">${esc(tc.draft)}</textarea><button class="btn ink" type="submit" id="tcs" aria-label="Send">${I('send')}<span>Send</span></button></div></form></div>`;

/* A linked task: its number, title, status and who it's for. */
const taskCard = t => `<button type="button" class="tcard" data-lt="${t.id}"><span class="st ${esc(t.s)}"></span><span class="t"><b>${esc(t.t || 'Untitled')}</b><small>TB-${t.id} · ${esc(stName(t.s))}${t.a && PEOPLE[t.a] ? ' · ' + esc(PEOPLE[t.a].name) : ''}</small></span></button>`;
/* The message being answered, in one line. */
const quoteText = q => q.body.replace(/\s+/g, ' ') || (q.voice ? 'Voice note' : q.task ? 'TB-' + q.task : 'Image');
const quoteName = q => q.by === ME.id ? 'You' : PEOPLE[q.by]?.name || 'Former member';
const chatRow = m => { const p = PEOPLE[m.by], up = m.kind === 'update', mine = m.by === ME.id;
  return `<div class="tcm${tagsMe(m) ? ' tagme' : ''}" data-m="${m.id}">${av(m.by)}<div class="tcb"><div><b>${esc(p?.name || 'Former member')}</b> <small>${clock(m.at)}</small>${up ? ` <span class="chip ok">${I('check')}Work update</span>` : ''}</div>
  ${m.reply ? `<button type="button" class="tcq" data-go="${m.reply.id}" aria-label="Go to the message from ${esc(quoteName(m.reply))}"><b>${esc(quoteName(m.reply))}</b><span>${esc(quoteText(m.reply))}</span></button>` : ''}
  ${m.body ? `<div class="tcx${up ? ' up' : ''}">${chatText(m.body)}</div>` : ''}
  ${m.voice ? voiceBar(m.voice.id, m.voice.secs) : ''}
  ${m.img.length ? `<div class="timgs">${m.img.map((id, i) => `<div class="timg"><button type="button" class="tv" data-mi="${i}" aria-label="Open image ${i + 1}"><img src="/api/files/${esc(id)}" alt="" loading="lazy"></button></div>`).join('')}</div>` : ''}
  ${m.tasks?.length ? `<div class="tclinks">${m.tasks.map(taskCard).join('')}</div>` : ''}
  <div class="tca2"><button type="button" data-re>Reply</button>${m.task ? `<a href="#tasks/${m.task}">${I('check')}Added to Tasks as TB-${m.task}</a>` : up ? '' : '<button type="button" data-mt>Make a task</button>'}${mine ? '<button type="button" data-md>Delete</button>' : ''}</div></div></div>` };

/* keep: stay where the reader is. Otherwise it follows new messages when already at the bottom. */
function drawChat(how) {
  const box = $('#tcl'); if (!box) return;
  const key = JSON.stringify([tc.list, tc.more, tc.only]); if (key === tc.seen && box.childElementCount && !how) return;
  const fromEnd = box.scrollHeight - box.scrollTop, atEnd = fromEnd - box.clientHeight < 60, first = !box.childElementCount;
  tc.seen = key; let day = '';
  box.innerHTML = (tc.more ? '<button type="button" class="btn sm" id="tcmore">Show earlier messages</button>' : '')
    + (tc.list.map(m => { const d = chatDay(m.at), h = d !== day ? `<div class="tcd"><span>${d}</span></div>` : ''; day = d; return h + chatRow(m) }).join('')
      || (tc.only ? empty('No work updates yet.', 'Choose Work update below and write what you finished.') : empty('Start the conversation.', 'Write the first message below. The team gets a notification.')));
  if (how === 'back') { box.scrollTop = box.scrollHeight - tc.back; tc.back = null }
  else if (how === 'older') box.scrollTop = box.scrollHeight - fromEnd;
  else if (how === 'end' || first || atEnd) { box.scrollTop = box.scrollHeight; $('#tcn').hidden = true }
  paintVoice(); const more = $('#tcmore'); if (more) more.onclick = olderChat;
}
const chatPath = before => 'chat?' + new URLSearchParams({ ...(tc.only && { kind: tc.only }), ...(before && { before }) });
async function loadChat(how) {
  const run = ++tc.run, only = tc.only, r = await api('GET', chatPath());
  if (run !== tc.run || only !== tc.only || !onChat()) return; // a newer check, or another view, has taken over
  const last = tc.list.at(-1)?.id || 0, first = r.messages[0]?.id || 0, fresh = r.messages.some(m => m.id > last && m.by !== ME.id);
  // Keep the earlier pages already opened, unless so many arrived that there would be a gap.
  const older = r.more && first <= last ? tc.list.filter(m => m.id < first) : [];
  if (!older.length) tc.more = r.more;
  tc.list = [...older, ...r.messages];
  if (fresh) tc.busyAt = Date.now();
  const box = $('#tcl'), away = box && box.childElementCount && box.scrollHeight - box.scrollTop - box.clientHeight >= 60;
  drawChat(how); if (fresh && away && last && how !== 'end') $('#tcn').hidden = false;
  if (!tc.only) await readChat();
  if (fresh && r.messages.some(m => m.id > last && tagsMe(m))) await news(); // the tag is in the inbox too
}
/* The newest message counts as read once it has been on screen in a window someone is looking at. */
async function readChat() {
  const id = tc.list.at(-1)?.id || 0; if (document.hidden) return;
  if (id > tc.read) { await api('POST', 'chat/read', { id }); tc.read = id }
  tc.unread = 0; S.inbox.forEach(n => { if (!n.read_at && isTag(n) && +n.link.slice(6) <= id) n.read_at = new Date().toISOString() }); counts();
}
/* An inbox item for a tag in the chat. It links to the message. */
const isTag = n => /^#chat\/\d+$/.test(n.link || '');
const unreadTags = () => S.inbox.filter(n => !n.read_at && isTag(n));
async function olderChat() {
  const b = $('#tcmore'), only = tc.only; b.disabled = true;
  try { const r = await api('GET', chatPath(tc.list[0].id)); if (only !== tc.only) return; tc.list = [...r.messages.filter(m => m.id < tc.list[0].id), ...tc.list]; tc.more = r.more; drawChat('older') } catch (e) { b.disabled = false; fail(e) }
}
async function checkUnread() {
  const r = await api('GET', 'chat/unread'), had = new Set(unreadTags().map(n => n.id)); if (onChat()) return;
  if (r.tags > had.size) { await news(); if (location.hash === '#inbox' && !$('#peek').classList.contains('on')) go(); if (onChat()) return }
  const tag = unreadTags().find(n => !had.has(n.id));
  if (tc.unread !== null && r.unread > tc.unread && !(push.state === 'on' && !push.pick.chat)) toast(tag ? tag.title : `New chat message from ${PEOPLE[r.by]?.name || 'the team'}`);
  tc.unread = r.unread; tc.by = r.by; counts();
}
let tick = 0;
const chatCheck = () => (onChat() ? loadChat() : checkUnread()).catch(e => console.error(e)); // the next check tries again
setInterval(() => { tick++; if (!S || document.hidden) return; if (tick % 6 === 0 || (onChat() && Date.now() - tc.busyAt < 120000)) chatCheck() }, 5000);
document.addEventListener('visibilitychange', () => { if (S && !document.hidden) { tc.busyAt = Date.now(); chatCheck() } });

async function sendChat() {
  if (vr.rec) { // Send while recording: finish the recording, then send it
    if (!vr.rec.r || vr.rec.sending) return;
    vr.rec.sending = true; await stopRec(); if (!tc.voice) return;
  }
  const box = $('#tct'), body = tc.draft.trim(), kind = tc.kind; if (tc.sending) return;
  if (tc.ups) return toast('Wait for the image to finish uploading');
  if (!body && !tc.img.length && !tc.tasks.length && !tc.voice) { toast(kind === 'update' ? 'Write what you finished first' : 'Write a message first'); return box.focus() }
  tc.sending = true; $('#tcs').disabled = true; box.readOnly = true;
  try {
    const v = tc.voice; if (v && !v.id) v.id = (await upload(new File([v.blob], 'Voice note', { type: v.blob.type }), 'chat-voice')).id;
    const m = await api('POST', 'chat', { body, kind, img: tc.img, tasks: tc.tasks, reply: tc.reply?.id ?? null, voice: v && { id: v.id, secs: v.secs } });
    dropVoice(); tc.run++; tc.draft = ''; tc.img = []; tc.tasks = []; tc.reply = null; tc.kind = 'message'; tc.busyAt = Date.now();
    if (!tc.list.some(x => x.id === m.id)) tc.list.push(m);
    if (onChat()) { if (tc.only && kind !== 'update') { tc.only = ''; tc.list = []; tc.seen = '' } go() }
  } catch (e) { fail(e) } finally { tc.sending = false; const b = $('#tcs'); if (b) b.disabled = false; const t = $('#tct'); if (t) { t.readOnly = false; if (onChat()) t.focus() } }
}
/* Opens a new task filled in from a message. The message links to the task once it is created. */
async function taskFromChat(m, b) {
  b.disabled = true;
  try {
    const { img, voice } = m.img.length || m.voice ? await api('POST', `chat/${m.id}/copy-images`) : { img: [], voice: [] };
    const [line, ...rest] = (m.body || (m.voice ? 'From a voice note in Team chat' : 'From an image in Team chat')).split('\n'), long = line.length > 120;
    openTask(null, { id: null, t: long ? line.slice(0, 119) + '…' : line, s: 'todo', p: 2, a: '', d: '', l: '', pj: '', desc: long || rest.length ? m.body : '', img, voice, chat: m.id });
  } catch (e) { fail(e) } finally { b.disabled = false }
}
async function linkChat(id, task) {
  try { await api('PATCH', 'chat/' + id, { task }); const m = tc.list.find(x => x.id === id); if (m) m.task = task; drawChat() } catch (e) { fail(e) }
}
/* The message being answered, shown above the message box. */
function drawReply() {
  const box = $('#tcre'); if (!box) return; const q = tc.reply;
  box.innerHTML = q ? `<div><b>Replying to ${esc(q.by === ME.id ? 'yourself' : quoteName(q))}</b><span>${esc(quoteText(q))}</span></div><button type="button" id="tcrx" aria-label="Cancel reply">${I('x')}</button>` : '';
  if (q) $('#tcrx').onclick = () => { tc.reply = null; drawReply(); $('#tct').focus() };
}
/* Scrolls to a message, loading earlier ones if it isn't on screen yet. */
async function goToMessage(id) {
  if (tc.only && !tc.list.some(m => m.id === id)) { tc.only = ''; tc.list = []; tc.more = false; tc.seen = ''; go(); await loadChat('end') }
  for (let i = 0; i < 40 && onChat() && tc.more && tc.list.length && tc.list[0].id > id; i++) {
    const r = await api('GET', chatPath(tc.list[0].id)); if (tc.only || !r.messages.length) break;
    tc.list = [...r.messages.filter(m => m.id < tc.list[0].id), ...tc.list]; tc.more = r.more;
  }
  drawChat('older');
  const row = $(`#tcl [data-m="${id}"]`); if (!row) return toast('That message could not be found');
  row.scrollIntoView({ block: 'center' }); row.classList.remove('hit'); void row.offsetWidth; row.classList.add('hit');
}
/* The list of people that opens while typing @. at: the highlighted row. off: closed with Escape until the @ word changes. */
const who = { list: [], at: 0, from: 0, off: null };
function closeWho() { who.list = []; const b = $('#tcwho'); if (b) { b.hidden = true; b.innerHTML = ''; $('#tct').removeAttribute('aria-activedescendant') } }
function drawWho() {
  const box = $('#tct'), el = $('#tcwho'), caret = box.selectionStart, typed = caret === box.selectionEnd && box.value.slice(0, caret).match(/(?:^|[^\p{L}\p{N}_.@/=-])@([^\n@]{0,40})$/u);
  if (!typed) { who.off = null; return closeWho() }
  const q = typed[1].toLowerCase(), from = caret - typed[1].length - 1, key = from + q; if (who.off === key) return closeWho(); who.off = null;
  const hit = n => n.toLowerCase().startsWith(q) || (q && n.toLowerCase().split(/\s+/).some(w => w.startsWith(q)));
  const list = S.team.filter(m => m.active && m.id !== ME.id).map(m => ({ id: m.id, name: tagName(m), sub: m.title || '' })).sort((a, b) => a.name.localeCompare(b.name)).concat({ id: '', name: 'everyone', sub: 'Tag the whole team' }).filter(p => hit(p.name));
  if (!list.length) return closeWho();
  if (list.map(p => p.id).join() !== who.list.map(p => p.id).join()) who.at = 0;
  who.list = list; who.from = from; el.hidden = false; if (!$('#tcpick').hidden) pickTask(false);
  el.innerHTML = list.map((p, i) => `<button type="button" role="option" tabindex="-1" id="tcw${i}" class="${i === who.at ? 'at' : ''}" aria-selected="${i === who.at}" data-w="${i}">${p.id ? av(p.id) : '<span class="av tcall">@</span>'}<b>${esc(p.name)}</b><small>${esc(p.sub)}</small></button>`).join('');
  box.setAttribute('aria-activedescendant', 'tcw' + who.at); $('.at', el).scrollIntoView({ block: 'nearest' });
}
function pickWho(i) {
  const box = $('#tct'), p = who.list[i], end = box.selectionStart, gap = /^\s/.test(box.value.slice(end)) ? '' : ' ';
  if (box.value.length - (end - who.from) + p.name.length + 2 > 4000) return toast('This message is too long to add a tag');
  box.setRangeText('@' + p.name + gap, who.from, end, 'end'); if (!gap) box.selectionStart = box.selectionEnd = box.selectionEnd + 1;
  who.off = who.from + p.name.toLowerCase() + ' '; closeWho(); box.focus(); box.dispatchEvent(new Event('input'));
}
/* Keys while the list is open. Returns true when the list used the key. */
function whoKey(e) {
  if (!who.list.length || e.isComposing) return false;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { who.at = (who.at + (e.key === 'ArrowDown' ? 1 : -1) + who.list.length) % who.list.length; drawWho() }
  else if ((e.key === 'Enter' && !e.shiftKey) || (e.key === 'Tab' && !e.shiftKey)) pickWho(who.at);
  else if (e.key === 'Escape') { const b = $('#tct'); who.off = who.from + b.value.slice(who.from + 1, b.selectionStart).toLowerCase(); closeWho() }
  else return false;
  e.preventDefault(); return true;
}
/* Tasks picked for the message being written. */
function drawChatLinks() {
  const box = $('#tclinks'); if (!box) return;
  box.innerHTML = tc.tasks.map(n => { const t = S.tasks.find(x => x.id === n); return `<span class="tcpill"><span class="st ${esc(t?.s || '')}"></span><span class="t">TB-${n} ${esc(t?.t || '')}</span><button type="button" data-lx="${n}" aria-label="Remove TB-${n}">${I('x')}</button></span>` }).join('');
  $$('[data-lx]', box).forEach(b => b.onclick = () => { tc.tasks = tc.tasks.filter(n => n !== +b.dataset.lx); drawChatLinks(); $('#tct').focus() });
}
function pickTask(open) {
  const box = $('#tcpick'), btn = $('#tclb'); if (!box) return;
  box.hidden = !open; btn.setAttribute('aria-expanded', open); if (!open) return;
  if (tc.tasks.length >= 5) { box.hidden = true; btn.setAttribute('aria-expanded', false); return toast('A message can link up to 5 tasks') }
  box.innerHTML = '<label class="sr" for="tcq">Find a task</label><input type="search" id="tcq" placeholder="Find a task by name or number" autocomplete="off"><div id="tcr"></div>';
  const q = $('#tcq'), res = $('#tcr'); let at = 0;
  const done = n => { tc.tasks = [...tc.tasks, n]; drawChatLinks(); pickTask(false); $('#tct').focus() };
  /* Open tasks first, newest first. Finished ones are listed after them. */
  const draw = () => {
    const v = q.value.trim().toLowerCase(), num = v.replace(/^(tb-?|#)/, '');
    const list = S.tasks.filter(t => t.t && !tc.tasks.includes(t.id) && (!v || t.t.toLowerCase().includes(v) || (/^\d+$/.test(num) && String(t.id).startsWith(num))))
      .sort((a, b) => (a.s === 'done') - (b.s === 'done') || b.id - a.id).slice(0, 8);
    at = Math.min(at, Math.max(0, list.length - 1));
    res.innerHTML = list.map(taskCard).join('') || `<p class="muted small">${v ? 'No tasks match. Try another word or a task number.' : 'There are no tasks to link yet.'}</p>`;
    $$('[data-lt]', res).forEach((b, i) => { b.classList.toggle('at', i === at); b.onclick = () => done(+b.dataset.lt) });
  };
  q.oninput = () => { at = 0; draw() };
  box.onkeydown = e => {
    const all = $$('[data-lt]', res);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); pickTask(false); btn.focus() }
    else if (e.target !== q) return;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(0, Math.min(all.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))); all.forEach((b, i) => b.classList.toggle('at', i === at)); all[at]?.scrollIntoView({ block: 'nearest' }) }
    else if (e.key === 'Enter') { e.preventDefault(); all[at]?.click() }
  };
  draw(); q.focus();
}
/* Opens a task beside the chat. Closing it comes back to the same place in the conversation. */
async function openFromChat(n) {
  if (!S.tasks.some(t => t.id === n)) await news().catch(fail); // made by someone else since this page loaded
  if (!onChat()) return;
  const log = $('#tcl'); tc.back = log.scrollHeight - log.scrollTop;
  openTask(n); if (!$('#peek').classList.contains('on')) tc.back = null;
}
/* ----- Voice notes ----- */
const VOICE_MAX = 300; // seconds
const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') };
/* One player for the page, kept outside the message list so redrawing the list never cuts it off. key: a file id, or "draft". */
const vp = { a: new Audio(), key: '' };
const voiceBar = (key, secs) => `<div class="tcv" data-v="${esc(key)}" data-s="${+secs}"><button type="button" class="tcvp" aria-label="Play voice note">${I('play')}</button><input type="range" min="0" max="100" step="0.5" value="0" aria-label="Position in voice note"><span class="tcvt">${mmss(secs)}</span></div>`;
/* Recordings often don't say how long they are, so the saved length is used until the player knows better. */
const voiceLen = el => el.dataset.v === vp.key && vp.a.duration > 0 && isFinite(vp.a.duration) ? vp.a.duration : +el.dataset.s;
function paintVoice() {
  $$('.tcv').forEach(el => {
    const on = el.dataset.v === vp.key, at = on ? vp.a.currentTime : 0, len = voiceLen(el), playing = on && !vp.a.paused, b = $('.tcvp', el), bar = $('input', el);
    if (b.dataset.on !== String(playing)) { b.dataset.on = playing; b.innerHTML = I(playing ? 'pause' : 'play'); b.setAttribute('aria-label', playing ? 'Pause voice note' : 'Play voice note') }
    bar.value = len ? Math.min(100, at / len * 100) : 0; bar.setAttribute('aria-valuetext', `${mmss(at)} of ${mmss(len)}`); $('.tcvt', el).textContent = mmss(at || playing ? at : len);
  });
}
['timeupdate', 'play', 'pause', 'durationchange'].forEach(t => vp.a.addEventListener(t, paintVoice));
vp.a.addEventListener('ended', () => { vp.a.currentTime = 0; paintVoice() });
function loadVoice(key) { if (vp.key !== key) { vp.a.pause(); vp.key = key; vp.a.src = key === 'draft' ? tc.voice.url : '/api/files/' + key } }
function playVoice(key) {
  if (vr.rec) return toast('Finish recording first');
  loadVoice(key);
  if (vp.a.paused) vp.a.play().catch(e => { if (e.name === 'AbortError') return; console.error(e); vp.key = ''; paintVoice(); toast('This voice note could not be played') }); else vp.a.pause();
}
document.addEventListener('click', e => { const b = e.target.closest('.tcvp'); if (b) playVoice(b.closest('.tcv').dataset.v) });
document.addEventListener('input', e => { const el = e.target.closest('.tcv'); if (el) { const to = e.target.value / 100; loadVoice(el.dataset.v); vp.a.currentTime = to * voiceLen(el); paintVoice() } });
function unloadVoice(key) { if (vp.key === key) { vp.a.pause(); vp.a.removeAttribute('src'); vp.key = '' } }
function dropVoice() { const v = tc.voice; if (!v) return; unloadVoice('draft'); URL.revokeObjectURL(v.url); tc.voice = null; drawVoice() }

/* The recorder, shared by chat and tasks. vr.rec: the recording in progress. rec.to: who asked for it, with draw() to show it and keep(blob, secs) to take the result. */
const vr = { rec: null };
const chatMic = { draw: () => drawVoice(), keep: (blob, secs) => { tc.voice = { blob, url: URL.createObjectURL(blob), secs } } };
async function startRec(to) {
  if (vr.rec) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast('This browser can’t record voice notes');
  vp.a.pause(); const rec = vr.rec = { to, parts: [], size: 0, bars: [] }; to.draw();
  try {
    rec.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (vr.rec !== rec) return rec.stream.getTracks().forEach(t => t.stop()); // cancelled while the browser was asking
    // MP4 first: every phone and computer can play it.
    const type = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t));
    rec.r = new MediaRecorder(rec.stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 64000 });
    rec.r.ondataavailable = e => { if (e.data.size) { rec.parts.push(e.data); rec.size += e.data.size } if (rec.size > 3.8 * 1024 * 1024) stopRec() }; // uploads can be up to 4 MB
    rec.done = new Promise(ok => { rec.r.onstop = () => { endRec(rec); ok() } });
    rec.r.start(1000); rec.t0 = performance.now();
  } catch (e) {
    console.error(e); rec.stream?.getTracks().forEach(t => t.stop()); if (vr.rec !== rec) return; vr.rec = null; to.draw();
    return toast(e.name === 'NotAllowedError' ? 'The microphone is blocked. Allow it for this site, then try again.' : e.name === 'NotFoundError' ? 'No microphone was found on this device' : 'The microphone could not be started. Try again.');
  }
  let level = () => 0;
  try {
    const C = window.AudioContext || window.webkitAudioContext; rec.ctx = new C(); const an = rec.ctx.createAnalyser(), d = new Uint8Array(an.fftSize = 512);
    rec.ctx.createMediaStreamSource(rec.stream).connect(an); level = () => { an.getByteTimeDomainData(d); return Math.min(1, Math.max(...d.map(x => Math.abs(x - 128))) / 50) };
  } catch (e) { console.error(e) } // only the moving bars need this
  rec.tick = setInterval(() => { rec.bars = [...rec.bars, level()].slice(-32); if ((performance.now() - rec.t0) / 1000 >= VOICE_MAX) { stopRec(); toast('Voice notes can be up to 5 minutes') } else drawRec() }, 100);
  to.draw();
}
function stopRec() { const rec = vr.rec; if (!rec) return; if (!rec.r) { vr.rec = null; return rec.to.draw() } if (rec.r.state !== 'inactive') { rec.secs = (performance.now() - rec.t0) / 1000; rec.r.stop() } return rec.done }
function endRec(rec) {
  clearInterval(rec.tick); rec.stream.getTracks().forEach(t => t.stop()); rec.ctx?.close().catch(() => {}); if (vr.rec === rec) vr.rec = null;
  const secs = rec.secs ?? (performance.now() - rec.t0) / 1000; // no secs: the phone or browser ended it, for example for a call
  if (!rec.drop) { if (secs < 1 || !rec.size) toast('That was too short. Record for at least a second.'); else rec.to.keep(new Blob(rec.parts, { type: rec.r.mimeType.split(';')[0] }), Math.max(1, Math.round(secs))) }
  rec.to.draw();
}
function drawRec() {
  const t = $('.tcrt'); if (!t || !vr.rec) return; t.textContent = mmss(Math.floor((performance.now() - vr.rec.t0) / 1000));
  $$('.tcrb i').forEach((x, i, all) => { x.style.height = 3 + 21 * (vr.rec.bars[vr.rec.bars.length - all.length + i] || 0) + 'px' });
}
/* The recording row: delete, time, moving bars and Stop. */
const binBtn = `<button type="button" class="btn ghost sm tcvx" aria-label="Delete voice note">${I('trash')}</button>`;
const recBar = rec => rec.r ? `${binBtn}<i class="tcdot"></i><span class="tcrt">0:00</span><span class="tcrb" aria-hidden="true">${'<i></i>'.repeat(32)}</span><button type="button" class="btn sm tcstop">${I('stop')}Stop</button>` : '<span class="muted">Allow the microphone to start recording…</span>';
function drawVoice() {
  const box = $('#tcvr'); if (!box) return; const rec = vr.rec?.to === chatMic ? vr.rec : null; $('#tcmic').disabled = !!rec;
  box.innerHTML = rec ? recBar(rec) : tc.voice ? binBtn + voiceBar('draft', tc.voice.secs) : '';
  if (rec?.r) drawRec(); paintVoice();
  const x = $('.tcvx', box), st = $('.tcstop', box); if (st) st.onclick = stopRec;
  if (x) x.onclick = () => { if (tc.sending) return; if (vr.rec) { vr.rec.drop = true; stopRec() } else dropVoice(); $('#tcmic').focus() };
}
/* Leaving the chat stops the recording but keeps it, ready to send on coming back. */
addEventListener('hashchange', () => { if (!onChat()) { stopRec(); vp.a.pause() } });

function drawChatImgs() {
  const box = $('#tcimg'); if (!box) return;
  box.innerHTML = tc.img.map((id, i) => `<div class="timg"><button type="button" class="tv" data-ci="${i}" aria-label="Open image ${i + 1}"><img src="/api/files/${esc(id)}" alt=""></button><button type="button" class="tx" data-cx="${i}" aria-label="Remove image ${i + 1}">${I('x')}</button></div>`).join('') + '<div class="timg up"><span>Uploading…</span></div>'.repeat(tc.ups);
  $$('[data-ci]', box).forEach(b => b.onclick = () => viewImg(tc.img, +b.dataset.ci));
  $$('[data-cx]', box).forEach(b => b.onclick = () => { tc.img = tc.img.filter((_, i) => i !== +b.dataset.cx); drawChatImgs() });
}
function addChatImgs(files) {
  const list = [...files].filter(f => /^image\//.test(f.type)), room = Math.max(0, 6 - tc.img.length - tc.ups);
  if (list.length > room) toast('A message can have up to 6 images');
  list.slice(0, room).forEach(async f => { tc.ups++; drawChatImgs(); try { const r = await upload(await shrinkImg(f), 'chat-image'); tc.img = [...tc.img, r.id] } catch (e) { fail(e) } finally { tc.ups--; drawChatImgs() } });
}
A.chat = () => {
  drawPush(); drawChatImgs(); drawChatLinks(); drawReply(); drawVoice();
  const box = $('#tct'), log = $('#tcl');
  const grow = () => { box.style.height = 'auto'; box.style.height = Math.min(box.scrollHeight + 2, 160) + 'px' };
  const hint = () => { box.placeholder = tc.kind === 'update' ? 'What did you finish?' : 'Message the team' };
  hint(); grow();
  if (tc.list.length) drawChat(tc.back === null ? 'end' : 'back'); else log.innerHTML = '';
  const at = tc.goto; tc.goto = 0;
  loadChat().then(() => at && onChat() ? goToMessage(at) : null).catch(e => { if (!tc.list.length) log.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; else fail(e) });
  $$('[data-tco]').forEach(b => b.onclick = () => { if (tc.only === b.dataset.tco) return; tc.only = b.dataset.tco; tc.list = []; tc.more = false; tc.seen = ''; go() });
  $$('[data-tck]').forEach(b => b.onclick = () => { tc.kind = b.dataset.tck; $$('[data-tck]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b) }); hint(); box.focus() });
  closeWho();
  box.oninput = () => { tc.draft = box.value; tc.busyAt = Date.now(); grow(); drawWho() };
  box.onclick = drawWho; box.onblur = closeWho;
  box.onkeyup = e => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) drawWho() };
  $('#tcwho').onmousedown = e => e.preventDefault(); // keeps the message box, and a phone's keyboard, active
  $('#tcwho').onclick = e => { const b = e.target.closest('[data-w]'); if (b) pickWho(+b.dataset.w) };
  $('#tcat').onmousedown = e => e.preventDefault();
  $('#tcat').onclick = () => {
    if (tc.sending) return; box.focus(); const s = box.selectionStart; if (box.value.length > 3998) return toast('This message is too long to add a tag');
    who.off = null; box.setRangeText((s && !/\s/.test(box.value[s - 1]) ? ' ' : '') + '@', s, box.selectionEnd, 'end'); box.dispatchEvent(new Event('input'));
  };
  // Enter sends on a computer. On a phone it starts a new line, and the Send button sends.
  box.onkeydown = e => { if (whoKey(e)) return; if (e.key === 'Escape' && tc.reply) { tc.reply = null; return drawReply() } if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !matchMedia('(pointer:coarse)').matches) { e.preventDefault(); sendChat() } };
  box.onpaste = e => { const f = [...(e.clipboardData?.files || [])].filter(x => /^image\//.test(x.type)); if (f.length) { e.preventDefault(); addChatImgs(f) } };
  $('#tcf').onsubmit = e => { e.preventDefault(); sendChat() };
  $('#tclb').onclick = () => pickTask($('#tcpick').hidden);
  $('#tca').onclick = () => $('#tcfile').click();
  $('#tcmic').onclick = () => tc.sending ? null : tc.voice ? toast('Send or remove this voice note first') : startRec(chatMic);
  $('#tcfile').onchange = e => { addChatImgs(e.target.files); e.target.value = '' };
  $('#tcn').onclick = () => { log.scrollTop = log.scrollHeight; $('#tcn').hidden = true };
  // When the message box grows (a reply, a task, more lines), the newest message stays in view.
  let atEnd = true;
  log.onscroll = () => { atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 60; if (atEnd) $('#tcn').hidden = true };
  new ResizeObserver(() => { if (atEnd) log.scrollTop = log.scrollHeight }).observe(log);
  log.onclick = async e => {
    const link = e.target.closest('[data-lt],a[href^="#tasks/"]');
    if (link) { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); return openFromChat(+(link.dataset.lt || link.getAttribute('href').slice(7))) }
    const row = e.target.closest('[data-m]'), m = row && tc.list.find(x => x.id === +row.dataset.m); if (!m) return;
    const img = e.target.closest('[data-mi]'), mk = e.target.closest('[data-mt]');
    const to = e.target.closest('[data-go]');
    if (to) return goToMessage(+to.dataset.go).catch(fail);
    if (e.target.closest('[data-re]')) { tc.reply = { id: m.id, by: m.by, body: m.body.slice(0, 200), voice: !!m.voice, task: m.tasks?.[0]?.id }; drawReply(); return box.focus() }
    if (img) viewImg(m.img, +img.dataset.mi); else if (mk) taskFromChat(m, mk);
    else if (e.target.closest('[data-md]') && confirm('Delete this message for everyone? This can’t be undone.')) {
      try { await api('DELETE', 'chat/' + m.id); tc.run++; tc.list = tc.list.filter(x => x !== m); tc.list.forEach(x => { if (x.reply?.id === m.id) x.reply = null }); if (tc.reply?.id === m.id) { tc.reply = null; drawReply() } drawChat() } catch (er) { fail(er) }
    }
  };
};

/* ---------- My day ---------- */
R.home = () => {
  const open = S.tasks.filter(t => t.s !== 'done');
  const mine = open.filter(t => t.a === ME.id), due = open.filter(t => t.d && t.d <= dd(0)), rev = open.filter(t => t.s === 'review'), nl = S.leads.filter(l => webLead(l) && l.st === 'New');
  const h = new Date().getHours(), greet = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const myCk = S.checkins.find(c => c.member_id === ME.id);
  const others = S.team.filter(m => m.active && m.id !== ME.id);
  const brief = [
    due.length ? `${due.length} task${due.length > 1 ? 's are' : ' is'} due today or overdue, ${due.filter(t => t.a === ME.id).length} of them yours.` : 'Nothing is due today or overdue.',
    rev.length ? `${rev.length} waiting for review: ${rev.slice(0, 3).map(t => `<a data-task="${t.id}">${esc(t.t)}</a>`).join('; ')}.` : 'Nothing is waiting for review.',
    nl.length ? `${nl.length} new lead${nl.length > 1 ? 's' : ''} from the website: ${nl.slice(0, 3).map(l => esc(l.c || l.n)).join(', ')}.` : 'No new leads.',
  ];
  const ct = callsToday(); if (ct.length) brief.splice(1, 0, `${plural(ct.length, 'lead', 'leads')} to call today: ${ct.slice(0, 3).map(l => esc(lname(l))).join(', ')}.`);
  return `<div class="ph"><div><h1>${greet}, ${esc(firstName(ME))}.</h1><p>${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div><button class="btn ink" id="hnew">${I('plus')}New task</button></div>
  <div class="stack">
  <div id="appbox"></div>
  <div id="pushbox" data-at="home"></div>
  <div class="quick"><a class="card" href="#tasks"><span class="qi">${I('check')}</span><span class="t"><b>Tasks</b><small>${mine.length ? `${mine.length} open for you${due.some(t => t.a === ME.id) ? `, ${due.filter(t => t.a === ME.id).length} due today or late` : ''}` : 'Nothing assigned to you'}</small></span></a>
   <a class="card" href="#chat"><span class="qi">${I('chat')}</span><span class="t"><b>Team chat</b><small id="qchat"></small></span></a></div>
  <div class="brief"><div><h3>Today at a glance</h3><ul>${brief.map(b => `<li>${b}</li>`).join('')}</ul><div class="row"><button type="button" class="btn sm" id="hsum">${I('bell')}Send this to my phone</button></div></div></div>
  ${ct.length ? `<div class="card"><div class="hd"><h3>Leads to call today</h3><a class="btn ghost sm" href="#leads" id="hcall">View all</a></div>${ct.slice(0, 6).map(l => `<div class="li"><button type="button" class="hb t" data-hl="${l.id}"><b>${esc(lname(l))}</b><small>${[l.n && l.c && esc(l.n), callLine(l)].filter(Boolean).join(' · ')}</small></button>${l.ph ? `<a class="btn sm" href="tel:${esc(String(l.ph).replace(/[^\d+]/g, ''))}">Call</a>` : ''}</div>`).join('')}</div>` : ''}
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
  const who = a.actor_id ? `<b>${esc(PEOPLE[a.actor_id]?.name || 'Someone')}</b>` : '<b>Website</b>';
  const ent = a.entity === 'task' && a.entity_id ? `TB-${a.entity_id}` : a.entity;
  const extra = a.entity === 'task' && d.status && (d.changed || []).includes('s') ? ` to ${stName(d.status)}` : '';
  return `<div class="li act">${a.actor_id ? av(a.actor_id) : `<span class="av" style="background:#949089">${I('user')}</span>`}<span class="t">${who} ${esc(a.action)} ${esc(ent)}${what ? ` “${esc(what)}”` : ''}${extra}<small>${ago(a.created_at)}</small></span></div>`;
}
const trow = t => `<button class="li" type="button" data-task="${t.id}"><span class="st ${t.s}"></span><span class="t"><b>${esc(t.t)}</b><small>TB-${t.id}${PJ[t.pj] ? ' · ' + esc(PJ[t.pj][0]) : ''}</small></span><span class="pr p${t.p}"><i></i><i></i><i></i></span><span class="due ${t.d && t.d < dd(0) && t.s !== 'done' ? 'late' : ''}">${fmt(t.d)}</span>${av(t.a)}</button>`;
A.home = () => {
  drawInstall(); drawPush();
  $('#hnew').onclick = () => newTask('todo'); $('#hsum').onclick = sendMorning;
  $$('[data-hl]').forEach(b => b.onclick = () => openLead(b.dataset.hl)); if ($('#hcall')) $('#hcall').onclick = () => { lu.tab = webLead(callsToday()[0]) ? 'web' : 'sales'; lu.st = 'call' };
  $('#cksave').onclick = async () => { const v = $('#ck').value.trim(); if (!v) return toast('Write a line first'); try { await api('POST', 'checkins', { body: v }); const c = S.checkins.find(c => c.member_id === ME.id); c ? c.body = v : S.checkins.push({ member_id: ME.id, body: v }); toast('Check-in shared with the team'); $('#cksave').textContent = 'Update check-in' } catch (e) { fail(e) } };
};

/* ---------- Inbox ---------- */
const KIND = { mention: ['info', 'Comment'], review: ['', 'Review'], assigned: ['', 'Assigned'], overdue: ['bad', 'Overdue'], lead: ['ok', 'Lead'], system: ['', 'Update'] };
R.inbox = () => `<div class="ph"><div><h1>Inbox</h1><p>Assignments, tags, reviews, comments and new leads.</p></div>${S.inbox.some(n => !n.read_at) ? '<button class="btn" id="readall">Mark all read</button>' : ''}</div>
<div id="pushbox" data-at="inbox"></div>
<div class="card">${S.inbox.map(n => `<div class="li" style="${n.read_at ? 'opacity:.6' : ''}"><span class="av" style="background:#949089">${I(n.kind === 'lead' ? 'user' : 'bell')}</span><span class="t"><b>${esc(n.title)}</b><small>${ago(n.created_at)}</small></span><span class="chip ${KIND[n.kind]?.[0] || ''}">${isTag(n) ? 'Tag' : KIND[n.kind]?.[1] || ''}</span>${n.link ? `<a class="btn sm" href="${esc(n.link)}">Open</a>` : ''}</div>`).join('') || empty('All caught up.', 'When someone assigns you a task or a lead comes in, it shows up here.')}</div>`;
A.inbox = () => { drawPush(); const b = $('#readall'); if (b) b.onclick = async () => { try { await api('POST', 'inbox/read'); S.inbox.forEach(n => n.read_at = n.read_at || new Date().toISOString()); go() } catch (e) { fail(e) } } };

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

const roNote = what => `<div class="err-banner" style="background:var(--infob);color:var(--info)">You can view ${what}. Editing needs the editor or admin role.</div>`;

/* ---------- Leads ---------- */
/* Two lists: leads from the website's contact form, and sales leads the team adds by hand or from an Excel file.
   st keeps the database's words (New, Won, Lost); LSN is what people read. */
const LST = { New: 'info', Contacted: 'warn', 'Proposal sent': 'warn', Won: 'ok', Lost: 'bad' };
const LSN = { New: 'Not contacted', Contacted: 'Contacted', 'Proposal sent': 'Proposal sent', Won: 'Deal done', Lost: 'Rejected' };
const webLead = l => !l.src || l.src === 'website';
const lu = { tab: 'sales', st: '', q: '' };
/* What kind of business a name sounds like, for sheets that don't say. */
const BTYPES = [['Clinic and health', /\b(clinics?|hospitals?|dental|dentists?|doctors?|dr|physio\w*|pharma\w*|medicals?|health\w*|labs?|diagnostics?|eye|skin)\b/i], ['Restaurant and food', /\b(restaurants?|caf[eé]s?|kitchen|foods?|bakery|bakers|dhaba|pizza|sweets|catering|bistro)\b/i], ['Hotel and travel', /\b(hotels?|resorts?|travels?|tours?|holidays?|lodge)\b/i], ['Salon and beauty', /\b(salons?|beauty|spa|parlou?r|makeup|hair)\b/i], ['Gym and fitness', /\b(gyms?|fitness|yoga|crossfit)\b/i], ['Real estate', /\b(real ?estate|realty|realtors?|builders?|properties|property|developers?|constructions?|infra)\b/i], ['Education', /\b(schools?|academy|classes|coaching|institutes?|college|tuitions?|education)\b/i], ['Shop and retail', /\b(stores?|shops?|mart|traders?|boutique|jewell?ers?|electronics|furniture|fashion|supermarket)\b/i], ['Auto', /\b(motors?|cars?|garage|auto\w*|tyres?|bikes?)\b/i], ['Professional services', /\b(law|legal|advocates?|consult\w*|associates|accountants?|insurance|finance)\b/i]];
const guessType = s => BTYPES.find(([, re]) => re.test(s))?.[0] || 'Other';
const btypes = () => [...new Set([...S.leads.filter(l => !webLead(l)).map(l => l.t), ...BTYPES.map(b => b[0]), 'Other'].filter(Boolean))];
const digits = p => String(p || '').replace(/\D/g, '');
const waNo = p => { const d = digits(p).replace(/^0+/, ''); return d.length === 10 ? '91' + d : d };
const stSel = l => `<select class="lsel ${LST[l.st]}" data-lst="${l.id}" aria-label="Status of ${esc(l.c || l.n)}">${Object.keys(LSN).map(s => `<option value="${s}" ${s === l.st ? 'selected' : ''}>${LSN[s]}</option>`).join('')}</select>`;
/* Is a website lead's email genuine? Confirmed means the person typed back the code we emailed them. */
const mailOk = l => !webLead(l) || !l.e ? null : l.ev ? ['ok', 'Email confirmed', 'They typed back the code we emailed, so this address is really theirs.'] : l.ec === 'throwaway' ? ['bad', 'Throwaway email', 'This is a temporary inbox. The enquiry is probably not genuine.'] : ['', 'Not confirmed', 'They have not proved this address is theirs. It may still be genuine, so check before you rely on it.'];
const mailChip = l => { const m = mailOk(l); return m ? `<span class="chip mc ${m[0]}" title="${esc(m[2])}">${m[1]}</span>` : '' };
const lrow = l => `<div class="lr"><button type="button" class="hb" data-lo="${l.id}"><b>${esc(l.c || l.n)}</b><small>${[l.c && l.n, l.ci, webLead(l) && l.s].filter(Boolean).map(esc).join(' · ') || 'No contact person yet'}</small>${callLine(l) ? `<small class="cln">${callLine(l)}</small>` : ''}</button>${stSel(l)}
<span class="lct">${l.ph ? `<a href="tel:${esc(String(l.ph).replace(/[^\d+]/g, ''))}">${esc(l.ph)}</a>` : ''}${l.e ? `<a href="mailto:${esc(l.e)}">${esc(l.e)}</a>` : ''}${mailChip(l)}${l.ph || l.e ? '' : '<span class="muted">No phone or email</span>'}</span>
${waNo(l.ph).length > 9 ? `<a class="btn sm" href="https://wa.me/${waNo(l.ph)}" target="_blank" rel="noopener">WhatsApp</a>` : '<span class="hide-s"></span>'}<span class="muted small ld">${fmt(l.d)}</span></div>`;
const lvis = () => { const q = lu.q.trim().toLowerCase(); return S.leads.filter(l => webLead(l) === (lu.tab === 'web') && (!q || [l.c, l.n, l.ph, l.e, l.t, l.ci, l.notes, l.m].join(' ').toLowerCase().includes(q))) };
R.leads = () => { const n = w => S.leads.filter(l => webLead(l) === w).length;
  return `<div class="ph"><div><h1>Leads</h1><p>${lu.tab === 'web' ? 'People who filled in the contact form on thirdbots.com.' : 'Businesses your sales team is reaching out to, sorted by type of business.'}</p></div>
<div class="dact"><button class="btn" type="button" id="limp">${I('upload')}Import Excel</button><button class="btn ink" type="button" id="ladd">${I('plus')}Add lead</button></div></div>
<input type="file" id="lfile" accept=".xlsx,.csv" hidden>
<div class="tabs" role="tablist">${[['sales', 'Sales leads', n(false)], ['web', 'Website leads', n(true)]].map(([k, t, c]) => `<button type="button" role="tab" aria-selected="${lu.tab === k}" class="${lu.tab === k ? 'on' : ''}" data-lt="${k}">${t} <span class="muted">${c}</span></button>`).join('')}</div>
<div class="filt"><input type="search" id="lq" aria-label="Search leads" placeholder="Search business, person or phone" value="${esc(lu.q)}" style="max-width:270px;height:32px"><div class="lfs" id="lfs"></div></div><div id="ll"></div>` };
function drawLeads() {
  const box = $('#ll'); if (!box) return; const all = lvis(), is = k => l => !k || (k === 'call' ? toCall(l) : k === 'mail' ? !!l.ev : l.st === k), v = all.filter(is(lu.st));
  $('#lfs').innerHTML = [['', 'All'], ['call', 'To call today'], ...(lu.tab === 'web' ? [['mail', 'Email confirmed']] : []), ...Object.entries(LSN)].map(([k, n]) => `<button type="button" class="lf ${lu.st === k ? 'on' : ''}" data-lf="${k}">${n} <span>${all.filter(is(k)).length}</span></button>`).join('');
  $$('[data-lf]').forEach(b => b.onclick = () => { lu.st = b.dataset.lf; drawLeads() });
  if (!v.length) box.innerHTML = `<div class="card">${lu.q || lu.st ? empty('No leads match.', 'Clear the search, or choose All.') : lu.tab === 'web' ? empty('No website leads yet.', 'Anyone who fills in the contact form on thirdbots.com appears here.') : empty('No sales leads yet.', 'Press Add lead to type one in, or Import Excel to bring in a whole list.')}</div>`;
  else if (lu.tab === 'web') box.innerHTML = `<div class="card">${v.map(lrow).join('')}</div>`;
  else { const g = new Map(); v.forEach(l => { const t = l.t || 'Other'; g.set(t, [...(g.get(t) || []), l]) });
    box.innerHTML = [...g].sort((a, b) => (a[0] === 'Other') - (b[0] === 'Other') || a[0].localeCompare(b[0])).map(([t, l]) => `<section class="card lg"><div class="hd"><h3>${esc(t)}</h3><span class="muted small">${plural(l.length, 'business', 'businesses')}${l.some(x => x.st === 'Won') ? ` · ${plural(l.filter(x => x.st === 'Won').length, 'deal', 'deals')} done` : ''}</span></div>${l.sort((a, b) => (a.c || a.n).localeCompare(b.c || b.n)).map(lrow).join('')}</section>`).join('') }
  $$('[data-lo]', box).forEach(b => b.onclick = () => openLead(b.dataset.lo));
  $$('[data-lst]', box).forEach(s => s.onchange = async () => { const l = S.leads.find(x => x.id === s.dataset.lst), was = l.st; if (s.value === 'Won' && !wonAsk(l)) return drawLeads(); l.st = s.value; drawLeads(); counts();
    try { await api('PATCH', 'leads/' + l.id, { st: s.value }); if (l.st === 'Won') await wonNow(l); else toast(`${l.c || l.n}: ${LSN[l.st]}`) } catch (e) { l.st = was; drawLeads(); counts(); fail(e) } });
}
A.leads = () => { drawLeads(); $$('[data-lt]').forEach(b => b.onclick = () => { lu.tab = b.dataset.lt; lu.st = ''; go() }); $('#lq').oninput = e => { lu.q = e.target.value; drawLeads() };
  $('#ladd').onclick = () => openLead(); $('#limp').onclick = () => $('#lfile').click(); $('#lfile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) openImport(f) } };
const shutPeek = () => { $('#peek').classList.remove('on', 'wide'); $('#scrim').classList.remove('on') };
/* The panel for one lead, or for a new one. */
function openLead(id, st = 'New') {
  const l = id ? S.leads.find(x => x.id === id) : { n: '', c: '', e: '', ph: '', t: '', ci: '', st, notes: '', owner: ME.id, src: 'manual' }, web = webLead(l), pk = $('#peek');
  const f = (k, label, type = 'text', more = '') => `<label class="f">${label}<input type="${type}" data-l="${k}" value="${esc(l[k] || '')}" maxlength="200" ${more}></label>`;
  pk.classList.remove('wide'); pk.onpaste = pk.ondragover = pk.ondrop = null;
  pk.innerHTML = `<div class="ph2">${id ? (l.st === 'Won' ? 'Client' : web ? 'Website lead' : 'Sales lead') + `<span>·</span><b class="ell">${esc(lname(l))}</b>` : st === 'Won' ? 'New client' : 'New sales lead'}<span style="margin-left:auto"></span>${id && !web && canDel(l) ? `<button type="button" class="btn ghost sm" id="ldel">${I('trash')}Delete</button>` : ''}<button type="button" class="btn ghost sm" id="px" aria-label="Close">${I('x')}</button></div>
  <form class="pb2" id="lform">${id ? callBox(l) + '<h3 class="cdet">Details</h3>' : ''}${f('c', 'Business name')}${web ? '' : `<label class="f">Type of business<input type="text" data-l="t" list="ltypes" value="${esc(l.t || '')}" maxlength="60" placeholder="Leave empty and we’ll sort it by the name"></label><datalist id="ltypes">${btypes().map(t => `<option value="${esc(t)}">`).join('')}</datalist>`}
  <label class="f">Status<select data-l="st">${Object.entries(LSN).map(([k, n]) => `<option value="${k}" ${k === l.st ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  ${f('n', 'Contact person')}<div class="r2">${f('ph', 'Phone', 'tel')}${f('e', 'Email', 'email')}</div>${id && mailOk(l) ? `<p class="small muted mnote">${mailChip(l)} ${mailOk(l)[2]}</p>` : ''}${f('ci', 'City')}
  ${web && (l.m || l.s || l.w) ? `<div class="f"><span class="muted small">What they wrote</span><p>${esc([l.s, l.w].filter(Boolean).join(' · '))}</p><p>${esc(l.m)}</p></div>` : ''}
  <label class="f">Who is handling it<select data-l="owner"><option value="">Nobody yet</option>${S.team.filter(m => m.active || m.id === l.owner).map(m => `<option value="${m.id}" ${m.id === l.owner ? 'selected' : ''}>${esc(PEOPLE[m.id].name)}</option>`).join('')}</select></label>
  <label class="f">Notes<textarea data-l="notes" maxlength="5000" placeholder="Anything the team should know">${esc(l.notes || '')}</textarea></label></form>
  <div class="dfoot"><span></span><button type="button" class="btn" id="lno">Cancel</button><button type="submit" form="lform" class="btn ink" id="lok">${id ? 'Save changes' : I('plus') + 'Add lead'}</button></div>`;
  const val = () => Object.fromEntries($$('[data-l]', pk).map(i => [i.dataset.l, i.value.trim()])); let start = JSON.stringify(val());
  const calls = id && callsOn($('.calls', pk), id, now => { const s = $('[data-l=st]', pk), was = JSON.parse(start); if (s && s.value === was.st) s.value = now.st; start = JSON.stringify({ ...was, st: now.st }); go() });
  const close = () => { if ((JSON.stringify(val()) !== start || calls?.dirty?.()) && !confirm('Close without saving?')) return; delete cdraft[id]; shutPeek() };
  $('#px').onclick = $('#lno').onclick = $('#scrim').onclick = close;
  $('#lform').onsubmit = async e => { e.preventDefault(); const v = val(); if (!v.c && !v.n) return toast('Enter the business name'); if (!web && !v.t) v.t = guessType(v.c || v.n);
    const same = !id && S.leads.find(x => !webLead(x) && lkeys(x).some(k => lkeys(v).includes(k))); if (same && !confirm(`${same.c || same.n} is already in your leads. Add it anyway?`)) return;
    const won = v.st === 'Won' && l.st !== 'Won' || !id && v.st === 'Won'; if (won && !wonAsk(v)) return;
    const b = $('#lok'); b.disabled = true;
    try { if (calls?.dirty?.()) { await calls.save(); v.st = $('[data-l=st]', pk).value } if (id) { const was = JSON.parse(start), ch = Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== was[k])), now = await api('PATCH', 'leads/' + id, ch); Object.assign(S.leads.find(x => x.id === id) || {}, now) } else { S.leads.unshift(await api('POST', 'leads', v)); lu.tab = 'sales'; lu.st = '' } shutPeek(); toast(id ? 'Changes saved' : 'Lead added'); if (won) await wonNow(v); else go(); counts() } catch (er) { b.disabled = false; fail(er) } };
  if ($('#ldel')) $('#ldel').onclick = async () => { if (!confirm(`Delete ${l.c || l.n} with its call history${l.files?.length ? ' and files' : ''}?${cproj(l).length ? ' Its project and payments stay.' : ''} This can't be undone.`)) return; try { await api('DELETE', 'leads/' + id); S.leads = S.leads.filter(x => x.id !== id); shutPeek(); toast('Lead deleted'); go(); counts() } catch (e) { fail(e) } };
  pk.classList.add('on'); $('#scrim').classList.add('on'); (id ? $('#px') : $('[data-l=c]', pk)).focus();
}
/* What makes two leads the same: phone, email, or the same name in the same city. */
const lkeys = l => [digits(l.ph).length > 6 && 'p' + digits(l.ph).slice(-10), l.e && 'e' + l.e.toLowerCase(), l.c && 'c' + (l.c + '|' + (l.ci || '')).toLowerCase().replace(/\s+/g, ' ')].filter(Boolean);

/* Reads an .xlsx (a ZIP of XML) with what the browser has built in. Gives [{ name, rows }], every cell as text. */
async function readXlsx(file) {
  const buf = await file.arrayBuffer(), dv = new DataView(buf), td = new TextDecoder(), zip = new Map(), bad = () => new Error('This file could not be read. In Excel, choose Save as, then Excel Workbook (.xlsx).');
  let p = buf.byteLength - 22; while (p >= 0 && dv.getUint32(p, true) !== 0x06054b50) p--; if (p < 0) throw bad();
  for (let n = dv.getUint16(p + 10, true), o = dv.getUint32(p + 16, true); n--;) { const nl = dv.getUint16(o + 28, true); zip.set(td.decode(new Uint8Array(buf, o + 46, nl)), { how: dv.getUint16(o + 10, true), size: dv.getUint32(o + 20, true), at: dv.getUint32(o + 42, true) }); o += 46 + nl + dv.getUint16(o + 30, true) + dv.getUint16(o + 32, true) }
  const xml = async name => { const z = zip.get(name); if (!z) return null; const s = z.at + 30 + dv.getUint16(z.at + 26, true) + dv.getUint16(z.at + 28, true), raw = new Blob([new Uint8Array(buf, s, z.size)]);
    return new DOMParser().parseFromString(await (z.how ? new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))) : raw).text(), 'application/xml') };
  const tags = (d, t) => [...d.getElementsByTagNameNS('*', t)], text = e => tags(e, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');
  const book = await xml('xl/workbook.xml'), rels = await xml('xl/_rels/workbook.xml.rels'); if (!book || !rels) throw bad();
  const ss = await xml('xl/sharedStrings.xml'), shared = ss ? tags(ss, 'si').map(text) : [], out = [];
  for (const s of tags(book, 'sheet')) {
    const rid = [...s.attributes].find(a => a.localName === 'id')?.value, to = tags(rels, 'Relationship').find(r => r.getAttribute('Id') === rid)?.getAttribute('Target'); if (!to) continue;
    const d = await xml(to.startsWith('/') ? to.slice(1) : 'xl/' + to); if (!d) continue;
    out.push({ name: s.getAttribute('name'), rows: tags(d, 'row').slice(0, 5010).map(r => { const row = []; tags(r, 'c').forEach((c, n) => {
      const col = (c.getAttribute('r') || '').replace(/\d/g, ''), at = col ? [...col].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1 : n, t = c.getAttribute('t'), v = tags(c, 'v')[0]?.textContent ?? ''; if (at > 200) return;
      row[at] = (t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? text(c) : t === 'e' ? '' : !t || t === 'n' ? (/e/i.test(v) && Number.isSafeInteger(+v) ? String(+v) : v) : v).trim() }); return Array.from(row, x => x ?? '') }).filter(r => r.some(Boolean)) });
  }
  return out;
}
function readCsv(s) {
  s = s.replace(/^\uFEFF/, ''); const first = s.split('\n')[0], sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0], rows = []; let row = [], c = '', q = false;
  for (let i = 0; i < s.length; i++) { const x = s[i]; if (q) { if (x === '"') { if (s[i + 1] === '"') { c += x; i++ } else q = false } else c += x } else if (x === '"') q = true; else if (x === sep) { row.push(c.trim()); c = '' } else if (x === '\n') { row.push(c.trim()); rows.push(row); row = []; c = '' } else if (x !== '\r') c += x }
  row.push(c.trim()); rows.push(row); return rows.filter(r => r.some(Boolean));
}
/* The columns we look for, and the headings people give them. The first match wins, so the order matters. */
const LCOL = [['ph', 'Phone', /phone|mobile|contact ?(no|num)|whats ?app|\btel|\bcell\b|^(no|number)\.?$/i], ['e', 'Email', /e-?mail/i], ['st', 'Status', /status|stage|outcome|response/i], ['t', 'Type of business', /type|categor|industry|sector|segment|niche/i], ['n', 'Contact person', /person|owner|contact|full ?name|decision|\bpoc\b/i], ['c', 'Business name', /business|company|firm|shop|brand|organi[sz]ation|client|\bname\b/i], ['ci', 'City', /city|location|area|address|town|place/i], ['notes', 'Notes', /note|remark|comment|detail|description/i]];
const toStatus = s => { s = String(s || '').toLowerCase(); return !s || /\bnot?\b.*(contact|call)|un-?contact|pending|^new|^no$/.test(s) ? 'New' : /reject|lost|not interested|declin|refus|cancel/.test(s) ? 'Lost' : /deal|won|done|clos|convert|success/.test(s) ? 'Won' : /propos|quot/.test(s) ? 'Proposal sent' : /contact|call|spoke|talk|yes|follow|interest|progress|messag/.test(s) ? 'Contacted' : 'New' };
async function openImport(file) {
  let sheets; try { if (file.size > 8e6) throw new Error('This file is too big. The limit is 8 MB.'); toast('Reading the file…'); sheets = /\.csv$/i.test(file.name) ? [{ name: 'Sheet', rows: readCsv(await file.text()) }] : /\.xlsx$/i.test(file.name) ? await readXlsx(file) : null; if (!sheets) throw new Error('Choose an Excel (.xlsx) or CSV file. Old .xls files need Save as, then .xlsx.'); sheets = sheets.filter(s => s.rows.length); if (!sheets.length) throw new Error('This file has no rows in it.') } catch (e) { return fail(e instanceof RangeError ? new Error('This file could not be read.') : e) }
  const pk = $('#peek'); let si = sheets.reduce((b, s, n) => s.rows.length > sheets[b].rows.length ? n : b, 0), head, map, ready;
  const detect = () => { const rows = sheets[si].rows, hits = r => LCOL.filter(([, , re]) => r.some(c => c.length < 40 && re.test(c))).length; head = rows.slice(0, 10).reduce((b, r, n) => hits(r) > hits(rows[b]) ? n : b, 0); if (!hits(rows[head])) head = -1; // no headings: every row is a lead
    map = {}; const h = rows[head] || [], used = new Set(); LCOL.forEach(([k, , re]) => { const n = h.findIndex((c, x) => c && !used.has(x) && re.test(c)); if (n >= 0) { map[k] = n; used.add(n) } }) };
  const work = () => { const known = new Map(); btypes().forEach(t => known.set(t.toLowerCase(), t)); const seen = new Set(S.leads.filter(l => !webLead(l)).flatMap(lkeys)), get = (r, k) => map[k] == null ? '' : (r[map[k]] || '').slice(0, k === 'notes' ? 5000 : 200); let dup = 0, blank = 0; const list = [];
    sheets[si].rows.slice(head + 1).forEach(r => { const l = Object.fromEntries(LCOL.map(([k]) => [k, get(r, k)])); if (!l.c && !l.n) return blank++; const k = lkeys(l); if (k.some(x => seen.has(x))) return dup++; k.forEach(x => seen.add(x));
      const t = l.t.replace(/\s+/g, ' ').slice(0, 60); if (t && !known.has(t.toLowerCase())) known.set(t.toLowerCase(), t[0].toUpperCase() + t.slice(1)); l.t = t ? known.get(t.toLowerCase()) : guessType(l.c || l.n); l.st = toStatus(l.st); list.push(l) });
    ready = list.slice(0, 5000); return { dup, blank } };
  const draw = () => { const { dup, blank } = work(), h = head < 0 ? sheets[si].rows[0].map((c, x) => `Column ${x + 1}: ${c}`) : sheets[si].rows[head], g = new Map(); ready.forEach(l => g.set(l.t, (g.get(l.t) || 0) + 1)); const nameless = map.c == null && map.n == null;
    pk.innerHTML = `<div class="ph2">Import Excel<span>·</span><span class="small">${esc(file.name)}</span><span style="margin-left:auto"></span><button type="button" class="btn ghost sm" id="px" aria-label="Close">${I('x')}</button></div>
    <div class="pb2"><div><h2>${nameless ? 'Which column has the business name?' : ready.length ? `${plural(ready.length, 'lead', 'leads')} ready to add` : 'Nothing new to add'}</h2><p class="muted">${[dup && `${plural(dup, 'lead', 'leads')} skipped because ${dup === 1 ? 'it is' : 'they are'} already there`, blank && !nameless && `${plural(blank, 'row', 'rows')} skipped because ${blank === 1 ? 'it has' : 'they have'} no name`].filter(Boolean).join('. ') || (nameless ? 'Choose it below.' : 'Check the columns below, then add them.')}</p></div>
    ${sheets.length > 1 ? `<label class="f">Sheet<select id="lsh">${sheets.map((s, n) => `<option value="${n}" ${n === si ? 'selected' : ''}>${esc(s.name)} (${s.rows.length} rows)</option>`).join('')}</select></label>` : ''}
    ${ready.length ? `<div class="f"><span class="muted small">Sorted by type of business</span><div class="lfs">${[...g].sort((a, b) => b[1] - a[1]).map(([t, n]) => `<span class="chip">${esc(t)} ${n}</span>`).join('')}</div></div>
    <div class="f"><span class="muted small">First few leads</span><div class="card">${ready.slice(0, 5).map(l => `<div class="li"><span class="t"><b>${esc(l.c || l.n)}</b><small>${[l.t, l.c && l.n, l.ph, l.ci].filter(Boolean).map(esc).join(' · ')}</small></span><span class="chip ${LST[l.st]}">${LSN[l.st]}</span></div>`).join('')}</div></div>` : ''}
    <div class="f"><span class="muted small">Columns in your file</span><div class="props">${['c', 't', 'n', 'ph', 'e', 'ci', 'st', 'notes'].map(k => LCOL.find(c => c[0] === k)).map(([k, n]) => `<label for="lm-${k}">${n}</label><select id="lm-${k}" data-lm="${k}"><option value="">Not in this file</option>${h.map((c, x) => `<option value="${x}" ${map[k] === x ? 'selected' : ''}>${esc(c || 'Column ' + (x + 1))}</option>`).join('')}</select>`).join('')}</div></div></div>
    <div class="dfoot"><span></span><button type="button" class="btn" id="lno">Cancel</button><button type="button" class="btn ink" id="lgo" ${ready.length ? '' : 'disabled'}>Add ${plural(ready.length, 'lead', 'leads')}</button></div>`;
    $('#px').onclick = $('#lno').onclick = $('#scrim').onclick = shutPeek;
    $$('[data-lm]', pk).forEach(s => s.onchange = () => { const y = $('.pb2', pk).scrollTop; if (s.value === '') delete map[s.dataset.lm]; else map[s.dataset.lm] = +s.value; draw(); $('.pb2', pk).scrollTop = y });
    if ($('#lsh')) $('#lsh').onchange = e => { si = +e.target.value; detect(); draw() };
    $('#lgo').onclick = async () => { const b = $('#lgo'); b.disabled = true; b.textContent = 'Adding…'; try { if (new Blob([JSON.stringify(ready)]).size > 4e6) throw new Error('This list is too big to add in one go. Split it into two files.'); const r = await api('POST', 'leads/import', { rows: ready }); S.leads = [...r, ...S.leads]; Object.assign(lu, { tab: 'sales', st: '', q: '' }); shutPeek(); go(); counts(); toast(`${plural(r.length, 'lead', 'leads')} added`) } catch (e) { draw(); fail(e) } } };
  pk.onpaste = pk.ondragover = pk.ondrop = null; pk.classList.add('wide'); detect(); draw(); pk.classList.add('on'); $('#scrim').classList.add('on'); $('#px').focus();
}

/* ---------- Call history and clients ---------- */
/* A lead keeps every call (who, when, what was said) and the day to call again (nx). lc is its latest call.
   A client is a lead whose deal is done, so its contact, calls and notes are already there. Its projects point back with p.lead,
   and its payments are the money-in entries of those projects. */
const HOW = { call: 'Phone call', whatsapp: 'WhatsApp', meeting: 'Meeting', email: 'Email' };
const CRES = { spoke: ['', 'Spoke'], yes: ['ok', 'Interested'], none: ['warn', 'No answer'], no: ['bad', 'Not interested'] };
const lname = l => l.c || l.n;
const toCall = l => !!l.nx && l.nx <= dd(0) && l.st !== 'Lost';
const when = t => { const d = new Date(t); return `${fmt(iso(d))}, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` };
const fmtIn = s => fmt(s).replace(/^(Today|Tomorrow|Yesterday)$/, x => x.toLowerCase());
const nextCall = l => l.nx ? `<span class="${toCall(l) ? 'cdue' : ''}">${l.nx < dd(0) ? 'Call was due ' + fmtIn(l.nx) : 'Call again ' + (l.nx <= dd(1) ? fmtIn(l.nx) : 'on ' + fmt(l.nx))}</span>` : '';
const callLine = l => [nextCall(l), l.lc && `${CRES[l.lc.res]?.[1] || 'Called'} ${fmtIn(iso(new Date(l.lc.at)))}, ${esc(firstName(PEOPLE[l.lc.by]) || 'former member')}`].filter(Boolean).join(' · ');
const wonAsk = l => confirm(`Mark ${lname(l)} as Deal done? It will move to Clients with its own project.`);
/* A deal was just done: brings in the new client's project. */
async function wonNow(l) { await refresh(false); if (location.hash.startsWith('#leads') || location.hash.startsWith('#clients')) go(); toast(`${lname(l)} is now a client. See it in Clients.`) }

const callBox = l => `<section class="calls"><div class="chd"><h3>Call history</h3><span class="muted small" data-c="next">${nextCall(l)}</span></div>
<div class="clog"><div class="r2"><label class="f">How<select data-c="how">${Object.entries(HOW).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><label class="f">What happened<select data-c="res">${Object.entries(CRES).map(([k, [, n]]) => `<option value="${k}">${n}</option>`).join('')}</select></label></div>
<label class="f">What was said<textarea data-c="note" maxlength="2000" placeholder="So anyone on the team can take over"></textarea></label>
<div class="f"><span class="muted small">Call again on</span><div class="lfs cnx">${[[1, 'Tomorrow'], [3, 'In 3 days'], [7, 'Next week']].map(([n, t]) => `<button type="button" class="lf" data-cd="${dd(n)}">${t}</button>`).join('')}<input type="date" data-c="nx" min="${dd(0)}" aria-label="Call again on this date"></div></div>
<div class="cfoot"><button type="button" class="btn sm ink" data-c="save">Save call</button></div></div><div data-c="list"><p class="muted small">Loading…</p></div></section>`;
const cdraft = {}; // half-written calls by lead, so redrawing the page doesn't lose them
/* Wires one call box. done(lead) runs after a call is saved. Gives { dirty, save } so the panel around it can save a half-written call too. */
function callsOn(root, id, done) {
  const g = k => $(`[data-c=${k}]`, root), lead = () => S.leads.find(x => x.id === id); let list = null, busy = false;
  const chips = () => $$('[data-cd]', root).forEach(b => b.classList.toggle('on', b.dataset.cd === g('nx').value));
  const draw = () => { if (!root.isConnected || !g('list')) return; const l = lead(); g('next').innerHTML = l ? nextCall(l) : '';
    g('list').innerHTML = list.map(c => `<div class="crow">${av(c.by)}<div class="t"><div><b>${esc(PEOPLE[c.by]?.name || 'Former member')}</b> <span class="muted small">${HOW[c.how] || ''} · ${when(c.at)}</span> <span class="chip ${CRES[c.res]?.[0] || ''}">${CRES[c.res]?.[1] || ''}</span></div>${c.note ? `<p>${esc(c.note)}</p>` : ''}</div>${canDel(c) ? `<button type="button" class="btn ghost sm" data-cx="${c.id}" aria-label="Delete this call">${I('trash')}</button>` : ''}</div>`).join('') || '<p class="muted small">No calls yet. Save the first one above.</p>';
    $$('[data-cx]', root).forEach(b => b.onclick = async () => { if (!confirm("Delete this call from the history? This can't be undone.")) return; try { Object.assign(lead(), await api('DELETE', `leads/${id}/calls/${b.dataset.cx}`)); list = list.filter(c => c.id !== b.dataset.cx); draw(); done?.(lead()) } catch (e) { fail(e) } }) };
  $$('[data-cd]', root).forEach(b => b.onclick = () => { g('nx').value = g('nx').value === b.dataset.cd ? '' : b.dataset.cd; chips(); keep() }); g('nx').onchange = () => { chips(); keep() };
  const parts = ['how', 'res', 'note', 'nx'], keep = () => { cdraft[id] = Object.fromEntries(parts.map(k => [k, g(k).value])) };
  if (cdraft[id]) parts.forEach(k => { g(k).value = cdraft[id][k] }); chips(); g('how').onchange = g('res').onchange = g('note').oninput = keep;
  const save = async () => { if (busy) return; busy = true; g('save').disabled = true;
    try { const r = await api('POST', `leads/${id}/calls`, { how: g('how').value, res: g('res').value, note: g('note').value.trim(), nx: g('nx').value }); Object.assign(lead(), r.lead); list = [r.call, ...(list || [])]; delete cdraft[id]; if (g('note')) { g('note').value = g('nx').value = ''; chips() } draw(); done?.(lead()) }
    finally { busy = false; if (g('save')) g('save').disabled = false } };
  g('save').onclick = () => save().then(() => toast('Call saved')).catch(fail);
  api('GET', `leads/${id}/calls`).then(r => { list = r; draw() }).catch(e => { if (g('list')) g('list').innerHTML = `<p class="muted small">${esc(e.message)}</p>` });
  return { dirty: () => !!(g('note').value.trim() || g('nx').value), save };
}

const cl = { id: '', q: '' };
const clients = () => S.leads.filter(l => l.st === 'Won').sort((a, b) => lname(a).localeCompare(lname(b)));
const cproj = l => S.projects.filter(p => p.lead === l.id);
const cmoney = l => { const ids = cproj(l).map(p => p.id), m = S.money.filter(e => ids.includes(e.pj)), sum = k => m.filter(e => e.k === k).reduce((s, e) => s + e.amt, 0); return { list: m.filter(e => e.k === 'income'), got: sum('income'), spent: sum('expense'), left: Math.max(0, (l.val || 0) - sum('income')) } };
const ctasks = l => { const ids = cproj(l).map(p => p.id); return S.tasks.filter(t => ids.includes(t.pj)) };
R.clients = () => {
  const l = cl.id && S.leads.find(x => x.id === cl.id); if (l) return clientPage(l);
  const all = clients(), owed = all.reduce((s, c) => s + cmoney(c).left, 0);
  return `<div class="ph"><div><h1>Clients</h1><p>Businesses whose deal is done, each with its project, files, payments and notes.</p></div><button class="btn ink" type="button" id="cadd">${I('plus')}Add client</button></div>
  ${cl.id ? '<p class="muted" style="margin-bottom:14px">That client was removed, or its deal is no longer marked done.</p>' : ''}
  ${all.length ? `<div class="filt"><input type="search" id="cq" aria-label="Search clients" placeholder="Search clients" value="${esc(cl.q)}" style="max-width:270px;height:32px">${owed ? `<span class="muted small">${rs(owed)} still to be paid in total</span>` : ''}</div>` : ''}<div id="clist"></div>`;
};
function drawClients() {
  const box = $('#clist'); if (!box) return; const q = cl.q.trim().toLowerCase(), v = clients().filter(l => !q || [l.c, l.n, l.ph, l.e, l.t, l.ci].join(' ').toLowerCase().includes(q));
  box.innerHTML = `<div class="card">${v.map(l => { const m = cmoney(l), open = ctasks(l).filter(t => t.s !== 'done').length;
    return `<a class="cr" href="#clients/${l.id}"><span class="t"><b>${esc(lname(l))}</b><small>${[l.t, l.ci].filter(Boolean).map(esc).join(' · ') || 'Client'}</small></span><span class="cs"><small>Open tasks</small>${open}</span><span class="cs"><small>Received</small>${rs(m.got)}</span><span class="cs"><small>Still to pay</small>${l.val ? (m.left ? `<span class="cdue">${rs(m.left)}</span>` : 'Paid') : '–'}</span>${av(l.owner)}</a>` }).join('') || (q ? empty('No clients match.', 'Try another name.') : empty('No clients yet.', 'When you mark a lead as Deal done, it appears here with its own project.'))}</div>`;
}
function clientPage(l) {
  const m = cmoney(l), ps = cproj(l), free = S.projects.filter(p => !p.lead), files = l.files || [], wa = waNo(l.ph), pc = l.val ? Math.min(100, Math.round(m.got / l.val * 100)) : 0;
  return `<a class="back" href="#clients">← All clients</a>
  <div class="ph"><div><h1>${esc(lname(l))}</h1><p>${[l.t, l.c && l.n, l.ci, l.owner && PEOPLE[l.owner] && 'handled by ' + PEOPLE[l.owner].name].filter(Boolean).map(esc).join(' · ')}</p></div><div class="dact">${l.ph ? `<a class="btn" href="tel:${esc(String(l.ph).replace(/[^\d+]/g, ''))}">Call</a>` : ''}${wa.length > 9 ? `<a class="btn" href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}${l.e ? `<a class="btn" href="mailto:${esc(l.e)}">Email</a>` : ''}<button type="button" class="btn" id="cedit">Edit details</button></div></div>
  <div class="g2 cg"><div class="stack">
   ${ps.map(p => { const ts = S.tasks.filter(t => t.pj === p.id), open = ts.filter(t => t.s !== 'done'), n = ts.length - open.length, k = ts.length ? Math.round(n / ts.length * 100) : 0;
    return `<div class="card"><div class="hd"><h3>Project: ${esc(p.name)}</h3><button type="button" class="btn sm" data-ctask="${p.id}">${I('plus')}Add task</button></div>${ts.length ? `<div class="bd cpr"><div class="prog"><i style="width:${k}%"></i></div><small class="muted">${n} of ${ts.length} tasks done</small></div>` : ''}<div>${open.slice(0, 6).map(trow).join('') || (ts.length ? empty('Every task is done.', 'Add another when there is more to do.') : empty('No tasks yet.', 'Add the first thing to do for this client.'))}</div>${ts.length ? `<div class="cmore"><button type="button" class="btn ghost sm" data-cgo="${p.id}">${open.length > 6 ? `See all ${open.length} open tasks` : 'Open in Tasks'}</button></div>` : ''}</div>` }).join('')}
   ${ps.length ? '' : `<div class="card"><div class="hd"><h3>Project</h3></div><div class="bd stack"><p class="muted">This client has no project yet. Tasks and payments are kept in its project.</p><div class="dact"><button type="button" class="btn sm ink" id="cnewp">${I('plus')}Start a project</button>${free.length ? `<select id="clinkp" aria-label="Use a project you already have" style="width:auto;height:30px"><option value="">Or use one you have…</option>${free.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>` : ''}</div></div></div>`}
   <div class="card"><div class="hd"><h3>Payments</h3>${ps.length ? `<button type="button" class="btn sm" id="cpay">${I('plus')}Add payment</button>` : ''}</div>
    <div class="cpay"><div><small>Deal amount</small>${l.val ? `<b>${rs(l.val)}</b>` : ''}<button type="button" class="btn ghost sm" id="cval">${l.val ? 'Change' : 'Set amount'}</button></div><div><small>Received</small><b class="mon-in">${rs(m.got)}</b></div><div><small>Still to pay</small><b>${l.val ? rs(m.left) : '–'}</b></div></div>
    ${l.val ? `<div class="bd cpr"><div class="prog"><i style="width:${pc}%"></i></div></div>` : ''}
    <div>${m.list.map(e => `<button type="button" class="li" data-cmon="${e.id}"><span class="t"><b>${esc(e.desc || e.cat)}</b><small>${fmt(e.d)} · ${esc(e.m || e.cat)}</small></span><b class="mon-in">+${rs(e.amt)}</b></button>`).join('') || empty('No payments yet.', 'They show up in Money too.')}</div>${m.spent ? `<p class="muted small cspent">${rs(m.spent)} spent on this client so far.</p>` : ''}</div>
   <div class="card"><div class="hd"><h3>Files</h3><button type="button" class="btn sm" id="cfb">${I('upload')}Add files</button></div><input type="file" id="cfile" multiple hidden><div>${files.map(f => `<div class="li">${I('file')}<span class="t"><b><a href="/api/files/${esc(f.id)}" target="_blank" rel="noopener">${esc(f.name)}</a></b><small>${kb(f.size)}</small></span><button type="button" class="btn ghost sm" data-cfx="${esc(f.id)}" aria-label="Remove ${esc(f.name)}">${I('trash')}</button></div>`).join('') || empty('No files yet.', 'Add the agreement, logo or anything they send. Up to 4 MB each.')}</div></div>
  </div><div class="stack">
   <div class="card"><div class="hd"><h3>Notes</h3><span class="muted small" id="cnst"></span></div><div class="bd"><textarea id="cnotes" aria-label="Notes" maxlength="5000" rows="6" placeholder="What they want, what was promised, who decides">${esc(l.notes || '')}</textarea></div></div>
   <div class="card"><div class="bd" id="ccalls">${callBox(l)}</div></div>
  </div></div>`;
}
A.clients = () => {
  const l = cl.id && S.leads.find(x => x.id === cl.id);
  if (!l) { drawClients(); $('#cadd').onclick = () => openLead(null, 'Won'); if ($('#cq')) $('#cq').oninput = e => { cl.q = e.target.value; drawClients() }; return }
  const here = () => location.hash === '#clients/' + l.id, redraw = () => { if (here()) { const y = $('#mn').scrollTop, w = scrollY; go(); $('#mn').scrollTop = y; scrollTo(0, w) } }, set = async (ch, msg) => { Object.assign(S.leads.find(x => x.id === l.id), await api('PATCH', 'leads/' + l.id, ch)); toast(msg); redraw() };
  const calls = callsOn($('#ccalls'), l.id); cl.dirty = () => here() && calls.dirty();
  $('#cedit').onclick = () => openLead(l.id);
  $$('[data-ctask]').forEach(b => b.onclick = () => openTask(null, { id: null, t: '', s: 'todo', p: 2, a: ME.id, d: '', l: '', pj: b.dataset.ctask, desc: '', img: [] }));
  $$('[data-cgo]').forEach(b => b.onclick = () => { ui.pj = b.dataset.cgo; location.hash = 'tasks' });
  $$('[data-cmon]').forEach(b => b.onclick = () => openMoney(S.money.find(e => e.id === b.dataset.cmon)));
  if ($('#cpay')) $('#cpay').onclick = () => openMoney(null, 'income', { pj: cproj(l)[0].id });
  if ($('#cnewp')) $('#cnewp').onclick = async () => { try { S.projects.push(await api('POST', 'projects', { name: lname(l).slice(0, 80), color: PCOL[S.projects.length % PCOL.length], lead: l.id })); index(); toast('Project started'); redraw() } catch (e) { fail(e) } };
  if ($('#clinkp')) $('#clinkp').onchange = async e => { const p = S.projects.find(x => x.id === e.target.value); if (!p) return; try { await api('PATCH', 'projects/' + p.id, { lead: l.id }); p.lead = l.id; toast('Project linked'); redraw() } catch (er) { fail(er) } };
  $('#cval').onclick = () => { const s = prompt(`Deal amount for ${lname(l)}, in rupees`, l.val || ''); if (s === null) return; const v = s.trim() ? Number(s.replace(/[₹,\s]/g, '')) : 0; if (!(v >= 0 && v < 1e10)) return toast('Enter an amount, like 25000'); set({ val: Math.round(v * 100) / 100 }, 'Deal amount saved').catch(fail) };
  $('#cfb').onclick = () => $('#cfile').click();
  $('#cfile').onchange = async e => { const list = [...e.target.files]; e.target.value = ''; if (!list.length) return; const b = $('#cfb'); b.disabled = true; b.textContent = 'Uploading…'; const ids = [];
    for (const f of list) try { ids.push((await upload(f, 'client-file')).id) } catch (er) { fail(er) }
    try { if (ids.length) await set({ files: [...(S.leads.find(x => x.id === l.id).files || []).map(f => f.id), ...ids] }, plural(ids.length, 'file', 'files') + ' added') } catch (er) { fail(er) } if (b.isConnected) redraw() };
  $$('[data-cfx]').forEach(b => b.onclick = () => { const f = (l.files || []).find(x => x.id === b.dataset.cfx); if (confirm(`Remove ${f.name}? This can't be undone.`)) set({ files: l.files.filter(x => x !== f).map(x => x.id) }, 'File removed').catch(fail) });
  $('#cnotes').oninput = e => { const v = e.target.value; $('#cnst').textContent = 'Saving…'; later('client-' + l.id, async () => { await api('PATCH', 'leads/' + l.id, { notes: v.trim() }); const x = S.leads.find(y => y.id === l.id); if (x) x.notes = v.trim(); if (here() && $('#cnst')) $('#cnst').textContent = 'Saved' }) };
};

/* What the morning summary says to this person: their tasks, the leads they should call, and new website enquiries. */
function dayText() {
  const t = S.tasks.filter(x => x.s !== 'done' && x.a === ME.id && x.d), due = t.filter(x => x.d === dd(0)).length, late = t.filter(x => x.d < dd(0)).length, calls = callsToday().length, enq = S.leads.filter(l => webLead(l) && l.st === 'New').length;
  return [due && plural(due, 'task', 'tasks') + ' due', late && `${late} overdue`, calls && plural(calls, 'lead', 'leads') + ' to call', enq && plural(enq, 'new enquiry', 'new enquiries')].filter(Boolean).join(', ');
}
const callsToday = () => S.leads.filter(l => toCall(l) && (!l.owner || l.owner === ME.id)).sort((a, b) => a.nx.localeCompare(b.nx));
async function sendMorning() {
  if (push.state !== 'on') { location.hash = 'inbox'; return toast('Turn on notifications here first') }
  if (!dayText()) return toast('Nothing needs you today, so there is no summary to send');
  try { await api('POST', 'push/morning'); toast('Sent to your phone and other devices') } catch (e) { fail(e) }
}

/* ---------- Settings ---------- */
const SETT = [['brand', 'Brand'], ['contact', 'Contact'], ['social', 'Social'], ['seo', 'SEO'], ['style', 'Brand style'], ['access', 'Team access']];
const fld = (k, l, t = 'text', ph = '') => `<label class="f">${l}<input type="${t}" data-set="${k}" value="${esc(S.settings[k] || '')}" placeholder="${ph}"></label>`;
R.settings = () => `<div class="ph"><div><h1>Settings</h1><p>Brand, contact details, social links, search and who can sign in.</p></div>${ui.set !== 'access' && ui.set !== 'style' && canEdit() ? '<button class="btn ink" id="ssave">Save changes</button>' : ''}</div>
<div class="tabs" role="tablist">${SETT.map(([k, n]) => `<button role="tab" aria-selected="${ui.set === k}" class="${ui.set === k ? 'on' : ''}" data-st="${k}">${n}</button>`).join('')}</div>${!canEdit() && ui.set !== 'access' ? roNote('settings') : ''}<div id="stb">${ST_[ui.set]()}</div>`;
const ST_ = {
  brand: () => `<div class="form">${fld('name', 'Brand name')}${fld('tagline', 'Tagline')}<div class="f"><span class="muted small">Logo</span><div class="drop"><span class="logo" style="font-size:28px">${MK}${esc(S.settings.name || 'Thirdbots')}</span><span>The logo is part of the website code, so it can’t be changed here.</span></div></div></div>`,
  contact: () => `<div class="form">${fld('email', 'Contact email', 'email')}<div class="r2">${fld('phone', 'Phone', 'text', '+91 …')}${fld('whatsapp', 'WhatsApp', 'text', 'Optional')}</div>${fld('address', 'Business address', 'text', 'Shown in the footer and legal pages')}</div>`,
  social: () => `<div class="form">${fld('insta', 'Instagram', 'url', 'https://instagram.com/…')}${fld('linkedin', 'LinkedIn', 'url', 'https://linkedin.com/company/…')}${fld('x', 'X', 'url', 'https://x.com/…')}${fld('youtube', 'YouTube', 'url', 'https://youtube.com/@…')}<p class="muted small">Filled links appear as icons in the website footer.</p></div>`,
  seo: () => `<div class="form">${fld('title', 'Page title')}<label class="f">Meta description<textarea data-set="desc" maxlength="400">${esc(S.settings.desc)}</textarea></label><div class="f"><span class="muted small">Google preview</span><div class="serp" id="serp"></div></div></div>`,
  style: () => `<div class="form"><div class="f"><span class="muted small">Colours</span><div class="swatches">${[['Ivory', '#f6f4ef'], ['Card', '#fbfaf7'], ['Ink', '#141413'], ['Muted', '#6b6862'], ['Sage', '#aab3a0'], ['Sand', '#d4c7b2']].map(([n, c]) => `<span class="swt"><i style="background:${c}"></i>${n}<code class="small muted">${c}</code></span>`).join('')}</div></div>
  <div class="r2"><div class="f"><span class="muted small">Headline font</span><b class="serif" style="font-size:24px;font-weight:400">Instrument Serif</b></div><div class="f"><span class="muted small">Body font</span><b style="font-weight:500">Geist</b></div></div>
  <div class="card bd" style="text-align:center"><span class="serif" style="font-size:34px">Intelligent agents and websites.</span><p class="muted" style="margin-top:6px">Body text in Geist looks like this.</p><span class="btn ink" style="margin-top:12px">Book a call</span></div><p class="muted small">The brand style is a reference for the team. Colours and fonts are set in the website code.</p></div>`,
  access: () => `<div class="form" style="max-width:760px">${isAdmin() ? `<form id="invf" style="display:flex;gap:8px;flex-wrap:wrap"><input type="email" id="inv" placeholder="Work or personal email" required style="flex:1;min-width:200px"><input type="text" id="invn" placeholder="Name" style="width:150px"><select id="invr" style="width:120px"><option value="member">Member</option><option value="editor">Editor</option><option value="admin">Admin</option></select><button class="btn ink" type="submit">Invite</button></form>` : '<p class="muted">Only admins can invite people or change roles.</p>'}
  <div class="card">${S.team.filter(m => m.active).map(m => `<div class="li">${av(m.id)}<span class="t"><b data-nm="${m.id}">${esc(PEOPLE[m.id].name)}${m.id === ME.id ? ' (you)' : ''}${isAdmin() || m.id === ME.id ? ` <button class="btn ghost sm" type="button" data-ren="${m.id}" aria-label="Change name of ${esc(PEOPLE[m.id].name)}" style="height:24px;padding:0 8px;margin-left:4px;font-weight:400">Edit name</button>` : ''}</b><small>${esc(m.email)}${/@thirdbots\.com$/i.test(m.email) ? '' : ' (personal)'} · ${m.signed_up ? 'Signed in' : 'Invited, not signed in yet'}</small></span>${isAdmin() ? `<select data-role="${m.id}" style="width:110px;height:30px">${['admin', 'editor', 'member'].map(r => `<option value="${r}" ${r === m.role ? 'selected' : ''}>${r[0].toUpperCase() + r.slice(1)}</option>`).join('')}</select>${m.id !== ME.id ? `<button class="btn ghost sm" data-act="${m.id}">Remove</button>` : ''}` : `<span class="chip">${m.role}</span>`}</div>`).join('')}</div>
  <p class="muted small">Admins change everything, including who has access. Editors also change the settings. Members use tasks, chat, projects, docs and leads. Invite a @thirdbots.com or a personal email such as Gmail. Invited people create their account on the sign-in page with that same email, or use Continue with Google if it is a Google account. Remove someone and they lose access at once and leave this list. To bring them back, invite the same email again.</p></div>`,
};
A.settings = () => {
  $$('[data-st]').forEach(b => b.onclick = () => { ui.set = b.dataset.st; go() });
  const serp = () => { const e = $('#serp'); if (e) e.innerHTML = `<small>thirdbots.com</small><b>${esc(S.settings.title)}</b><p>${esc(S.settings.desc)}</p>` }; serp();
  const changed = {};
  $$('[data-set]').forEach(i => { i.disabled = !canEdit(); i.oninput = () => { S.settings[i.dataset.set] = i.value; changed[i.dataset.set] = i.value; serp() } });
  const sb = $('#ssave'); if (sb) sb.onclick = async () => { if (!Object.keys(changed).length) return toast('Nothing to save'); try { await api('PUT', 'settings', changed); Object.keys(changed).forEach(k => delete changed[k]); toast('Settings saved') } catch (e) { fail(e) } };
  const f = $('#invf'); if (f) f.onsubmit = async e => { e.preventDefault(); const email = $('#inv').value.trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast('Enter a valid email address');
    const back = S.team.some(m => !m.active && m.email.toLowerCase() === email);
    try { await api('POST', 'team', { email, role: $('#invr').value, name: $('#invn').value.trim() || undefined }); toast(back ? `${email} has access again` : `${email} can now create an account and sign in`); await refresh() } catch (e) { fail(e) } };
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
  $$('[data-act]').forEach(b => b.onclick = async () => { const m = S.team.find(x => x.id === b.dataset.act); if (!confirm(`Remove ${m.email}? They won't be able to open the workspace. Their tasks and messages stay.`)) return;
    try { await api('PATCH', 'team/' + m.id, { active: false }); toast(`${m.email} removed`); await refresh() } catch (e) { fail(e) } });
};

/* ---------- Tasks ---------- */
R.tasks = () => `<div class="ph"><div><h1>Tasks</h1><p>${ui.view === 'history' ? 'Finished tasks, newest first. Reopen one to put it back in To do.' : 'Everything the team is working on. Finished tasks move to Task history.'}</p></div><div style="display:flex;gap:8px;flex-wrap:wrap"><div class="seg">${[['board', 'Board'], ['list', 'List'], ['history', 'Task history']].map(([k, n]) => `<button class="${ui.view === k ? 'on' : ''}" data-v="${k}">${n}</button>`).join('')}</div><button class="btn ink" id="newt">${I('plus')}New task</button></div></div>
<div id="pushbox" data-at="tasks"></div>
<div class="filt"><button class="btn sm ${ui.mine ? 'ink' : ''}" id="mine">Assigned to me</button><select id="fpj" style="width:auto;height:28px;font-size:12.5px"><option value="">All projects</option>${Object.entries(PJ).map(([k, [n]]) => `<option value="${k}" ${ui.pj === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>${ui.view === 'history' ? `<input type="search" id="hq" aria-label="Search Task history" placeholder="Search finished tasks" value="${esc(ui.hq)}" style="max-width:240px;height:28px">` : ui.view === 'board' ? '<span class="muted small hide-s">Drag cards between columns to change their status.</span>' : ''}</div>
<div id="tw"></div>`;
const vis = () => S.tasks.filter(t => (!ui.mine || t.a === ME.id) && (!ui.pj || t.pj === ui.pj));
const card = t => `<button class="tc" type="button" draggable="true" data-task="${t.id}"><span class="id">TB-${t.id}</span><b>${esc(t.t)}</b><span class="meta"><span class="pr p${t.p}" title="Priority"><i></i><i></i><i></i></span>${t.l ? `<span class="chip">${esc(t.l)}</span>` : ''}${t.img?.length ? `<span class="imgn" title="${t.img.length} image${t.img.length === 1 ? '' : 's'}">${I('img')}${t.img.length}</span>` : ''}${t.voice?.length ? `<span class="imgn" title="${t.voice.length} voice note${t.voice.length === 1 ? '' : 's'}">${I('mic')}${t.voice.length}</span>` : ''}${t.d ? `<span class="due ${t.d < dd(0) && t.s !== 'done' ? 'late' : ''}">${fmt(t.d)}</span>` : ''}${av(t.a)}</span></button>`;
/* Finished tasks leave the board and the list, and are kept here by the day they were done. */
const setSt = (t, s) => { if (s !== t.s) t.done = s === 'done' ? new Date().toISOString() : null; t.s = s };
const movedTo = t => t.s === 'done' ? `TB-${t.id} is done and in Task history` : `TB-${t.id} moved to ${stName(t.s)}`;
function drawHistory(w) {
  const q = ui.hq.trim().toLowerCase(), all = vis().filter(t => t.s === 'done' && (!q || `tb-${t.id} ${t.t} ${PEOPLE[t.a]?.name || ''}`.toLowerCase().includes(q))).sort((a, b) => (b.done || '').localeCompare(a.done || '') || b.id - a.id);
  const days = new Map(); all.slice(0, ui.hn).forEach(t => { const d = t.done ? iso(new Date(t.done)) : ''; days.set(d, [...(days.get(d) || []), t]) });
  w.innerHTML = [...days].map(([d, l]) => `<h2 class="dday">${d ? dayName(d) : 'Earlier'}</h2><div class="card lst">${l.map(t => `<div class="li"><span class="st done"></span><button type="button" class="t hb" data-task="${t.id}"><b>${esc(t.t)}</b><small>TB-${t.id}${PJ[t.pj] ? ' · ' + esc(PJ[t.pj][0]) : ''}${t.done ? ' · done at ' + clock(t.done) : ''}</small></button><button type="button" class="btn sm" data-reopen="${t.id}">Reopen</button>${av(t.a)}</div>`).join('')}</div>`).join('')
    + (all.length > ui.hn ? `<p style="margin-top:14px"><button type="button" class="btn" id="hmore">Show older tasks</button></p>` : '')
    || `<div class="card">${q || ui.mine || ui.pj ? empty('No finished tasks match.', 'Clear the search or filters to see everything.') : empty('Nothing finished yet.', 'When a task is marked done, it moves here.')}</div>`;
  const more = $('#hmore'); if (more) more.onclick = () => { ui.hn += 60; drawHistory(w) };
  $$('[data-reopen]', w).forEach(b => b.onclick = async () => { const t = S.tasks.find(x => x.id == b.dataset.reopen), was = t.done; b.disabled = true; setSt(t, 'todo');
    try { await api('PATCH', 'tasks/' + t.id, { s: 'todo' }); toast(`TB-${t.id} is back in To do`) } catch (e) { t.s = 'done'; t.done = was; fail(e) } drawTasks(); counts() });
}
function drawTasks() {
  const w = $('#tw'); if (!w) return; const v = vis();
  if (!S.tasks.length) { w.innerHTML = `<div class="card">${empty('No tasks yet.', 'Press New task to add the first one.')}</div>`; return }
  if (ui.view === 'history') return drawHistory(w);
  if (ui.view === 'board') {
    w.innerHTML = `<div class="board">${ST.map(([k, n]) => { const c = v.filter(t => t.s === k); if (k === 'done') return `<div class="col fin" data-col="done"><div class="colh"><span class="st done"></span>Done</div><p>Drop a card here when it’s finished. It moves to Task history.</p><button type="button" class="btn sm" id="tohist">Task history <span class="muted">${c.length}</span></button></div>`; return `<div class="col" data-col="${k}"><div class="colh"><span class="st ${k}"></span>${n}<span class="ct">${c.length}</span><button class="btn ghost sm add" data-addin="${k}" aria-label="Add task to ${n}">${I('plus')}</button></div>${c.map(card).join('')}</div>` }).join('')}</div>`;
    $$('.tc').forEach(c => c.ondragstart = e => e.dataTransfer.setData('text', c.dataset.task));
    $$('.col').forEach(col => { col.ondragover = e => { e.preventDefault(); col.classList.add('drag') }; col.ondragleave = () => col.classList.remove('drag'); col.ondrop = async e => { e.preventDefault(); col.classList.remove('drag'); const t = S.tasks.find(x => x.id == e.dataTransfer.getData('text')); if (!t || t.s === col.dataset.col) return; const before = t.s, was = t.done; setSt(t, col.dataset.col); drawTasks(); counts();
      try { await api('PATCH', 'tasks/' + t.id, { s: t.s }); toast(movedTo(t)) } catch (er) { t.s = before; t.done = was; drawTasks(); fail(er) } } });
    $('#tohist').onclick = () => { ui.view = 'history'; go() };
    $$('[data-addin]').forEach(b => b.onclick = () => newTask(b.dataset.addin));
  } else w.innerHTML = ST.filter(([k]) => k !== 'done').map(([k, n]) => { const c = v.filter(t => t.s === k); return c.length ? `<div class="card lst" style="margin-bottom:12px"><div class="hd"><h3 style="display:flex;align-items:center;gap:8px"><span class="st ${k}"></span>${n} <span class="muted">${c.length}</span></h3></div>${c.map(trow).join('')}</div>` : '' }).join('') || `<div class="card">${ui.mine || ui.pj ? empty('No open tasks match.', 'Clear the filters to see everything.') : empty('No open tasks.', 'Everything is done. Finished tasks are in Task history.')}</div>`;
}
A.tasks = () => { drawPush(); drawTasks(); $$('[data-v]').forEach(b => b.onclick = () => { ui.view = b.dataset.v; go() }); $('#mine').onclick = () => { ui.mine = !ui.mine; go() }; $('#fpj').onchange = e => { ui.pj = e.target.value; go() }; $('#newt').onclick = () => newTask('todo'); const hq = $('#hq'); if (hq) hq.oninput = () => { ui.hq = hq.value; drawTasks() } };
function newTask(s) { openTask(null, { id: null, t: '', s, p: 2, a: ME.id, d: '', l: '', pj: ui.pj || '', desc: '', img: [] }) }

/* Recordings that are being saved to a task, or could not be. Kept by task number, so closing the panel doesn't lose them. */
const voiceQ = new Map();
let peekTask = null;

/* task side panel. A new task is created on the server once it has a title. */
let creating = null;
function openTask(id, draft) {
  const t = draft || S.tasks.find(x => x.id == id); if (!t) { if (id) toast(`TB-${id} was not found`); return }
  stopRec(); peekTask = t; t.voice = t.voice || [];
  const opt = (pairs, cur) => pairs.map(([k, n]) => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>${esc(n)}</option>`).join('');
  $('#peek').classList.remove('wide');
  $('#peek').innerHTML = `<div class="ph2">${t.id ? 'TB-' + t.id : 'New task'}${PJ[t.pj] ? `<span>·</span>${esc(PJ[t.pj][0])}` : ''}${t.id ? `<button class="btn ghost sm" style="margin-left:auto" id="pdel">${I('trash')}Delete</button>` : '<span style="margin-left:auto"></span>'}<button class="btn ghost sm" id="px" aria-label="Close">${I('x')}</button></div>
  <div class="pb2"><label class="sr" for="ptt">Title</label><textarea id="ptt" class="serif" style="font-size:26px;border:0;padding:0;min-height:0;background:transparent;line-height:1.15" rows="2" maxlength="300" placeholder="Task title">${esc(t.t)}</textarea>
  <div class="props"><span>Status</span><select data-p="s">${opt(ST, t.s)}</select>
  <span>Assignee</span><select data-p="a">${opt([['', 'Unassigned'], ...S.team.filter(m => m.active || m.id === t.a).map(m => [m.id, PEOPLE[m.id].name])], t.a)}</select>
  <span>Priority</span><select data-p="p">${opt([['0', 'None'], ['1', 'Low'], ['2', 'Medium'], ['3', 'Urgent']], String(t.p))}</select>
  <span>Due</span><input type="date" data-p="d" value="${esc(t.d)}">
  <span>Project</span><select data-p="pj">${opt([['', 'No project'], ...Object.entries(PJ).map(([k, [n]]) => [k, n])], t.pj)}</select>
  <span>Label</span><input type="text" data-p="l" maxlength="40" value="${esc(t.l)}" placeholder="e.g. Design"></div>
  <label class="f">Description<textarea data-p="desc" placeholder="Add details, links or a checklist">${esc(t.desc)}</textarea></label>
  <div class="f"><span class="muted small">Images</span><div class="timgs" id="timgs"></div><input type="file" id="timf" accept="image/png,image/jpeg,image/webp" multiple hidden></div>
  <div class="f"><span class="muted small">Voice notes</span><div id="tvl"></div><div class="tcvr" id="tvr"></div><button type="button" class="btn sm" id="tvadd">${I('mic')}Record a voice note</button></div>
  <div id="pcm">${t.id ? '<p class="muted small">Loading comments…</p>' : '<div style="display:flex;gap:8px;justify-content:flex-end;align-items:center"><span class="muted small" style="margin-right:auto">Comments open after the task is created.</span><button type="button" class="btn" id="pcancel">Cancel</button><button type="button" class="btn ink" id="pcreate">' + I('plus') + 'Create task</button></div>'}</div></div>`;
  const dirtyFields = new Set();
  const save = field => { if (!t.id) return; if (field) dirtyFields.add(field); later('task-' + (t.id || 'new'), async () => {
    if (!t.id) {
      if (!t.t.trim() || creating) return;
      creating = api('POST', 'tasks', t);
      try { const r = await creating; Object.assign(t, r); S.tasks.push(t); $('.ph2').firstChild.textContent = 'TB-' + t.id; loadComments(t); counts() } finally { creating = null }
    } else { const patch = {}; dirtyFields.forEach(k => patch[k] = t[k]); dirtyFields.clear(); await api('PATCH', 'tasks/' + t.id, patch) }
  }, field === 'desc' || field === 't' || !t.id ? 800 : 10) };
  const close = async () => { if (!t.id && vr.rec?.to === taskMic) vr.rec.drop = true; stopRec(); vp.a.pause(); await flush('task-' + (t.id || 'new')); if (creating) await creating.catch(() => {}); $('#peek').classList.remove('on'); $('#scrim').classList.remove('on'); if (location.hash.startsWith('#tasks/')) history.replaceState(null, '', '#tasks'); if (location.hash.startsWith('#tasks')) drawTasks(); else go(); counts() };
  const discard = () => !t.id && (t.t.trim() || t.desc.trim() || (t.img || []).length || t.voice.length || q.length || vr.rec?.to === taskMic) ? confirm('Discard this new task? It has not been created yet.') : true;
  const closeNew = () => { if (discard()) close() };
  $('#px').onclick = closeNew; $('#scrim').onclick = closeNew;
  t.img = t.img || [];
  const ups = new Set();
  const drawImgs = () => { const box = $('#timgs'); if (!box) return;
    box.innerHTML = t.img.map((id, i) => `<div class="timg"><button type="button" class="tv" data-iv="${i}" aria-label="Open image ${i + 1}"><img src="/api/files/${esc(id)}" alt="" loading="lazy"></button><button type="button" class="tx" data-ix="${i}" aria-label="Remove image ${i + 1}">${I('x')}</button></div>`).join('')
      + [...ups].map(() => '<div class="timg up"><span>Uploading…</span></div>').join('')
      + (t.img.length + ups.size < 10 ? `<button type="button" class="tadd" id="tadd">${I('img')}<b>Add image</b><span>or paste a screenshot</span></button>` : '');
    const a = $('#tadd'); if (a) a.onclick = () => $('#timf').click();
    $$('#timgs [data-iv]').forEach(b => b.onclick = () => viewImg(t.img, +b.dataset.iv));
    $$('#timgs [data-ix]').forEach(b => b.onclick = () => { if (t.id && !confirm('Remove this image from the task?')) return; t.img = t.img.filter((_, i) => i !== +b.dataset.ix); drawImgs(); save('img') });
  };
  const addImgs = files => { const list = [...files].filter(f => /^image\//.test(f.type));
    if (!list.length) return;
    const room = 10 - t.img.length - ups.size; if (list.length > room) toast(room > 0 ? `Only ${room} more image${room === 1 ? '' : 's'} fit on a task` : 'A task can have up to 10 images');
    list.slice(0, Math.max(0, room)).forEach(f => { const p = (async () => { try { const r = await upload(await shrinkImg(f), 'task-image'); t.img = [...t.img, r.id]; save('img') } catch (e) { fail(e) } finally { ups.delete(p); drawImgs() } })(); ups.add(p) });
    drawImgs();
  };
  $('#timf').onchange = e => { addImgs(e.target.files); e.target.value = '' };
  $('#peek').onpaste = e => { if (!$('#timgs')) return; const fs2 = [...(e.clipboardData?.files || [])]; if (fs2.some(f => /^image\//.test(f.type))) { e.preventDefault(); addImgs(fs2) } };
  $('#peek').ondragover = e => { if ($('#timgs') && [...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault() };
  $('#peek').ondrop = e => { if (!$('#timgs') || !e.dataTransfer?.files?.length) return; e.preventDefault(); addImgs(e.dataTransfer.files) };
  drawImgs();
  /* Voice notes save as soon as they are recorded. If that fails, the recording stays here to try again. */
  const q = t.id ? voiceQ.get(t.id) || voiceQ.set(t.id, []).get(t.id) : [], shown = () => peekTask === t && $('#peek').classList.contains('on') && !!$('#tvl');
  const setVoice = v => { t.voice = v; const cur = t.id && S.tasks.find(x => x.id === t.id); if (cur) cur.voice = v; if (location.hash.startsWith('#tasks')) drawTasks() };
  const saveVoice = it => { it.err = false; it.p = (async () => {
    try {
      it.id = it.id || (await upload(new File([it.blob], 'Voice note', { type: it.blob.type }), 'task-voice')).id;
      const v = { id: it.id, secs: it.secs }; setVoice(t.id ? (await api('POST', `tasks/${t.id}/voice`, v)).voice : [...t.voice, { ...v, by: ME.id }]);
      q.splice(q.indexOf(it), 1); if (t.id && !shown()) toast(`Voice note saved to TB-${t.id}`);
    } catch (e) { it.err = true; console.error(e); toast(shown() ? e.message : `A voice note was not saved. Open TB-${t.id} to try again.`) }
    drawV();
  })(); drawV() };
  const taskMic = { draw: () => drawV(), keep: (blob, secs) => { const it = { blob, secs }; q.push(it); saveVoice(it) } };
  const drawV = () => {
    const box = $('#tvl'), rec = vr.rec?.to === taskMic ? vr.rec : null; if (peekTask !== t || !box) return;
    box.innerHTML = t.voice.map(v => `<div class="tvn">${voiceBar(v.id, v.secs)}<small>${esc(PEOPLE[v.by]?.name || 'Former member')}</small><button type="button" class="btn ghost sm" data-vx="${esc(v.id)}" aria-label="Delete voice note">${I('trash')}</button></div>`).join('')
      + q.map((it, i) => `<div class="tvn"><span class="muted small">${it.err ? `Voice note (${mmss(it.secs)}) not saved` : 'Saving voice note…'}</span>${it.err ? `<button type="button" class="btn sm" data-vr="${i}">Try again</button><button type="button" class="btn ghost sm" data-vq="${i}" aria-label="Delete voice note">${I('trash')}</button>` : ''}</div>`).join('');
    const bar = $('#tvr'), add = $('#tvadd'); bar.innerHTML = rec ? recBar(rec) : ''; add.hidden = !!rec || t.voice.length + q.length >= 10;
    if (rec?.r) { drawRec(); $('.tcstop', bar).onclick = stopRec; $('.tcvx', bar).onclick = () => { rec.drop = true; stopRec() } }
    paintVoice();
    $$('[data-vr]', box).forEach(b => b.onclick = () => saveVoice(q[+b.dataset.vr]));
    $$('[data-vq]', box).forEach(b => b.onclick = () => { q.splice(+b.dataset.vq, 1); drawV() });
    $$('[data-vx]', box).forEach(b => b.onclick = async () => {
      const id = b.dataset.vx; if (t.id && !confirm('Delete this voice note from the task? This can’t be undone.')) return; b.disabled = true;
      try { setVoice(t.id ? (await api('DELETE', `tasks/${t.id}/voice/${id}`)).voice : t.voice.filter(v => v.id !== id)); unloadVoice(id) } catch (e) { fail(e) } drawV();
    });
  };
  $('#tvadd').onclick = () => startRec(taskMic); drawV();
  const create = async () => {
    if (!t.t.trim()) { toast('Give the task a title first'); return $('#ptt').focus() }
    if (creating) return; const b = $('#pcreate'); b.disabled = true; b.textContent = ups.size ? 'Uploading images…' : 'Creating…';
    if (ups.size) { await Promise.all([...ups]); b.textContent = 'Creating…' }
    if (vr.rec?.to === taskMic || q.length) {
      b.textContent = 'Saving voice note…'; await stopRec(); await Promise.all(q.map(it => it.p));
      if (q.length) { b.disabled = false; b.innerHTML = I('plus') + 'Create task'; return toast('A voice note was not saved. Try again or delete it.') }
      b.textContent = 'Creating…';
    }
    creating = api('POST', 'tasks', t);
    try { const r = await creating; Object.assign(t, r); S.tasks.push(t); toast(`TB-${t.id} created`); creating = null; if (t.chat) linkChat(t.chat, t.id); close() }
    catch (e) { creating = null; fail(e); b.disabled = false; b.innerHTML = I('plus') + 'Create task' }
  };
  if (!t.id) { $('#pcreate').onclick = create; $('#pcancel').onclick = closeNew; $('#ptt').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); create() } } }
  const del = $('#pdel'); if (del) del.onclick = async () => { if (!confirm(`Delete TB-${t.id}? This can't be undone.`)) return; try { pending.delete('task-' + t.id); await api('DELETE', 'tasks/' + t.id); S.tasks = S.tasks.filter(x => x !== t); toast('Task deleted'); close() } catch (e) { fail(e) } };
  $('#ptt').oninput = e => { t.t = e.target.value; if (t.id && !t.t.trim()) return; save(t.id ? 't' : null) };
  $$('#peek [data-p]').forEach(i => i.oninput = i.onchange = () => { if (i.dataset.p === 's') { const was = t.s; setSt(t, i.value); if (t.id && was !== t.s) toast(movedTo(t)) } else t[i.dataset.p] = i.dataset.p === 'p' ? +i.value : i.value; save(t.id ? i.dataset.p : null) });
  $('#peek').classList.add('on'); $('#scrim').classList.add('on'); (t.id ? $('#px') : $('#ptt')).focus();
  if (t.id) loadComments(t);
}
async function loadComments(t) {
  const box = $('#pcm'); if (!box) return;
  let list = []; try { list = await api('GET', `tasks/${t.id}/comments`) } catch (e) { box.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; return }
  box.innerHTML = `<h4 style="font-size:13px;margin-bottom:10px">Comments</h4><div class="stack" style="gap:10px">${list.map(c => `<div class="cmt">${av(c.author_id)}<div><b>${esc(PEOPLE[c.author_id]?.name || c.name || 'Someone')}</b> · ${ago(c.created_at)}<br>${esc(c.body).replace(/\n/g, '<br>')}</div></div>`).join('')}
  <form class="cmt-in" id="cmf"><input type="text" id="cmi" placeholder="Write a comment" maxlength="5000"><button class="btn sm" type="submit">Post</button></form></div>`;
  $('#cmf').onsubmit = async e => { e.preventDefault(); const v = $('#cmi').value.trim(); if (!v) return; $('#cmi').disabled = true; try { await api('POST', `tasks/${t.id}/comments`, { body: v }); loadComments(t) } catch (er) { fail(er); $('#cmi').disabled = false } };
}
document.addEventListener('click', e => { const b = e.target.closest('[data-task]'); if (b && b.dataset.task) { e.preventDefault(); openTask(+b.dataset.task) } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#peek').classList.contains('on')) $('#px')?.click() });
document.addEventListener('click', e => { if (e.target.closest('[data-acc]')) ui.set = 'access' }, true);

/* ---------- Projects ---------- */
R.projects = () => `<div class="ph"><div><h1>Projects</h1><p>Bigger goals, each with its own tasks and progress.</p></div><button class="btn ink" id="newp">${I('plus')}New project</button></div>
${S.projects.length ? `<div class="g2">${S.projects.map(p => { const ts = S.tasks.filter(t => t.pj === p.id), d = ts.filter(t => t.s === 'done').length, pc = ts.length ? Math.round(d / ts.length * 100) : 0, people = [...new Set(ts.map(t => t.a).filter(Boolean))];
  return `<div class="card pj"><div style="display:flex;align-items:center;gap:10px"><span style="width:10px;height:10px;border-radius:3px;background:${esc(p.color)}"></span><span class="muted small">${ts.length} tasks · ${ts.length - d} open</span><span class="avs" style="margin-left:auto">${people.map(av).join('')}</span></div><h3>${esc(p.name)}</h3><div class="prog"><i style="width:${pc}%"></i></div><div style="display:flex;justify-content:space-between" class="small muted"><span>${pc}% done</span><span>${p.target_date ? 'Target ' + fmt(String(p.target_date).slice(0, 10)) : p.status === 'active' ? 'Ongoing' : esc(p.status)}</span></div><div style="display:flex;gap:8px"><button class="btn sm" data-pjgo="${p.id}">Open tasks</button>${p.created_by === ME.id || canEdit() ? `<button class="btn ghost sm danger" data-pjdel="${p.id}" style="margin-left:auto">${I('trash')}Delete</button>` : ''}</div></div>` }).join('')}</div>` : `<div class="card">${empty('No projects yet.', 'Group related tasks into a project, like “ZeroLeak launch” or a client name.')}</div>`}`;
const PCOL = ['#5a6b4e', '#141413', '#a0603a', '#7a4f7a', '#3d5a99', '#2f6f6a'];
A.projects = () => {
  $$('[data-pjgo]').forEach(b => b.onclick = () => { ui.pj = b.dataset.pjgo; location.hash = 'tasks' });
  $$('[data-pjdel]').forEach(b => b.onclick = async () => {
    const p = S.projects.find(x => x.id === b.dataset.pjdel), n = S.tasks.filter(t => t.pj === p.id).length;
    if (!confirm(`Delete the project “${p.name}”?${n ? ` Its ${n} task${n > 1 ? 's' : ''} will stay, without a project.` : ''} This can't be undone.`)) return;
    try { await api('DELETE', 'projects/' + p.id); S.projects = S.projects.filter(x => x !== p); S.tasks.forEach(t => { if (t.pj === p.id) t.pj = '' }); if (ui.pj === p.id) ui.pj = ''; index(); toast('Project deleted'); go() } catch (e) { fail(e) }
  });
  $('#newp').onclick = async () => { const name = (prompt('Project name') || '').trim(); if (!name) return; try { const p = await api('POST', 'projects', { name, color: PCOL[S.projects.length % PCOL.length] }); S.projects.push(p); index(); toast('Project created'); go() } catch (e) { fail(e) } };
};

/* ---------- Markdown reader ---------- */
/* Everything is escaped first; only the formatting below turns into HTML. Links must be http(s), mailto or in-page. */
const safeUrl = u => /^(https?:\/\/|mailto:|#|\/(?!\/))/i.test(u) ? u : '';
function mdInline(t) {
  return String(t).split(/(`[^`\n]+`)/).map((part, i) => {
    if (i % 2) return `<code>${esc(part.slice(1, -1))}</code>`;
    let s = esc(part);
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, u) => /^https:\/\//i.test(u) ? `<img src="${u}" alt="${alt}" loading="lazy">` : alt);
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, txt, u) => safeUrl(u) ? `<a href="${u}" ${u.startsWith('#') ? '' : 'target="_blank" rel="noopener noreferrer"'}>${txt}</a>` : txt);
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (m, pre, u) => `${pre}<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
    s = s.replace(/\*\*(.+?)\*\*|__(.+?)__/g, (m, a, b) => `<strong>${a ?? b}</strong>`);
    s = s.replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, '$1<em>$2</em>').replace(/(^|[^_\w])_(?!\s)(.+?)_(?!\w)/g, '$1<em>$2</em>');
    s = s.replace(/~~(.+?)~~/g, '<del>$1</del>');
    return s;
  }).join('');
}
function mdRender(src) {
  const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n'), out = [];
  let i = 0;
  const isTableSep = l => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
  const cells = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
  const listRe = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue }
    let m;
    if ((m = l.match(/^\s*(```|~~~)\s*([\w+-]*)/))) {
      const fence = m[1], body = []; i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence)) body.push(lines[i++]);
      i++; out.push(`<pre><code>${esc(body.join('\n'))}</code></pre>`); continue;
    }
    if ((m = l.match(/^\s*(#{1,6})\s+(.*?)\s*#*\s*$/))) { const n = m[1].length; out.push(`<h${n}>${mdInline(m[2])}</h${n}>`); i++; continue }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push('<hr>'); i++; continue }
    if (/^\s*>/.test(l)) { const q = []; while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, '')); out.push(`<blockquote>${mdRender(q.join('\n'))}</blockquote>`); continue }
    if (l.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = cells(l); i += 2; const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]));
      out.push(`<div class="mdt"><table><thead><tr>${head.map(c => `<th>${mdInline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${head.map((_, j) => `<td>${mdInline(r[j] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (listRe.test(l)) {
      /* Nested lists by indentation: a stack of open lists. */
      const stack = []; let html = '';
      while (i < lines.length && (listRe.test(lines[i]) || (lines[i].trim() && /^\s{2,}/.test(lines[i]) && stack.length))) {
        const lm = lines[i].match(listRe);
        if (!lm) { html += ' ' + mdInline(lines[i].trim()); i++; continue }
        const ind = lm[1].replace(/\t/g, '  ').length, tag = /\d/.test(lm[2]) ? 'ol' : 'ul';
        while (stack.length && ind < stack[stack.length - 1].ind) html += `</li></${stack.pop().tag}>`;
        if (stack.length && ind === stack[stack.length - 1].ind && tag !== stack[stack.length - 1].tag) html += `</li></${stack.pop().tag}>`;
        if (!stack.length || ind > stack[stack.length - 1].ind) { stack.push({ ind, tag }); html += `<${tag}>` } else html += '</li>';
        const task = lm[3].match(/^\[( |x|X)\]\s+(.*)$/);
        html += task ? `<li class="task"><input type="checkbox" disabled ${task[1] !== ' ' ? 'checked' : ''}> ${mdInline(task[2])}` : `<li>${mdInline(lm[3])}`;
        i++;
      }
      while (stack.length) html += `</li></${stack.pop().tag}>`;
      out.push(html); continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^\s*(#{1,6}\s|>|```|~~~)/.test(lines[i]) && !listRe.test(lines[i]) && !(lines[i].includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1]))) para.push(lines[i++]);
    out.push(`<p>${para.map(mdInline).join('<br>')}</p>`);
  }
  return out.join('\n');
}

/* ---------- uploads ---------- */
async function upload(file, purpose, extra = {}) {
  if (file.size > 4 * 1024 * 1024) throw new Error(`${file.name} is over 4 MB. Make it smaller, then try again.`);
  const fd = new FormData(); fd.append('file', file); fd.append('purpose', purpose); Object.entries(extra).forEach(([k, v]) => fd.append(k, v));
  const r = await fetch('/api/files', { method: 'POST', body: fd });
  if (r.status === 401) { location.assign('/sign-in'); throw new Error('Signed out') }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || (r.status === 413 ? 'That file is too big. Files can be up to 4 MB.' : 'The upload failed. Try again.'));
  return data;
}
/** Big screenshots are scaled down to 2400 px and saved as WebP so they upload fast and stay under 4 MB. */
async function shrinkImg(f) {
  if (f.size < 1.5 * 1048576 || !window.createImageBitmap) return f;
  try {
    const bmp = await createImageBitmap(f); const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.9));
    return blob && blob.size < f.size ? new File([blob], f.name.replace(/\.\w+$/, '') + '.webp', { type: 'image/webp' }) : f;
  } catch (_) { return f }
}
/** Copies a shown image, as PNG because that is what every app can paste. The picture is handed over as a promise: Safari only allows copying straight from the tap. */
async function copyImg(img) {
  if (!navigator.clipboard?.write || !window.ClipboardItem) throw new Error('This browser can’t copy images. Use Download instead.');
  const png = (async () => { await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('empty')), 'image/png')) })();
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]) } catch (e) { console.error(e); throw new Error('The image could not be copied. Use Download instead.') }
}
/** Full-size view of images, with Copy and Download: arrows move between them, Escape or a click closes it. */
function viewImg(ids, i) {
  let box = $('#imgview'); if (!box) { box = document.createElement('div'); box.id = 'imgview'; box.className = 'imgview'; document.body.append(box) }
  const show = () => { box.innerHTML = `<img src="/api/files/${esc(ids[i])}" alt="Image ${i + 1} of ${ids.length}"><div class="lbar">${ids.length > 1 ? `<span>${i + 1} / ${ids.length}</span>` : ''}<button type="button" class="lb" data-copy>Copy</button><a class="lb" href="/api/files/${esc(ids[i])}?download=1" download>${I('down')}Download</a><a class="lb" href="/api/files/${esc(ids[i])}" target="_blank" rel="noopener">Open original</a><button type="button" data-shut aria-label="Close">${I('x')}</button></div>`;
    const b = $('[data-copy]', box); b.onclick = async () => { b.disabled = true; try { await copyImg($('img', box)); b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy' }, 2000) } catch (e) { fail(e) } b.disabled = false } };
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); end() } else if (e.key === 'ArrowRight' && i < ids.length - 1) { i++; show() } else if (e.key === 'ArrowLeft' && i > 0) { i--; show() } };
  const end = () => { box.classList.remove('on'); document.removeEventListener('keydown', key, true) };
  box.onclick = e => { if (e.target.closest('[data-shut]') || !e.target.closest('.lbar')) end() };
  document.addEventListener('keydown', key, true); show(); box.classList.add('on');
}
const kb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
function saveText(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000) }

/* ---------- Docs ---------- */
const FMT = { md: 'Markdown', txt: 'Text', pdf: 'PDF' };
const docPreview = d => d.format === 'pdf' ? `PDF · ${esc(d.file_name || '')}${d.file_size ? ' · ' + kb(d.file_size) : ''}` : esc((d.format === 'txt' ? d.body || '' : (d.body || '').replace(/[#*_>`|~-]/g, '')).replace(/\s+/g, ' ').trim().slice(0, 110)) || 'Empty doc';
R.docs = () => `<div class="ph"><div><h1>Docs</h1><p>Guides, checklists and notes the team keeps in one place. Upload PDF, Markdown or text files, or write a new doc.</p></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="updoc">${I('upload')}Upload files</button><button class="btn ink" id="newd">${I('plus')}New doc</button></div></div>
<input type="file" id="docfile" accept=".pdf,.md,.markdown,.txt,application/pdf,text/markdown,text/plain" multiple hidden>
<div class="dropz" id="dropz" hidden><b>Drop files to upload</b><span>PDF, Markdown (.md) or text (.txt), up to 4 MB each</span></div>
${S.docs.length ? `<div class="filt"><input type="search" id="dq" placeholder="Search docs" value="${esc(ui.dq || '')}" style="max-width:320px;height:32px"></div><div class="g3" id="dgrid"></div>` : `<div class="card">${empty('No docs yet.', 'Upload a PDF, Markdown or text file, or start a new doc.')}</div>`}`;
function drawDocs() {
  const g = $('#dgrid'); if (!g) return; const q = (ui.dq || '').toLowerCase();
  const list = S.docs.filter(d => !q || [d.title, d.category, d.body, d.file_name].some(x => (x || '').toLowerCase().includes(q)));
  g.innerHTML = list.map(d => `<button class="card doc" type="button" data-doc="${d.id}"><span style="display:flex;gap:6px;flex-wrap:wrap">${d.category ? `<span class="chip">${esc(d.category)}</span>` : ''}${d.format !== 'md' || d.file_name ? `<span class="chip ${d.format === 'pdf' ? 'bad' : 'info'}">${FMT[d.format] || 'Doc'}</span>` : ''}</span><b>${esc(d.title)}</b><span class="muted">${docPreview(d)}</span><span style="display:flex;align-items:center;gap:8px;margin-top:6px">${av(d.author_id)}<small class="muted">Edited ${ago(d.updated_at)}</small></span></button>`).join('') || `<p class="muted">No docs match “${esc(ui.dq)}”.</p>`;
  $$('[data-doc]').forEach(b => b.onclick = () => openDoc(S.docs.find(d => d.id === b.dataset.doc)));
}
async function uploadDocs(files) {
  files = [...files]; if (!files.length) return;
  const bad = files.find(f => !/\.(pdf|md|markdown|txt)$/i.test(f.name)); if (bad) return toast(`${bad.name}: docs take PDF, Markdown (.md) or text (.txt) files`);
  let done = 0;
  for (const f of files) {
    toast(`Uploading ${f.name}…`);
    try { const d = await upload(f, 'doc'); S.docs.unshift(d); done++ } catch (e) { fail(e) }
  }
  if (done) { toast(done === 1 ? 'Uploaded' : `${done} files uploaded`); if (location.hash.startsWith('#docs')) go(); if (done === 1 && files.length === 1) openDoc(S.docs[0]) }
}
A.docs = () => {
  $('#newd').onclick = async () => { try { const r = await api('POST', 'docs', { title: 'Untitled' }); const d = { id: r.id, title: 'Untitled', category: '', body: '', format: 'md', author_id: ME.id, updated_at: new Date().toISOString() }; S.docs.unshift(d); openDoc(d, true) } catch (e) { fail(e) } };
  $('#updoc').onclick = () => $('#docfile').click();
  $('#docfile').onchange = e => { uploadDocs(e.target.files); e.target.value = '' };
  const dq = $('#dq'); if (dq) dq.oninput = () => { ui.dq = dq.value; drawDocs() };
  drawDocs();
  dropOn($('#dropz'), uploadDocs);
};
function openDoc(d, isNew) {
  const isPdf = d.format === 'pdf', isTxt = d.format === 'txt';
  let mode = isNew || (!isPdf && !(d.body || '').trim()) ? 'edit' : 'read';
  $('#peek').classList.add('wide');
  $('#peek').innerHTML = `<div class="ph2">${isPdf ? 'PDF' : isTxt ? 'Text file' : 'Doc'}${d.file_name ? `<span>·</span><span class="small">${esc(d.file_name)}${d.file_size ? ' · ' + kb(d.file_size) : ''}</span>` : ''}<span style="margin-left:auto"></span>
   ${isPdf ? '' : `<div class="seg" id="dmode"><button data-m="read">Read</button><button data-m="edit">Edit</button></div>`}
   <button class="btn ghost sm" id="ddl" title="Download">${I('down')}<span class="hide-s">Download</span></button><button class="btn ghost sm" id="ddel">${I('trash')}<span class="hide-s">Delete</span></button><button class="btn ghost sm" id="px" aria-label="Close">${I('x')}</button></div>
  <div class="pb2 ${isPdf ? 'pdfw' : ''}"><textarea id="dtt" class="serif" style="font-size:26px;border:0;padding:0;min-height:0;background:transparent;line-height:1.15" rows="1" maxlength="160" placeholder="Title">${esc(d.title)}</textarea>
  <div class="props"><span>Category</span><input type="text" id="dcat" maxlength="40" value="${esc(d.category || '')}" placeholder="e.g. Process"></div>
  ${isPdf ? `<div class="pdfbox"><iframe src="/api/files/${esc(d.file_id)}" title="${esc(d.title)}"></iframe></div><p class="small muted">PDF not showing? <a href="/api/files/${esc(d.file_id)}" target="_blank" rel="noopener">Open it in a new tab</a>.</p>`
    : `<div id="dread" class="md"></div><div id="dedit"><label class="sr" for="dbody">Text</label><textarea id="dbody" class="docbody" placeholder="${isTxt ? 'Plain text.' : 'Write here. Markdown works: # headings, - lists, **bold**, [links](https://…), tables.'}">${esc(d.body || '')}</textarea></div>`}</div>`;
  const save = () => { d.updated_at = new Date().toISOString(); later('doc-' + d.id, () => api('PATCH', 'docs/' + d.id, { title: d.title || 'Untitled', category: d.category, ...(isPdf ? {} : { body: d.body }) })) };
  const show = () => {
    if (isPdf) return;
    $$('#dmode button').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
    $('#dread').hidden = mode !== 'read'; $('#dedit').hidden = mode !== 'edit';
    if (mode === 'read') $('#dread').innerHTML = (d.body || '').trim() ? (isTxt ? `<pre class="txt">${esc(d.body)}</pre>` : mdRender(d.body)) : '<p class="muted">This doc is empty. Press Edit to write.</p>';
  };
  $$('#dmode button').forEach(b => b.onclick = () => { mode = b.dataset.m; show(); if (mode === 'edit') $('#dbody').focus() });
  $('#dtt').oninput = e => { d.title = e.target.value; save() }; $('#dcat').oninput = e => { d.category = e.target.value; save() };
  if (!isPdf) $('#dbody').oninput = e => { d.body = e.target.value; save() };
  $('#ddl').onclick = () => { if (isPdf) location.assign(`/api/files/${d.file_id}?download=1`); else saveText(d.file_name || `${(d.title || 'doc').replace(/[\\/:*?"<>|]+/g, '')}.${isTxt ? 'txt' : 'md'}`, d.body || '', isTxt ? 'text/plain' : 'text/markdown') };
  const close = async () => { await flush('doc-' + d.id); $('#peek').classList.remove('on', 'wide'); $('#scrim').classList.remove('on'); if (location.hash === '#docs') go() };
  $('#px').onclick = close; $('#scrim').onclick = close;
  $('#ddel').onclick = async () => { if (!confirm(`Delete “${d.title}”? This can't be undone.`)) return; try { pending.delete('doc-' + d.id); await api('DELETE', 'docs/' + d.id); S.docs = S.docs.filter(x => x !== d); toast('Doc deleted'); close() } catch (e) { fail(e) } };
  show();
  $('#peek').classList.add('on'); $('#scrim').classList.add('on'); (isNew ? $('#dtt') : $('#px')).focus(); if (isNew) $('#dtt').select();
}

/* ---------- Daily notes ---------- */
/* A shared drive kept by day: folders, written docs and uploaded files. dl.list holds everything except full doc text, which openDaily loads.
   The folder being looked at is in the address (#daily/<id>), so Back works. */
const dl = { close: null, list: null, at: '', q: '', who: '', hits: null, run: 0 };
const DTYPES = '.pdf,.png,.jpg,.jpeg,.webp,.gif,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.md,.zip';
const EXT = f => (f.name.split('.').pop() || 'file').toUpperCase().slice(0, 5);
const isImg = f => /^image\//.test(f.mime), isPdfF = f => f.mime === 'application/pdf';
const ddir = id => dl.list?.find(x => x.id === id && x.k === 'folder');
const dpath = id => { const p = []; for (let f = ddir(id); f && p.length < 50; f = ddir(f.p)) p.unshift(f); return p };
const onDaily = () => /^#daily(\/|$)/.test(location.hash);
const dayName = d => { const f = fmt(d); return ['Today', 'Yesterday', 'Tomorrow'].includes(f) ? f : new Date(d + 'T00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...(d.slice(0, 4) !== dd(0).slice(0, 4) && { year: 'numeric' }) }) };
const canDel = i => i.by === ME.id || canEdit();
/* Daily notes: only whoever added something can delete it. An admin can clear what someone who left the team added. */
const canDelNote = i => i.by === ME.id || isAdmin() && !S.team.some(m => m.id === i.by && m.active);
R.daily = () => { const f = ddir(dl.at), path = dpath(dl.at);
  return `${dl.at ? `<nav class="dcr" aria-label="Folders"><a href="#daily">Daily notes</a>${path.slice(0, -1).map(x => `<span>/</span><a href="#daily/${x.id}">${esc(x.n)}</a>`).join('')}${f ? `<span>/</span><b>${esc(f.n)}</b>` : ''}</nav>` : ''}
<div class="ph"><div><h1>${dl.at ? esc(f?.n || 'Folder') : 'Daily notes'}</h1><p>${dl.at ? 'Everything the team keeps in this folder.' : 'Note down your work, research, ideas or anything else, day by day.'}</p></div>
<div class="dact"><button class="btn" type="button" id="dfold">${I('folder')}New folder</button><button class="btn" type="button" id="dup">${I('upload')}Add files</button><button class="btn ink" type="button" id="dnew">${I('plus')}New note</button></div></div>
<input type="file" id="dfile" accept="${DTYPES}" multiple hidden>
<div class="dropz" id="dz" hidden><b>Drop files to add them</b><span>PDF, images, Word, Excel, PowerPoint, text or ZIP, up to 4 MB each</span></div>
<div class="filt" style="flex-wrap:wrap"><input type="search" id="dsq" aria-label="Search daily notes" placeholder="Search all daily notes" value="${esc(dl.q)}" style="max-width:280px;height:32px"><select id="dwho" aria-label="Added by" style="width:auto;height:32px"><option value="">Everyone</option>${S.team.filter(m => m.active).map(m => `<option value="${m.id}" ${dl.who === m.id ? 'selected' : ''}>${esc(PEOPLE[m.id].name)}</option>`).join('')}</select>${f ? `<span class="dfo"><button class="btn ghost sm" type="button" id="dren">Rename folder</button>${canDelNote(f) ? `<button class="btn ghost sm" type="button" id="dfdel">${I('trash')}Delete folder</button>` : ''}</span>` : ''}</div>
<div id="dlist"><p class="muted">Loading…</p></div>` };
const dthumb = i => i.k === 'folder' ? `<span class="dth">${I('folder')}</span>` : i.k === 'note' ? `<span class="dth">${I('book')}</span>` : i.file && isImg(i.file) ? `<span class="dth"><img src="/api/files/${esc(i.file.id)}" alt="" loading="lazy"></span>` : `<span class="dth x">${i.file ? esc(EXT(i.file)) : I('file')}</span>`;
function drow(i, where) {
  const info = i.k === 'file' ? (i.file ? kb(i.file.size) : 'File missing') : plain(i.body).slice(0, 120) || (i.att.length ? '' : 'Nothing written yet'), path = where && dpath(i.p).map(f => f.n).join(' / ');
  return `<button class="li" type="button" data-di="${i.id}">${dthumb(i)}<span class="t"><b>${esc(i.n)}</b><small class="dsn">${[path && 'In ' + esc(path), esc(info)].filter(Boolean).join(' · ')}</small></span>${i.att.length ? `<span class="imgn" title="Files inside">${I('file')}${i.att.length}</span>` : ''}<small class="muted hide-s">${clock(i.at)}</small>${av(i.by)}</button>`;
}
function drawDaily() {
  const box = $('#dlist'); if (!box || !dl.list) return;
  const q = dl.q.trim(), all = q ? dl.hits : dl.list.filter(x => (x.p || '') === dl.at);
  if (!all) { box.innerHTML = '<p class="muted">Searching…</p>'; return }
  if (dl.at && !ddir(dl.at) && !q) { box.innerHTML = `<div class="card">${empty('This folder was deleted.', '<a href="#daily">Back to Daily notes</a>')}</div>`; return }
  const who = x => !dl.who || x.by === dl.who, folders = all.filter(x => x.k === 'folder' && who(x)).sort((a, b) => a.n.localeCompare(b.n, undefined, { numeric: true })), items = all.filter(x => x.k !== 'folder' && who(x));
  const days = Map.groupBy ? Map.groupBy(items, x => x.d) : items.reduce((m, x) => m.set(x.d, [...(m.get(x.d) || []), x]), new Map());
  box.innerHTML = (folders.length ? `<div class="dfs">${folders.map(f => { const n = dl.list.filter(x => x.p === f.id).length; return `<a class="card df" href="#daily/${f.id}">${dthumb(f)}<span class="t"><b>${esc(f.n)}</b><small>${n ? plural(n, 'item', 'items') : 'Empty'}</small></span></a>` }).join('')}</div>` : '')
    + [...days].map(([d, l]) => `<h2 class="dday">${dayName(d)}</h2><div class="card">${l.map(i => drow(i, q)).join('')}</div>`).join('')
    || `<div class="card">${q || dl.who ? empty('Nothing found.', 'Try another word, or choose Everyone.') : dl.at ? empty('This folder is empty.', 'Write a note or add files. You can also drop files anywhere on this page.') : empty('No daily notes yet.', 'Press New note to write about today, or make a folder for research.')}</div>`;
  $$('[data-di]', box).forEach(b => b.onclick = () => openDaily(b.dataset.di));
}
async function loadDaily() {
  const run = ++dl.run, q = dl.q.trim();
  const [list, hits] = await Promise.all([api('GET', 'daily'), q ? api('GET', 'daily?q=' + encodeURIComponent(q)) : null]);
  if (run !== dl.run) return false; // a newer search or change has taken over
  dl.list = list; dl.hits = hits; return true;
}
/* Loads again and redraws the page, unless someone has gone elsewhere meanwhile. */
const freshDaily = async () => { if (await loadDaily() && onDaily()) go() };
async function addDaily(files) {
  const at = dl.at, list = [...files]; let done = 0; if (!list.length) return;
  for (const [n, f] of list.entries()) {
    toast(list.length > 1 ? `Adding ${n + 1} of ${list.length}…` : `Adding ${f.name}…`);
    try { await upload(/^image\/(png|jpeg|webp)$/.test(f.type) ? await shrinkImg(f) : f, 'daily-file', { folder: at }); done++ } catch (e) { fail(e); if (list.length > 1) await new Promise(r => setTimeout(r, 1800)) }
  }
  if (done) { if (done === list.length) toast(done === 1 ? 'File added' : `${done} files added`); else toast(`${done} of ${list.length} files added`); await freshDaily().catch(fail) }
}
A.daily = () => {
  const drawn = dl.list; if (drawn) drawDaily();
  if (!A.daily.fresh) loadDaily().then(ok => { if (!ok || !onDaily() || $('#dsq') === document.activeElement) return drawDaily(); A.daily.fresh = true; try { go() } finally { A.daily.fresh = false } }, e => { if ($('#dlist')) $('#dlist').innerHTML = `<div class="err-banner">${esc(e.message)}</div>` });
  $('#dnew').onclick = async () => { const b = $('#dnew'); b.disabled = true; try { const i = await api('POST', 'daily', { kind: 'note', name: `${firstName(ME)}, ${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`, parent: dl.at || null, day: dd(0) }); await openDaily(i.id, i) } catch (e) { fail(e) } b.disabled = false };
  $('#dfold').onclick = async () => { const name = prompt('Name the folder')?.trim(); if (!name) return; try { await api('POST', 'daily', { kind: 'folder', name: name.slice(0, 160), parent: dl.at || null }); toast('Folder made'); await freshDaily() } catch (e) { fail(e) } };
  $('#dup').onclick = () => $('#dfile').click(); $('#dfile').onchange = e => { const l = [...e.target.files]; e.target.value = ''; addDaily(l) };
  let wait; $('#dsq').oninput = e => { dl.q = e.target.value; dl.hits = null; dl.run++; clearTimeout(wait); drawDaily(); if (dl.q.trim()) wait = setTimeout(() => loadDaily().then(drawDaily, fail), 250) };
  $('#dwho').onchange = e => { dl.who = e.target.value; drawDaily() };
  const f = ddir(dl.at), ren = $('#dren'), del = $('#dfdel');
  if (ren) ren.onclick = async () => { const name = prompt('Rename the folder', f.n)?.trim(); if (!name || name === f.n) return; try { await api('PATCH', 'daily/' + f.id, { name: name.slice(0, 160) }); await freshDaily() } catch (e) { fail(e) } };
  if (del) del.onclick = async () => {
    const all = id => dl.list.filter(x => x.p === id).flatMap(x => [x, ...all(x.id)]); if (!all(f.id).every(canDelNote)) return toast('This folder has other people’s work in it, so it can’t be deleted');
    const inside = id => dl.list.filter(x => x.p === id).reduce((n, x) => n + 1 + inside(x.id), 0), n = inside(f.id);
    if (!confirm(n ? `Delete “${f.n}” and the ${plural(n, 'item', 'items')} inside it? This can't be undone.` : `Delete the folder “${f.n}”?`)) return;
    try { await api('DELETE', 'daily/' + f.id); toast('Folder deleted'); dl.list = dl.list.filter(x => x.id !== f.id); location.hash = f.p ? 'daily/' + f.p : 'daily' } catch (e) { fail(e) } };
  dropOn($('#dz'), addDaily);
};
/* Drag files anywhere onto a page. go() takes these off again when the page changes. */
function dropOn(z, take) {
  const v = $('#view'), has = e => [...e.dataTransfer.types].includes('Files'); let depth = 0;
  v.ondragenter = e => { if (!has(e)) return; e.preventDefault(); depth++; z.hidden = false };
  v.ondragover = e => { if (has(e)) e.preventDefault() };
  v.ondragleave = e => { if (has(e) && --depth <= 0) { depth = 0; z.hidden = true } };
  v.ondrop = e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); depth = 0; z.hidden = true; take(e.dataTransfer.files) };
}
/* The panel for one doc or file. fresh: a doc that was just made, which goes away again if nothing is put in it. */
async function openDaily(id, fresh) {
  let i = fresh; if (!i) try { i = await api('GET', 'daily/' + id) } catch (e) { fail(e); return freshDaily().catch(fail) }
  const note = i.k === 'note', pk = $('#peek'), key = 'daily-' + i.id, first = i.n; let mode = note && !i.body.trim() ? 'edit' : 'read', ups = 0, shut = false, dirty = {};
  const opts = (p, deep) => dl.list.filter(x => x.k === 'folder' && (x.p || '') === p).sort((a, b) => a.n.localeCompare(b.n)).map(f => `<option value="${f.id}" ${f.id === i.p ? 'selected' : ''}>${'\u2003'.repeat(deep)}${esc(f.n)}</option>${opts(f.id, deep + 1)}`).join('');
  pk.classList.add('wide');
  pk.innerHTML = `<div class="ph2">${note ? 'Daily note' : 'File'}<span class="dby">·</span><span class="small dby">added by ${esc(PEOPLE[i.by]?.name || 'a former member')}</span><span style="margin-left:auto"></span>
   ${note ? '<div class="seg" id="dmode"><button type="button" data-m="read">Read</button><button type="button" data-m="edit">Write</button></div>' : i.file ? `<a class="btn ghost sm" href="/api/files/${esc(i.file.id)}?download=1" title="Download">${I('down')}<span class="hide-s">Download</span></a>` : ''}
   ${canDelNote(i) ? `<button type="button" class="btn ghost sm" id="ddel" title="Delete">${I('trash')}<span class="hide-s">Delete</span></button>` : ''}<button type="button" class="btn ghost sm" id="px" aria-label="Close">${I('x')}</button></div>
  <div class="pb2"><label class="sr" for="dn">Name</label><textarea id="dn" class="serif" style="resize:none;overflow:hidden;font-size:26px;border:0;padding:0;min-height:0;background:transparent;line-height:1.15" rows="1" maxlength="160" placeholder="Name">${esc(i.n)}</textarea>
  <div class="props"><label for="dday">Day</label><input type="date" id="dday" value="${i.d}"><label for="dpar">Folder</label><select id="dpar"><option value="">No folder</option>${opts('', 0)}</select></div>
  ${note ? `<div id="dread" class="md"></div><div id="dedit"><label class="sr" for="dbody">Text</label><textarea id="dbody" class="docbody" style="min-height:260px" maxlength="200000" placeholder="Write your notes here. Work, research, ideas, anything.">${esc(i.body)}</textarea></div>
  <div class="f"><span class="muted small">Files and images</span><div class="timgs" id="dimgs"></div><div id="datt" class="iatt"></div><input type="file" id="dinf" accept="${DTYPES}" multiple hidden></div><p class="muted small">Paste a screenshot or drop files here. Changes save as you type.</p>`
    : !i.file ? '<p class="muted">The file is missing.</p>' : isImg(i.file) ? `<button type="button" class="dbig" id="dbig" aria-label="Open full size"><img src="/api/files/${esc(i.file.id)}" alt="${esc(i.n)}"></button>`
    : isPdfF(i.file) ? `<div class="pdfbox dpdf"><iframe src="/api/files/${esc(i.file.id)}" title="${esc(i.n)}"></iframe></div><p class="small muted">PDF not showing? <a href="/api/files/${esc(i.file.id)}" target="_blank" rel="noopener">Open it in a new tab</a>.</p>`
    : `<div class="li iat"><span class="dth x">${esc(EXT(i.file))}</span><span class="t"><b>${esc(i.file.name)}</b><small>${kb(i.file.size)}</small></span><a class="btn sm" href="/api/files/${esc(i.file.id)}?download=1">Download</a></div><p class="muted small">This kind of file opens in its own app. Download it to read it.</p>`}</div>${note ? '<div class="dfoot"><span class="muted small" id="dhint"></span><button type="button" class="btn" id="dedit2">Edit note</button><button type="button" class="btn ink" id="dpost"></button></div>' : ''}`;
  const grow = () => { const n = $('#dn'); n.style.height = 'auto'; n.style.height = n.scrollHeight + 'px' }; // the title is as tall as its text
  const save = (part, ms = 700) => { Object.assign(dirty, part); later(key, async () => { const send = dirty; dirty = {}; try { await api('PATCH', 'daily/' + i.id, send) } catch (e) { dirty = { ...send, ...dirty }; throw e } }, ms) };
  const show = () => { if (!note) return; $$('#dmode button').forEach(b => b.classList.toggle('on', b.dataset.m === mode)); $('#dread').hidden = mode !== 'read'; $('#dedit').hidden = $('#dpost').hidden = mode !== 'edit'; $('#dedit2').hidden = mode === 'edit'; $('#dhint').textContent = mode === 'edit' ? 'Saves as you type' : ''; if (mode === 'read') $('#dread').innerHTML = i.body.trim() ? mdRender(i.body) : '<p class="muted">Nothing written yet. Press Write to start.</p>' };
  const drawAtt = () => { if (!note || shut) return; const im = i.att.filter(isImg), rest = i.att.filter(a => !isImg(a)), x = a => `data-dx="${a.id}" aria-label="Remove ${esc(a.name)}"${canDelNote(i) || !a.by || a.by === ME.id ? '' : ' hidden'}`;
    $('#dimgs').innerHTML = im.map((a, n) => `<div class="timg"><button type="button" class="tv" data-dv="${n}" aria-label="Open ${esc(a.name)}"><img src="/api/files/${esc(a.id)}" alt="" loading="lazy"></button><button type="button" class="tx" ${x(a)}>${I('x')}</button></div>`).join('') + '<div class="timg up"><span>Adding…</span></div>'.repeat(ups);
    $('#datt').innerHTML = rest.map(a => `<div class="li iat"><span class="dth x">${esc(EXT(a))}</span><span class="t"><a href="/api/files/${esc(a.id)}${isPdfF(a) ? '' : '?download=1'}" ${isPdfF(a) ? 'target="_blank" rel="noopener"' : ''}>${esc(a.name)}</a><small>${kb(a.size)}</small></span><button type="button" class="btn ghost sm" ${x(a)}>${I('x')}</button></div>`).join('') + `<button type="button" class="btn sm" id="dadd">${I('upload')}Add file or image</button>`;
    $('#dadd').onclick = () => $('#dinf').click();
    $$('[data-dv]', pk).forEach(b => b.onclick = () => viewImg(im.map(a => a.id), +b.dataset.dv));
    $$('[data-dx]', pk).forEach(b => b.onclick = () => { const a = i.att.find(z => z.id === b.dataset.dx); if (!confirm(`Remove “${a.name}”? This deletes the file.`)) return; i.att = i.att.filter(z => z !== a); drawAtt(); save({ att: i.att.map(z => z.id) }, 10) });
  };
  const jobs = new Set(), take = files => { const room = 20 - i.att.length - ups, list = [...files].slice(0, Math.max(0, room)); if (files.length > list.length) toast('A note can have up to 20 files');
    list.forEach(f => { ups++; const job = (async () => { try { const r = await upload(/^image\/(png|jpeg|webp)$/.test(f.type) ? await shrinkImg(f) : f, 'daily-att'); i.att = [...i.att, r]; save({ att: i.att.map(z => z.id) }, 10) } catch (e) { fail(e) } finally { ups--; jobs.delete(job); drawAtt() } })(); jobs.add(job) }); drawAtt() };
  const close = async () => {
    if (shut) return; shut = true; pk.onpaste = pk.ondragover = pk.ondrop = null; pk.classList.remove('on', 'wide'); $('#scrim').classList.remove('on');
    if (jobs.size) toast('Finishing the upload…'); await Promise.all([...jobs]); await flush(key);
    try { if (fresh && !i.body.trim() && !i.att.length && i.n === first) await api('DELETE', 'daily/' + i.id); await freshDaily() } catch (e) { fail(e) }
  };
  $('#px').onclick = close; $('#scrim').onclick = close; dl.close = close;
  /* Post: saves everything now and closes, but only once the server has it all. */
  const post = async () => {
    if (!i.body.trim() && !i.att.length && !ups) { toast('Write something first'); return $('#dbody').focus() }
    const b = $('#dpost'), was = b.innerHTML; b.disabled = true; b.textContent = jobs.size ? 'Uploading…' : 'Saving…';
    await Promise.all([...jobs]); if (Object.keys(dirty).length) save({}, 0); await flush(key);
    if (shut) return; b.disabled = false; b.innerHTML = was;
    if (Object.keys(dirty).length) return; // not saved: the error is on screen and the note stays open
    await close(); toast(fresh ? 'Note posted' : 'Changes saved');
  };
  $('#dn').oninput = e => { grow(); i.n = e.target.value.replace(/\n/g, ' '); if (i.n.trim()) save({ name: i.n.trim() }) }; $('#dn').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#dbody')?.focus() } };
  $('#dday').onchange = e => { if (e.target.value) save({ day: i.d = e.target.value }, 10) }; $('#dpar').onchange = e => save({ parent: i.p = e.target.value || null }, 10);
  const del = $('#ddel'); if (del) del.onclick = async () => { if (!confirm(`Delete “${i.n}”${i.att.length ? ' and the files in it' : ''}? This can't be undone.`)) return; clearTimeout(pending.get(key)?.t); pending.delete(key); try { await api('DELETE', 'daily/' + i.id); shut = true; pk.onpaste = pk.ondragover = pk.ondrop = null; pk.classList.remove('on', 'wide'); $('#scrim').classList.remove('on'); toast('Deleted'); await freshDaily() } catch (e) { fail(e) } };
  if (note) {
    $$('#dmode button').forEach(b => b.onclick = () => { mode = b.dataset.m; show(); if (mode === 'edit') $('#dbody').focus() });
    $('#dpost').innerHTML = I('send') + (fresh ? 'Post note' : 'Save changes'); $('#dpost').onclick = post; $('#dedit2').onclick = () => { mode = 'edit'; show(); $('#dbody').focus() };
    $('#dbody').oninput = e => save({ body: i.body = e.target.value }); $('#dinf').onchange = e => { const l = [...e.target.files]; e.target.value = ''; take(l) };
    pk.onpaste = e => { const l = [...(e.clipboardData?.files || [])]; if (l.length) { e.preventDefault(); take(l) } };
    pk.ondragover = e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault() }; pk.ondrop = e => { if (e.dataTransfer?.files?.length) { e.preventDefault(); take([...e.dataTransfer.files]) } };
  } else { const b = $('#dbig'); if (b) b.onclick = () => viewImg([i.file.id], 0) }
  show(); drawAtt(); grow(); document.fonts?.ready.then(() => { if (!shut) grow() }); pk.classList.add('on'); $('#scrim').classList.add('on'); (fresh ? $('#dbody') : $('#px')).focus();
}

/* ---------- Ideas ---------- */
/* A shared board: write an idea up, add images and PDFs, upvote the ones you like. */
const IST = [['new', 'New'], ['exploring', 'Exploring'], ['planned', 'Planned'], ['done', 'Done'], ['parked', 'Parked']];
const ICHIP = { new: 'info', exploring: 'warn', planned: '', done: 'ok', parked: 'bad' };
const istName = k => (IST.find(s => s[0] === k) || [, k])[1];
ui.is = ''; ui.iq = ''; ui.isort = 'new';
const plain = s => String(s || '').replace(/[#*_>`|~[\]()-]/g, '').replace(/\s+/g, ' ').trim();
R.ideas = () => `<div class="ph"><div><h1>Ideas</h1><p>Anything worth building, trying or fixing. Write it down, add images or PDFs, and upvote the ones you like.</p></div><button class="btn ink" id="newi">${I('plus')}New idea</button></div>
${S.ideas.length ? `<div class="filt" style="flex-wrap:wrap"><input type="search" id="iq" placeholder="Search ideas" value="${esc(ui.iq)}" style="max-width:260px;height:32px">
 <div class="seg" id="ifs">${[['', 'All'], ...IST].map(([k, n]) => `<button class="${ui.is === k ? 'on' : ''}" data-is="${k}">${n}<span class="muted"> ${k ? S.ideas.filter(i => i.s === k).length : S.ideas.length}</span></button>`).join('')}</div>
 <select id="isort" style="width:auto;height:30px;margin-left:auto"><option value="new" ${ui.isort === 'new' ? 'selected' : ''}>Recently updated</option><option value="top" ${ui.isort === 'top' ? 'selected' : ''}>Most upvoted</option></select></div>
 <div class="ideas" id="igrid"></div>` : `<div class="card">${empty('No ideas yet.', 'Press New idea to write one down. Add a screenshot, a sketch or a PDF so the team sees what you mean.')}</div>`}`;
const icard = i => { const v = i.votes.includes(ME.id); return `<div class="card idea" data-idea="${i.id}" tabindex="0" role="button">
  ${i.img.length ? `<div class="icover"><img src="/api/files/${esc(i.img[0])}" alt="" loading="lazy"></div>` : ''}
  <div class="ibd"><span style="display:flex;gap:6px;flex-wrap:wrap"><span class="chip ${ICHIP[i.s]}">${istName(i.s)}</span>${i.tag ? `<span class="chip">${esc(i.tag)}</span>` : ''}</span>
  <b>${esc(i.t || 'Untitled idea')}</b>${i.body ? `<span class="muted isn">${esc(plain(i.body).slice(0, 160))}</span>` : ''}
  <span class="ift">${av(i.by)}<small class="muted">${ago(i.up)}</small>${i.img.length ? `<span class="imgn" title="Images">${I('img')}${i.img.length}</span>` : ''}${i.att.length ? `<span class="imgn" title="PDFs">${I('file')}${i.att.length}</span>` : ''}
  <button type="button" class="vote ${v ? 'on' : ''}" data-vote="${i.id}" aria-pressed="${v}" aria-label="${v ? 'Take back your upvote' : 'Upvote'}" title="${i.votes.map(id => PEOPLE[id]?.name).filter(Boolean).join(', ') || 'Upvote'}">${I('up')}${i.votes.length}</button></span></div></div>` };
function drawIdeas() {
  const g = $('#igrid'); if (!g) return; const q = ui.iq.toLowerCase();
  const list = S.ideas.filter(i => (!ui.is || i.s === ui.is) && (!q || [i.t, i.body, i.tag, ...i.att.map(a => a.name)].some(x => (x || '').toLowerCase().includes(q))))
    .sort((a, b) => ui.isort === 'top' ? b.votes.length - a.votes.length || String(b.up).localeCompare(String(a.up)) : String(b.up).localeCompare(String(a.up)));
  g.innerHTML = list.map(icard).join('') || `<p class="muted">No ideas match.</p>`;
  $$('[data-idea]', g).forEach(c => { c.onclick = e => { if (!e.target.closest('[data-vote]')) openIdea(S.ideas.find(i => i.id === c.dataset.idea)) }; c.onkeydown = e => { if (e.key === 'Enter' && e.target === c) c.click() } });
  $$('[data-vote]', g).forEach(b => b.onclick = () => vote(S.ideas.find(i => i.id === b.dataset.vote), drawIdeas));
}
async function vote(i, then) {
  const before = i.votes; i.votes = i.votes.includes(ME.id) ? i.votes.filter(x => x !== ME.id) : [...i.votes, ME.id]; then();
  try { i.votes = (await api('POST', `ideas/${i.id}/vote`)).votes; then() } catch (e) { i.votes = before; then(); fail(e) }
}
A.ideas = () => {
  $('#newi').onclick = () => openIdea({ id: null, t: '', body: '', s: 'new', tag: '', img: [], att: [], votes: [], by: ME.id, up: new Date().toISOString() });
  const q = $('#iq'); if (q) q.oninput = () => { ui.iq = q.value; drawIdeas() };
  $$('[data-is]').forEach(b => b.onclick = () => { ui.is = b.dataset.is; $$('[data-is]').forEach(x => x.classList.toggle('on', x === b)); drawIdeas() });
  const so = $('#isort'); if (so) so.onchange = () => { ui.isort = so.value; drawIdeas() };
  drawIdeas();
};
/* The idea panel. A new idea is saved once it has a title; images and PDFs can go on before that. */
function openIdea(i) {
  if (!i) return;
  const isNew = !i.id, mine = i.by === ME.id || canEdit();
  let mode = isNew || !i.body.trim() ? 'edit' : 'read', saving = null;
  const opt = (pairs, cur) => pairs.map(([k, n]) => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>${esc(n)}</option>`).join('');
  $('#peek').classList.add('wide');
  $('#peek').innerHTML = `<div class="ph2">${isNew ? 'New idea' : 'Idea'}${i.by ? `<span>·</span><span class="small">shared by ${esc(PEOPLE[i.by]?.name || 'a former member')}</span>` : ''}<span style="margin-left:auto"></span>
   <button type="button" class="vote ${i.votes.includes(ME.id) ? 'on' : ''}" id="ivote" ${isNew ? 'hidden' : ''}>${I('up')}<span>${i.votes.length}</span></button>
   ${!isNew && mine ? `<button class="btn ghost sm" id="idel">${I('trash')}<span class="hide-s">Delete</span></button>` : ''}<button class="btn ghost sm" id="px" aria-label="Close">${I('x')}</button></div>
  <div class="pb2"><label class="sr" for="itt">Title</label><textarea id="itt" class="serif" style="font-size:26px;border:0;padding:0;min-height:0;background:transparent;line-height:1.15" rows="1" maxlength="200" placeholder="What's the idea?">${esc(i.t)}</textarea>
  <div class="props"><span>Status</span><select id="is">${opt(IST, i.s)}</select><span>Tag</span><input type="text" id="itag" maxlength="40" value="${esc(i.tag)}" placeholder="e.g. ZeroLeak, Marketing" list="itags"><datalist id="itags">${[...new Set(S.ideas.map(x => x.tag).filter(Boolean))].map(t => `<option value="${esc(t)}">`).join('')}</datalist></div>
  <div class="f"><span style="display:flex;align-items:center"><span class="muted small">Write-up</span><div class="seg" id="imode" style="margin-left:auto"><button type="button" data-m="read">Read</button><button type="button" data-m="edit">Write</button></div></span>
   <div id="iread" class="md"></div><div id="iedit"><textarea id="ibody" class="docbody" style="min-height:220px" placeholder="Describe it: the problem, who it helps, how it could work. Markdown works: # headings, - lists, **bold**, [links](https://…).">${esc(i.body)}</textarea></div></div>
  <div class="f"><span class="muted small">Images</span><div class="timgs" id="iimgs"></div><input type="file" id="iimf" accept="image/png,image/jpeg,image/webp" multiple hidden></div>
  <div class="f"><span class="muted small">PDFs</span><div id="iatt" class="iatt"></div><input type="file" id="iatf" accept="application/pdf,.pdf" multiple hidden></div>
  ${isNew ? `<div style="display:flex;gap:8px;justify-content:flex-end;align-items:center"><span class="muted small" style="margin-right:auto">Paste or drop screenshots and PDFs anywhere on this panel.</span><button type="button" class="btn" id="icancel">Cancel</button><button type="button" class="btn ink" id="icreate">${I('plus')}Share idea</button></div>` : '<p class="muted small">Paste or drop screenshots and PDFs anywhere on this panel. Changes save as you type.</p>'}</div>`;
  const ups = new Set();
  const save = (fields, ms = 700) => { if (!i.id) return; later('idea-' + i.id, async () => { const patch = {}; fields.forEach(k => patch[k] = k === 'att' ? i.att.map(a => a.id) : i[k]); const r = await api('PATCH', 'ideas/' + i.id, patch); i.up = r.up }, ms) };
  const pend = new Set(); const queue = (k, ms) => { pend.add(k); save([...pend], ms); };
  const flushI = () => flush('idea-' + i.id);
  const show = () => {
    $$('#imode button').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
    $('#iread').hidden = mode !== 'read'; $('#iedit').hidden = mode !== 'edit';
    if (mode === 'read') $('#iread').innerHTML = i.body.trim() ? mdRender(i.body) : '<p class="muted">Nothing written yet. Press Write to add details.</p>';
  };
  const drawImgs = () => { const box = $('#iimgs'); if (!box) return;
    box.innerHTML = i.img.map((id, n) => `<div class="timg"><button type="button" class="tv" data-iv="${n}" aria-label="Open image ${n + 1}"><img src="/api/files/${esc(id)}" alt="" loading="lazy"></button><button type="button" class="tx" data-ix="${n}" aria-label="Remove image ${n + 1}">${I('x')}</button></div>`).join('')
      + [...ups].filter(p => p.kind === 'img').map(() => '<div class="timg up"><span>Uploading…</span></div>').join('')
      + (i.img.length < 12 ? `<button type="button" class="tadd" id="iadd">${I('img')}<b>Add image</b><span>or paste a screenshot</span></button>` : '');
    { const a = $('#iadd'); if (a) a.onclick = () => $('#iimf').click() }
    $$('#iimgs [data-iv]').forEach(b => b.onclick = () => viewImg(i.img, +b.dataset.iv));
    $$('#iimgs [data-ix]').forEach(b => b.onclick = () => { if (i.id && !confirm('Remove this image from the idea?')) return; i.img = i.img.filter((_, n) => n !== +b.dataset.ix); drawImgs(); queue('img', 10) });
  };
  const drawAtt = () => { const box = $('#iatt'); if (!box) return;
    box.innerHTML = i.att.map((a, n) => `<div class="li iat">${I('file')}<span class="t"><a href="/api/files/${esc(a.id)}" target="_blank" rel="noopener">${esc(a.name)}</a><small>PDF${a.size ? ' · ' + kb(a.size) : ''}</small></span><a class="btn ghost sm" href="/api/files/${esc(a.id)}?download=1" title="Download">${I('down')}</a><button type="button" class="btn ghost sm" data-ax="${n}" aria-label="Remove ${esc(a.name)}">${I('x')}</button></div>`).join('')
      + [...ups].filter(p => p.kind === 'pdf').map(p => `<div class="li iat up">${I('file')}<span class="t"><b>${esc(p.name)}</b><small>Uploading…</small></span></div>`).join('')
      + (i.att.length < 10 ? `<button type="button" class="btn sm" id="iatb">${I('upload')}Add PDF</button>` : '');
    { const a = $('#iatb'); if (a) a.onclick = () => $('#iatf').click() }
    $$('#iatt [data-ax]').forEach(b => b.onclick = () => { if (i.id && !confirm('Remove this PDF from the idea?')) return; i.att = i.att.filter((_, n) => n !== +b.dataset.ax); drawAtt(); queue('att', 10) });
  };
  const addFiles = files => {
    const list = [...files], imgs = list.filter(f => /^image\//.test(f.type)), pdfs = list.filter(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    if (list.length && !imgs.length && !pdfs.length) return toast('Ideas take images (PNG, JPEG, WebP) and PDFs');
    const roomI = 12 - i.img.length - [...ups].filter(p => p.kind === 'img').length, roomP = 10 - i.att.length - [...ups].filter(p => p.kind === 'pdf').length;
    if (imgs.length > roomI) toast(roomI > 0 ? `Only ${roomI} more image${roomI === 1 ? '' : 's'} fit` : 'An idea can have up to 12 images');
    if (pdfs.length > roomP) toast(roomP > 0 ? `Only ${roomP} more PDF${roomP === 1 ? '' : 's'} fit` : 'An idea can have up to 10 PDFs');
    const go1 = (f, kind) => { const p = (async () => { try {
        if (kind === 'img') { const r = await upload(await shrinkImg(f), 'idea-image'); i.img = [...i.img, r.id]; queue('img', 10) }
        else { const r = await upload(f, 'idea-pdf'); i.att = [...i.att, { id: r.id, name: r.name, size: r.size }]; queue('att', 10) }
      } catch (e) { fail(e) } finally { ups.delete(p); if (kind === 'img') drawImgs(); else drawAtt() } })(); p.kind = kind; p.name = f.name; ups.add(p) };
    imgs.slice(0, Math.max(0, roomI)).forEach(f => go1(f, 'img')); pdfs.slice(0, Math.max(0, roomP)).forEach(f => go1(f, 'pdf'));
    drawImgs(); drawAtt();
  };
  $('#iimf').onchange = e => { addFiles(e.target.files); e.target.value = '' };
  $('#iatf').onchange = e => { addFiles(e.target.files); e.target.value = '' };
  const pk = $('#peek');
  pk.onpaste = e => { if (!$('#iimgs')) return; const fs2 = [...(e.clipboardData?.files || [])]; if (fs2.length) { e.preventDefault(); addFiles(fs2) } };
  pk.ondragover = e => { if ($('#iimgs') && [...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault() };
  pk.ondrop = e => { if (!$('#iimgs') || !e.dataTransfer?.files?.length) return; e.preventDefault(); addFiles(e.dataTransfer.files) };
  const close = async () => { if (i.id) await flushI(); pk.onpaste = pk.ondragover = pk.ondrop = null; pk.classList.remove('on', 'wide'); $('#scrim').classList.remove('on'); if (location.hash === '#ideas') go() };
  const leaveNew = () => { if (isNew && !i.id && (i.t.trim() || i.body.trim() || i.img.length || i.att.length) && !confirm('Discard this idea? It has not been shared yet.')) return; close() };
  $('#px').onclick = leaveNew; $('#scrim').onclick = leaveNew;
  $$('#imode button').forEach(b => b.onclick = () => { mode = b.dataset.m; show(); if (mode === 'edit') $('#ibody').focus() });
  $('#itt').oninput = e => { i.t = e.target.value; if (i.id && i.t.trim()) queue('t') };
  $('#itt').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (isNew && !i.id) share() } };
  $('#ibody').oninput = e => { i.body = e.target.value; queue('body') };
  $('#is').onchange = e => { i.s = e.target.value; queue('s', 10) };
  $('#itag').oninput = e => { i.tag = e.target.value; queue('tag') };
  const share = async () => {
    if (!i.t.trim()) { toast('Give the idea a title first'); return $('#itt').focus() }
    if (saving) return; const b = $('#icreate'); b.disabled = true; b.textContent = ups.size ? 'Uploading files…' : 'Sharing…';
    if (ups.size) { await Promise.all([...ups]); b.textContent = 'Sharing…' }
    saving = api('POST', 'ideas', { t: i.t, body: i.body, s: i.s, tag: i.tag, img: i.img, att: i.att.map(a => a.id) });
    try { const r = await saving; Object.assign(i, r); S.ideas.unshift(i); toast('Idea shared with the team'); close() }
    catch (e) { saving = null; fail(e); b.disabled = false; b.innerHTML = I('plus') + 'Share idea' }
  };
  if (isNew) { $('#icreate').onclick = share; $('#icancel').onclick = leaveNew }
  const vb = $('#ivote'); if (vb) vb.onclick = () => vote(i, () => { vb.classList.toggle('on', i.votes.includes(ME.id)); vb.querySelector('span').textContent = i.votes.length });
  const del = $('#idel'); if (del) del.onclick = async () => { if (!confirm(`Delete the idea “${i.t || 'Untitled idea'}” with its images and PDFs? This can't be undone.`)) return;
    try { pending.delete('idea-' + i.id); await api('DELETE', 'ideas/' + i.id); S.ideas = S.ideas.filter(x => x !== i); toast('Idea deleted'); close() } catch (e) { fail(e) } };
  show(); drawImgs(); drawAtt();
  pk.classList.add('on'); $('#scrim').classList.add('on'); (isNew ? $('#itt') : $('#px')).focus();
}

/* ---------- Money ---------- */
const INR = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const rs = n => INR.format(n).replace(/\.00$/, '');
const METHODS = ['UPI', 'Card', 'Bank transfer', 'Cash', 'Other'];
const monthKey = d => d.slice(0, 7);
const monthName = k => new Date(k + '-01T00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const canMoney = e => e.by === ME.id || isAdmin();
const pname = id => PEOPLE[id]?.name || (id ? 'Former member' : 'Company');
ui.mm = iso(new Date()).slice(0, 7); ui.mk = ''; ui.mw = ''; ui.mc = '';
function moneyRows() { return S.money.filter(e => (!ui.mm || monthKey(e.d) === ui.mm) && (!ui.mk || e.k === ui.mk) && (!ui.mw || e.who === ui.mw) && (!ui.mc || e.cat === ui.mc)) }
R.money = () => {
  const months = [...new Set([iso(new Date()).slice(0, 7), ...S.money.map(e => monthKey(e.d))])].sort().reverse();
  const cats = [...new Set([...S.moneyCategories.expense, ...S.moneyCategories.income, ...S.money.map(e => e.cat)])];
  const opt = (pairs, cur) => pairs.map(([k, n]) => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>${esc(n)}</option>`).join('');
  return `<div class="ph"><div><h1>Money</h1><p>What the team spends and what comes in. Everyone on the team can see this.</p></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="mcsv">${I('down')}Export CSV</button><button class="btn" id="madd-in">${I('plus')}Money in</button><button class="btn ink" id="madd-out">${I('plus')}Add expense</button></div></div>
  <div class="filt" style="flex-wrap:wrap"><select id="fm" style="width:auto;height:30px">${opt([['', 'All time'], ...months.map(m => [m, monthName(m)])], ui.mm)}</select>
   <div class="seg" id="fk">${[['', 'All'], ['expense', 'Money out'], ['income', 'Money in']].map(([k, n]) => `<button class="${ui.mk === k ? 'on' : ''}" data-k="${k}">${n}</button>`).join('')}</div>
   <select id="fw" style="width:auto;height:30px">${opt([['', 'Everyone'], ...S.team.map(m => [m.id, PEOPLE[m.id].name])], ui.mw)}</select>
   <select id="fc" style="width:auto;height:30px">${opt([['', 'All categories'], ...cats.map(c => [c, c])], ui.mc)}</select></div>
  <div id="mv"></div>`;
};
function drawMoney() {
  const v = $('#mv'); if (!v) return;
  const rows = moneyRows(), sum = (list, k) => list.filter(e => e.k === k).reduce((s, e) => s + e.amt, 0);
  const inn = sum(rows, 'income'), out = sum(rows, 'expense'), allIn = sum(S.money, 'income'), allOut = sum(S.money, 'expense');
  const period = ui.mm ? monthName(ui.mm) : 'All time';
  if (!S.money.length) { v.innerHTML = `<div class="card">${empty('Nothing recorded yet.', 'Press Add expense when someone pays for something, and Money in when a client pays. Everyone sees the totals, so the team knows where money goes.')}</div>`; return }
  const group = (list, key) => { const m = new Map(); list.forEach(e => { const k = key(e); const g = m.get(k) || { k, n: 0, c: 0 }; g.n += e.amt; g.c++; m.set(k, g) }); return [...m.values()].sort((a, b) => b.n - a.n) };
  const bars = (list, color, label) => { const mx = Math.max(1, ...list.map(r => r.n)); return list.map(r => `<div class="bl mbl"><span title="${esc(label(r))}">${esc(label(r))}</span><span class="tr"><i style="width:${r.n / mx * 100}%;${color ? 'background:' + color : ''}"></i></span><b>${rs(r.n)}</b></div>`).join('') };
  const exp = rows.filter(e => e.k === 'expense');
  /* Last 6 months, in and out, ending at the chosen month (or this month). */
  const end = new Date((ui.mm || iso(new Date()).slice(0, 7)) + '-01T00:00'), mlist = [];
  for (let k = 5; k >= 0; k--) { const d = new Date(end.getFullYear(), end.getMonth() - k, 1); mlist.push(iso(d).slice(0, 7)) }
  const base = S.money.filter(e => (!ui.mw || e.who === ui.mw) && (!ui.mc || e.cat === ui.mc));
  const trend = mlist.map(m => ({ m, i: sum(base.filter(e => monthKey(e.d) === m), 'income'), o: sum(base.filter(e => monthKey(e.d) === m), 'expense') }));
  const tmax = Math.max(1, ...trend.flatMap(t => [t.i, t.o]));
  v.innerHTML = `<div class="stack"><div class="kp">
   <div class="card kpi"><span>Money in · ${esc(period)}</span><b class="mon-in">${rs(inn)}</b><small class="muted">${plural(rows.filter(e => e.k === 'income').length, 'entry', 'entries')}</small></div>
   <div class="card kpi"><span>Money out · ${esc(period)}</span><b class="mon-out">${rs(out)}</b><small class="muted">${plural(exp.length, 'entry', 'entries')}</small></div>
   <div class="card kpi"><span>Net · ${esc(period)}</span><b>${inn - out < 0 ? '−' : ''}${rs(Math.abs(inn - out))}</b><small class="${inn - out >= 0 ? 'up' : 'down'}">${inn - out >= 0 ? 'More came in than went out' : 'More went out than came in'}</small></div>
   <div class="card kpi"><span>Balance, all time</span><b>${allIn - allOut < 0 ? '−' : ''}${rs(Math.abs(allIn - allOut))}</b><small class="muted">${rs(allIn)} in, ${rs(allOut)} out</small></div></div>
  <div class="g2"><div class="card"><div class="hd"><h3>Where the money goes</h3><span class="muted small">${esc(period)}</span></div><div class="bd barc">${bars(group(exp, e => e.cat), '#a0603a', r => r.k) || '<p class="muted">No expenses in this period.</p>'}</div></div>
   <div class="card"><div class="hd"><h3>Who spent what</h3><span class="muted small">${esc(period)}</span></div><div class="bd barc">${bars(group(exp, e => e.who), '', r => `${pname(r.k)} (${r.c})`) || '<p class="muted">No expenses in this period.</p>'}</div></div></div>
  <div class="card"><div class="hd"><h3>Last 6 months</h3><div class="legend"><span><i style="background:#5a6b4e"></i>In</span><span><i style="background:#a0603a"></i>Out</span></div></div><div class="bd"><div class="mtrend">${trend.map(t => `<div class="mcol" title="${esc(monthName(t.m))}: ${rs(t.i)} in, ${rs(t.o)} out"><div class="mbars"><i style="height:${t.i / tmax * 100}%;background:#5a6b4e"></i><i style="height:${t.o / tmax * 100}%;background:#a0603a"></i></div><small>${new Date(t.m + '-01T00:00').toLocaleDateString('en-GB', { month: 'short' })}</small></div>`).join('')}</div></div></div>
  <div class="card" style="overflow-x:auto"><div class="hd"><h3>Entries</h3><span class="muted small">${rows.length} in ${esc(period.toLowerCase())}</span></div>${rows.length ? `<table style="min-width:700px"><thead><tr><th>Date</th><th>What</th><th>Who</th><th>Paid by</th><th class="n">Amount</th></tr></thead><tbody>
   ${rows.map(e => `<tr class="mrow" data-money="${e.id}" tabindex="0"><td class="muted">${fmt(e.d)}</td><td><b style="font-weight:500">${esc(e.desc || e.cat)}</b>${e.rc ? ` <span title="Has a receipt">📎</span>` : ''}<br><span class="muted small">${esc(e.cat)}${PJ[e.pj] ? ' · ' + esc(PJ[e.pj][0]) : ''}</span></td><td><span style="display:inline-flex;align-items:center;gap:8px">${av(e.who)}${esc(pname(e.who))}</span></td><td class="muted">${esc(e.m || '–')}</td><td class="n ${e.k === 'income' ? 'mon-in' : 'mon-out'}"><b style="font-weight:500">${e.k === 'income' ? '+' : '−'}${rs(e.amt)}</b></td></tr>`).join('')}</tbody></table>` : empty('No entries match.', 'Change the month or filters above.')}</div></div>`;
  $$('[data-money]').forEach(r => { r.onclick = () => openMoney(S.money.find(e => e.id === r.dataset.money)); r.onkeydown = ev => { if (ev.key === 'Enter') r.click() } });
}
A.money = () => {
  $('#fm').onchange = e => { ui.mm = e.target.value; drawMoney() };
  $$('#fk button').forEach(b => b.onclick = () => { ui.mk = b.dataset.k; $$('#fk button').forEach(x => x.classList.toggle('on', x === b)); drawMoney() });
  $('#fw').onchange = e => { ui.mw = e.target.value; drawMoney() };
  $('#fc').onchange = e => { ui.mc = e.target.value; drawMoney() };
  $('#madd-out').onclick = () => openMoney(null, 'expense'); $('#madd-in').onclick = () => openMoney(null, 'income');
  $('#mcsv').onclick = () => {
    const rows = moneyRows(); if (!rows.length) return toast('Nothing to export for these filters');
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [['Date', 'Type', 'Amount (INR)', 'Category', 'Description', 'Person', 'Paid by', 'Project', 'Receipt'].join(','),
      ...rows.map(e => [e.d, e.k === 'income' ? 'Money in' : 'Expense', e.amt, e.cat, e.desc, pname(e.who), e.m, PJ[e.pj]?.[0] || '', e.rc ? location.origin + '/api/files/' + e.rc : ''].map(q).join(','))].join('\r\n');
    saveText(`thirdbots-money-${ui.mm || 'all-time'}.csv`, '﻿' + csv, 'text/csv');
  };
  drawMoney();
};
function openMoney(e, kind, set) {
  const isNew = !e, ro = !isNew && !canMoney(e);
  const m = e ? { ...e } : { k: kind, amt: '', d: iso(new Date()), cat: '', desc: '', who: ME.id, m: 'UPI', pj: '', rc: '', rn: '', ...set };
  const opt = (pairs, cur) => pairs.map(([k, n]) => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>${esc(n)}</option>`).join('');
  const catOpts = () => { const list = [...S.moneyCategories[m.k]]; if (m.cat && !list.includes(m.cat)) list.unshift(m.cat); return opt([['', 'Choose…'], ...list.map(c => [c, c])], m.cat) };
  $('#peek').classList.remove('wide');
  $('#peek').innerHTML = `<div class="ph2">${isNew ? (m.k === 'income' ? 'Money in' : 'New expense') : m.k === 'income' ? 'Money in' : 'Expense'}${!isNew ? `<span>·</span>added by ${esc(pname(e.by))}` : ''}<span style="margin-left:auto"></span>${!isNew && !ro ? `<button class="btn ghost sm danger" id="mdel">${I('trash')}Delete</button>` : ''}<button class="btn ghost sm" id="px" aria-label="Close">${I('x')}</button></div>
  <form class="pb2" id="mform" autocomplete="off">
   ${ro ? '<div class="err-banner" style="background:var(--infob);color:var(--info)">Only the person who added this entry, or an admin, can change it.</div>' : ''}
   <div class="seg" id="mk" style="justify-self:start">${[['expense', 'Expense'], ['income', 'Money in']].map(([k, n]) => `<button type="button" class="${m.k === k ? 'on' : ''}" data-k="${k}">${n}</button>`).join('')}</div>
   <label class="f">Amount (₹)<input type="text" inputmode="decimal" id="mamt" value="${m.amt === '' ? '' : esc(m.amt)}" placeholder="0" required class="serif" style="font-size:26px;height:50px"></label>
   <div class="props"><span>Date</span><input type="date" id="md" value="${esc(m.d)}" required>
    <span>Category</span><select id="mcat" required>${catOpts()}</select>
    <span id="mwhol">${m.k === 'income' ? 'Received by' : 'Spent by'}</span><select id="mwho">${opt([['', 'Company account'], ...S.team.filter(x => x.active || x.id === m.who).map(x => [x.id, PEOPLE[x.id].name])], m.who)}</select>
    <span>Paid by</span><select id="mm">${opt(METHODS.map(x => [x, x]), m.m || 'Other')}</select>
    <span>Project</span><select id="mpj">${opt([['', 'No project'], ...Object.entries(PJ).map(([k, [n]]) => [k, n])], m.pj)}</select></div>
   <label class="f">What was it for?<input type="text" id="mdesc" maxlength="500" value="${esc(m.desc)}" placeholder="${m.k === 'income' ? 'e.g. Website build, first half, Acme' : 'e.g. Figma subscription for December'}"></label>
   <div class="f"><span class="muted small">Receipt (photo or PDF, up to 4 MB)</span><div id="mrc"></div><input type="file" id="mrcf" accept="image/png,image/jpeg,image/webp,application/pdf" hidden></div>
   ${ro ? '' : `<div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="btn" id="mcancel">Cancel</button><button type="submit" class="btn ink" id="msave">${isNew ? 'Save' : 'Save changes'}</button></div>`}
  </form>`;
  const rc = () => { $('#mrc').innerHTML = m.rc ? `<div class="li" style="border:0;padding:6px 0">${I('file')}<span class="t"><a href="/api/files/${esc(m.rc)}" target="_blank" rel="noopener">${esc(m.rn || 'Receipt')}</a></span>${ro ? '' : '<button type="button" class="btn ghost sm" id="mrcx">Remove</button>'}</div>` : ro ? '<p class="muted small">No receipt.</p>' : `<button type="button" class="btn sm" id="mrcb">${I('upload')}Attach receipt</button>`;
    const b = $('#mrcb'); if (b) b.onclick = () => $('#mrcf').click(); const x = $('#mrcx'); if (x) x.onclick = () => { m.rc = ''; m.rn = ''; rc() } };
  rc();
  $('#mrcf').onchange = async ev => { const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; const b = $('#mrcb'); if (b) { b.disabled = true; b.textContent = 'Uploading…' } try { const r = await upload(f, 'receipt'); m.rc = r.id; m.rn = r.name } catch (er) { fail(er) } rc() };
  $$('#mk button').forEach(b => b.onclick = () => { m.k = b.dataset.k; m.cat = S.moneyCategories[m.k].includes(m.cat) ? m.cat : ''; $$('#mk button').forEach(x => x.classList.toggle('on', x === b)); $('#mcat').innerHTML = catOpts(); $('#mwhol').textContent = m.k === 'income' ? 'Received by' : 'Spent by' });
  if (ro) $$('#mform input,#mform select,#mk button').forEach(x => x.disabled = true);
  const close = () => { $('#peek').classList.remove('on'); $('#scrim').classList.remove('on') };
  $('#px').onclick = close; $('#scrim').onclick = close; const c = $('#mcancel'); if (c) c.onclick = close;
  $('#mform').onsubmit = async ev => {
    ev.preventDefault(); if (ro) return;
    const amt = Number(String($('#mamt').value).replace(/[₹,\s]/g, ''));
    if (!(amt > 0)) { toast('Enter an amount above zero'); return $('#mamt').focus() }
    const body = { k: m.k, amt: Math.round(amt * 100) / 100, d: $('#md').value, cat: $('#mcat').value, desc: $('#mdesc').value.trim(), who: $('#mwho').value, m: $('#mm').value, pj: $('#mpj').value, rc: m.rc || '' };
    if (!body.d) return toast('Pick a date'); if (!body.cat) return toast('Pick a category');
    $('#msave').disabled = true;
    try {
      const saved = await api(isNew ? 'POST' : 'PUT', isNew ? 'money' : 'money/' + e.id, body);
      if (isNew) S.money.unshift(saved); else S.money[S.money.findIndex(x => x.id === e.id)] = saved;
      S.money.sort((a, b) => b.d.localeCompare(a.d) || String(b.at).localeCompare(String(a.at)));
      if (isNew && ui.mm && monthKey(saved.d) !== ui.mm) ui.mm = monthKey(saved.d);
      toast(isNew ? (saved.k === 'income' ? 'Money in recorded' : 'Expense recorded') : 'Entry updated'); close(); if (/^#(money|clients)/.test(location.hash)) go();
    } catch (er) { fail(er); $('#msave').disabled = false }
  };
  const del = $('#mdel'); if (del) del.onclick = async () => { if (!confirm(`Delete this ${e.k === 'income' ? 'money in' : 'expense'} of ${rs(e.amt)}? This can't be undone.`)) return; try { await api('DELETE', 'money/' + e.id); S.money = S.money.filter(x => x.id !== e.id); toast('Entry deleted'); close(); if (/^#(money|clients)/.test(location.hash)) go() } catch (er) { fail(er) } };
  $('#peek').classList.add('on'); $('#scrim').classList.add('on'); (isNew ? $('#mamt') : $('#px')).focus();
}

/* ---------- Team ---------- */
R.team = () => `<div class="ph"><div><h1>Team</h1><p>Who's working on what right now.</p></div><a class="btn" href="#settings" data-acc>${isAdmin() ? 'Manage access' : 'See access'}</a></div>
<div class="g2">${S.team.filter(m => m.active).map(m => { const p = PEOPLE[m.id], ts = S.tasks.filter(t => t.a === m.id && t.s !== 'done'), ck = S.checkins.find(c => c.member_id === m.id); return `<div class="card pj"><div style="display:flex;align-items:center;gap:12px"><span class="av lg" style="background:${p.color}">${esc(p.ini)}</span><span><b style="font-weight:500">${esc(p.name)}</b><br><span class="muted small">${esc([p.title, m.role[0].toUpperCase() + m.role.slice(1)].filter(Boolean).join(' · '))} · ${esc(m.email)}</span></span><span class="chip ${ts.length > 5 ? 'warn' : ''}" style="margin-left:auto">${ts.length} open</span></div>${ck ? `<p class="small"><span class="muted">Today:</span> ${esc(ck.body)}</p>` : ''}${ts.slice(0, 3).map(t => `<button class="li" type="button" data-task="${t.id}" style="padding:8px 0"><span class="st ${t.s}"></span><span class="t"><b>${esc(t.t)}</b></span><span class="due">${fmt(t.d)}</span></button>`).join('') || '<p class="muted small">No open tasks.</p>'}</div>` }).join('')}</div>`;

/* ---------- shell ---------- */
$('#topnew').onclick = () => newTask('todo');
$('#tmore').onclick = () => menu(!$('#app').classList.contains('nav'));
// A tap outside the open menu, or Escape, closes it.
document.addEventListener('click', e => { if ($('#app').classList.contains('nav') && !e.target.closest('#sb,#tmore')) { e.preventDefault(); e.stopPropagation(); menu(false) } }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && $('#app').classList.contains('nav')) { menu(false); $('#tmore').focus() } });
$('#zlink').addEventListener('click', () => menu(false)); // other apps open in their own tab
$('#getapp').onclick = () => { if (inst.event) return installApp(); hold('tb-app-later', false); if (location.hash === '#home') go(); else location.hash = 'home' };
$('#sb').addEventListener('click', e => { if (e.target.closest('a,button')) menu(false) });
$('#signout').onclick = async () => { try { await pushOff().catch(e => console.error(e)); await fetch('/api/auth/sign-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }) } finally { location.assign('/sign-in') } };
addEventListener('hashchange', () => { dl.close?.(); dl.close = null; if (S) go() }); // Back also closes an open daily note
$('#view').innerHTML = '<p class="muted">Loading your workspace…</p>';
refresh().then(() => { if (!onChat()) chatCheck(); return initPush() }, e => { $('#view').innerHTML = `<div class="err-banner">${esc(e.message)}</div><button class="btn" onclick="location.reload()">Try again</button>` });
})();
