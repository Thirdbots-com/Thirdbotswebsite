/**
 * Endpoints the public website (thirdbots.com) calls without signing in:
 *   GET  /api/public/site   published home page content and settings
 *   POST /api/public/lead   the contact form
 *   POST /api/public/confirm, /api/public/resend   the 6-digit code that proves an enquiry's email is genuine
 *   POST /api/public/track  page views and button clicks for Analytics
 * Only origins listed in PUBLIC_SITE_ORIGINS may call them from a browser.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { createPublicLead, getPublishedSite, PublicLeadInput, recordEvent } from '@/lib/data';
import { checkEmail, confirmLead, resendCode, startConfirm } from '@/lib/email-check';
import { HttpError } from '@/lib/member';

const allowed = () => (process.env.PUBLIC_SITE_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);

function cors(req: NextRequest) {
  const origin = req.headers.get('origin') || '';
  const ok = allowed().includes(origin);
  return {
    ok: ok || !origin, // same-origin and server-to-server calls send no Origin header
    // Vary on every answer, so a cached reply for one origin is never reused for another.
    headers: ok
      ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' }
      : ({ Vary: 'Origin' } as Record<string, string>),
  };
}

export async function OPTIONS(req: NextRequest) {
  const c = cors(req);
  return new NextResponse(null, { status: c.ok ? 204 : 403, headers: c.headers });
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const c = cors(req);
  if (path.join('/') !== 'site') return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const site = await getPublishedSite();
  // Browsers always ask again, so a publish shows on the next visit; the hosting CDN may keep a copy for 30 seconds.
  return NextResponse.json(site, {
    headers: { ...c.headers, 'Cache-Control': 'public, max-age=0, must-revalidate', 'CDN-Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120' },
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const c = cors(req);
  if (!c.ok) return NextResponse.json({ error: 'Origin not allowed' }, { status: 403 });
  try {
    const body = await req.json().catch(() => ({}));
    if (path.join('/') === 'lead') {
      if (body?.website) return NextResponse.json({ ok: true }, { headers: c.headers }); // hidden spam-trap field
      const email = PublicLeadInput.parse(body).email.toLowerCase(), { check, hint } = await checkEmail(email);
      if (check === 'dead') return NextResponse.json({ field: 'email', error: hint ? `That address can’t receive email. Did you mean ${hint}?` : 'That address can’t receive email. Please check it.' }, { status: 422, headers: c.headers });
      const { id } = await createPublicLead(body, check);
      // The enquiry is saved by now: a problem with the code must not look like a failed enquiry.
      const confirm = check !== 'throwaway' && (await startConfirm(id, email).catch((e) => (console.error(e), false)));
      return NextResponse.json({ ok: true, ...(confirm ? { confirm: id } : {}) }, { headers: c.headers });
    }
    if (path.join('/') === 'confirm') {
      await confirmLead(body);
      return NextResponse.json({ ok: true }, { headers: c.headers });
    }
    if (path.join('/') === 'resend') {
      await resendCode(body);
      return NextResponse.json({ ok: true }, { headers: c.headers });
    }
    if (path.join('/') === 'track') {
      await recordEvent(body, req.headers.get('x-vercel-ip-country'));
      return new NextResponse(null, { status: 204, headers: c.headers });
    }
    return NextResponse.json({ error: 'Not found' }, { status: 404, headers: c.headers });
  } catch (e) {
    if (e instanceof ZodError) return NextResponse.json({ error: 'Please check the form and try again.' }, { status: 400, headers: c.headers });
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status, headers: c.headers });
    console.error(e);
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500, headers: c.headers });
  }
}
