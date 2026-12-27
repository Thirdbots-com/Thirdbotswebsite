/* eslint-disable @typescript-eslint/no-explicit-any -- database rows are untyped JSON-like records */
/**
 * The workspace API. Every route checks the caller is an active team member,
 * and settings need the editor role.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { HttpError, requireMember, type Member, type Role } from '@/lib/member';
import * as D from '@/lib/data';
import * as P from '@/lib/push';
import * as C from '@/lib/chat';
import * as Y from '@/lib/daily';
import * as L from '@/lib/clients';

type Ctx = { me: Member; body: any; params: string[]; url: URL };
type Handler = (c: Ctx) => Promise<unknown>;
type RouteDef = [method: string, pattern: string, role: Role, handler: Handler];

const routes: RouteDef[] = [
  ['GET', 'state', 'member', ({ me }) => D.loadState(me)],
  ['GET', 'analytics', 'member', ({ url }) => D.analyticsSummary(Number(url.searchParams.get('days')) || 30)],

  ['POST', 'tasks', 'member', ({ me, body }) => D.createTask(me, body)],
  ['PATCH', 'tasks/:n', 'member', ({ me, body, params }) => D.updateTask(me, Number(params[0]), body)],
  ['DELETE', 'tasks/:n', 'member', ({ me, params }) => D.deleteTask(me, Number(params[0]))],
  ['POST', 'tasks/:n/voice', 'member', ({ me, body, params }) => D.addTaskVoice(me, Number(params[0]), body)],
  ['DELETE', 'tasks/:n/voice/:id', 'member', ({ params }) => D.deleteTaskVoice(Number(params[0]), params[1])],
  ['GET', 'tasks/:n/comments', 'member', ({ params }) => D.listComments(Number(params[0]))],
  ['POST', 'tasks/:n/comments', 'member', ({ me, body, params }) => D.addComment(me, Number(params[0]), body?.body)],

  ['POST', 'projects', 'member', ({ me, body }) => D.createProject(me, body)],
  ['PATCH', 'projects/:id', 'member', ({ me, body, params }) => D.updateProject(me, params[0], body)],
  ['DELETE', 'projects/:id', 'member', ({ me, params }) => D.deleteProject(me, params[0])],

  ['PUT', 'settings', 'editor', ({ me, body }) => D.saveSettings(me, body)],

  ['POST', 'leads', 'member', ({ me, body }) => D.createLead(me, body)],
  ['POST', 'leads/import', 'member', ({ me, body }) => D.importLeads(me, body)],
  ['PATCH', 'leads/:id', 'member', ({ me, body, params }) => D.updateLead(me, params[0], body)],
  ['GET', 'leads/:id/calls', 'member', ({ params }) => L.listCalls(params[0])],
  ['POST', 'leads/:id/calls', 'member', ({ me, body, params }) => L.addCall(me, params[0], body)],
  ['DELETE', 'leads/:id/calls/:call', 'member', ({ me, params }) => L.deleteCall(me, params[0], params[1])],
  ['DELETE', 'leads/:id', 'member', ({ me, params }) => D.deleteLead(me, params[0])],

  ['POST', 'team', 'admin', ({ me, body }) => D.inviteMember(me, body)],
  ['PATCH', 'team/:id', 'member', ({ me, body, params }) => D.updateMember(me, params[0], body)],

  ['POST', 'checkins', 'member', ({ me, body }) => D.postCheckin(me, body?.body)],
  ['POST', 'inbox/read', 'member', ({ me }) => D.markNotificationsRead(me)],

  ['GET', 'chat', 'member', ({ url }) => C.listChat(url.searchParams.get('before'), url.searchParams.get('kind'))],
  ['POST', 'chat', 'member', ({ me, body }) => C.sendChat(me, body)],
  ['GET', 'chat/unread', 'member', ({ me }) => C.chatUnread(me)],
  ['POST', 'chat/read', 'member', ({ me, body }) => C.markChatRead(me, body)],
  ['PATCH', 'chat/:id', 'member', ({ body, params }) => C.linkChatTask(params[0], body)],
  ['DELETE', 'chat/:id', 'member', ({ me, params }) => C.deleteChat(me, params[0])],
  ['POST', 'chat/:id/copy-images', 'member', ({ me, params }) => C.copyChatImages(me, params[0])],

  ['GET', 'push', 'member', () => P.pushKey()],
  ['POST', 'push', 'member', ({ me, body }) => P.subscribe(me, body)],
  ['POST', 'push/choose', 'member', ({ me, body }) => P.choosePush(me, body)],
  ['POST', 'push/off', 'member', ({ me, body }) => P.unsubscribe(me, body)],
  ['POST', 'push/morning', 'member', ({ me }) => L.sendMyDay(me)],
  ['POST', 'push/test', 'member', ({ me }) => P.sendTest(me)],

  ['POST', 'docs', 'member', ({ me, body }) => D.createDoc(me, body)],
  ['PATCH', 'docs/:id', 'member', ({ me, body, params }) => D.updateDoc(me, params[0], body)],
  ['DELETE', 'docs/:id', 'member', ({ me, params }) => D.deleteDoc(me, params[0])],

  ['GET', 'daily', 'member', ({ url }) => Y.listDaily(url.searchParams.get('q'))],
  ['POST', 'daily', 'member', ({ me, body }) => Y.createDaily(me, body)],
  ['GET', 'daily/:id', 'member', ({ params }) => Y.getDaily(params[0])],
  ['PATCH', 'daily/:id', 'member', ({ me, body, params }) => Y.updateDaily(me, params[0], body)],
  ['DELETE', 'daily/:id', 'member', ({ me, params }) => Y.deleteDaily(me, params[0])],

  ['POST', 'ideas', 'member', ({ me, body }) => D.createIdea(me, body)],
  ['PATCH', 'ideas/:id', 'member', ({ me, body, params }) => D.updateIdea(me, params[0], body)],
  ['POST', 'ideas/:id/vote', 'member', ({ me, params }) => D.voteIdea(me, params[0])],
  ['DELETE', 'ideas/:id', 'member', ({ me, params }) => D.deleteIdea(me, params[0])],

  ['POST', 'money', 'member', ({ me, body }) => D.createMoney(me, body)],
  ['PUT', 'money/:id', 'member', ({ me, body, params }) => D.updateMoney(me, params[0], body)],
  ['DELETE', 'money/:id', 'member', ({ me, params }) => D.deleteMoney(me, params[0])],
];

function match(method: string, path: string[]) {
  for (const [m, pattern, role, handler] of routes) {
    if (m !== method) continue;
    const parts = pattern.split('/');
    if (parts.length !== path.length) continue;
    const params: string[] = [];
    if (parts.every((p, i) => (p.startsWith(':') ? (params.push(decodeURIComponent(path[i])), true) : p === path[i]))) return { role, handler, params };
  }
  return null;
}

async function handle(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const hit = match(req.method, path);
  if (!hit) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  try {
    const me = await requireMember(hit.role);
    const body = req.method === 'GET' || req.method === 'DELETE' ? null : await req.json().catch(() => ({}));
    const result = await hit.handler({ me, body, params: hit.params, url: new URL(req.url) });
    return NextResponse.json(result ?? { ok: true });
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof ZodError) return NextResponse.json({ error: e.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ') }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
