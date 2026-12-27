/**
 * Uploads, sent as multipart form data with a `file` field and a `purpose`:
 * "doc" makes a doc from a PDF, Markdown or text file; "receipt" stores a receipt for Money;
 * "task-image" stores a screenshot or photo for a task; "idea-image" and "idea-pdf" store an idea's images and PDFs;
 * "chat-image" and "chat-voice" store an image and a voice note for a chat message; "task-voice" stores a voice note for a task;
 * "daily-file" puts a file in a Daily notes folder; "daily-att" and "client-file" store a file for a daily note and for a client.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { HttpError, requireMember } from '@/lib/member';
import * as D from '@/lib/data';
import { createDailyFile, saveDailyAttachment } from '@/lib/daily';

export async function POST(req: NextRequest) {
  try {
    const me = await requireMember('member');
    const form = await req.formData().catch(() => null);
    const file = form?.get('file');
    if (!form || !(file instanceof File)) throw new HttpError(400, 'Choose a file to upload.');
    if (file.size > D.MAX_FILE) throw new HttpError(413, 'Files can be up to 4 MB.');
    const upload = { name: file.name || 'file', mime: file.type, bytes: Buffer.from(await file.arrayBuffer()) };
    const purpose = form.get('purpose');
    if (purpose === 'doc') return NextResponse.json(await D.createDocFromUpload(me, upload, String(form.get('category') ?? '')));
    if (purpose === 'receipt') return NextResponse.json(await D.saveReceipt(me, upload));
    if (purpose === 'task-image' || purpose === 'idea-image' || purpose === 'chat-image') return NextResponse.json(await D.saveTaskImage(me, upload));
    if (purpose === 'chat-voice' || purpose === 'task-voice') return NextResponse.json(await D.saveVoiceNote(me, upload));
    if (purpose === 'idea-pdf') return NextResponse.json(await D.saveIdeaPdf(me, upload));
    if (purpose === 'daily-file') return NextResponse.json(await createDailyFile(me, upload, String(form.get('folder') ?? '')));
    if (purpose === 'daily-att' || purpose === 'client-file') return NextResponse.json(await saveDailyAttachment(me, upload));
    throw new HttpError(400, 'Unknown upload.');
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: 'The upload failed. Try again.' }, { status: 500 });
  }
}
