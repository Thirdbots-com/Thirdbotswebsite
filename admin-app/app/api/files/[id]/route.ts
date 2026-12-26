/** Serves an uploaded file to signed-in team members. Add ?download=1 to save it instead of opening it. */
import { NextResponse, type NextRequest } from 'next/server';
import { HttpError, requireMember } from '@/lib/member';
import { byteRange, getFile } from '@/lib/data';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireMember('member');
    const f = await getFile((await params).id);
    if (!f) return NextResponse.json({ error: 'File not found.' }, { status: 404 });
    // Office files and ZIPs always download; the browser can't show them.
    const how = req.nextUrl.searchParams.get('download') || !/^(image|audio|text)\/|^application\/pdf$/.test(f.mime) ? 'attachment' : 'inline';
    const audio = f.mime.startsWith('audio/'), size = f.data.length;
    const part = audio ? byteRange(req.headers.get('range'), size) : null;
    if (part === 'invalid') return new NextResponse(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    const data = part ? f.data.subarray(part.start, part.end + 1) : f.data;
    return new NextResponse(new Uint8Array(data), {
      status: part ? 206 : 200,
      headers: {
        'Content-Type': f.mime,
        'Content-Length': String(data.length),
        ...(audio && { 'Accept-Ranges': 'bytes' }),
        ...(part && { 'Content-Range': `bytes ${part.start}-${part.end}/${size}` }),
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
