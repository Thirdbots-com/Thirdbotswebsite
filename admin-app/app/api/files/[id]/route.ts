/** Serves an uploaded file to signed-in team members. Add ?download=1 to save it instead of opening it. */
import { NextResponse, type NextRequest } from 'next/server';
import { HttpError, requireMember } from '@/lib/member';
import { getFile } from '@/lib/data';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireMember('member');
    const f = await getFile((await params).id);
    if (!f) return NextResponse.json({ error: 'File not found.' }, { status: 404 });
    const how = req.nextUrl.searchParams.get('download') ? 'attachment' : 'inline';
    return new NextResponse(new Uint8Array(f.data), {
      headers: {
        'Content-Type': f.mime,
        'Content-Length': String(f.data.length),
        'Content-Disposition': `${how}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=3600',
      },
    });
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: 'Could not open the file.' }, { status: 500 });
  }
}
