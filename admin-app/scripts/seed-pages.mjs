// One-off: copy the policy page text from the preview into the pages table.
import fs from 'node:fs';
import { neon } from '@neondatabase/serverless';
const env = Object.fromEntries(fs.readFileSync('.env.local','utf8').split('\n').filter(l=>/^[A-Z_]+=/.test(l)).map(l=>[l.slice(0,l.indexOf('=')),l.slice(l.indexOf('=')+1)]));
const src = fs.readFileSync(process.argv[2],'utf8');
const POL = JSON.parse(src.match(/const POL=(\{.*?\});\n/s)[1]);
const sql = neon(process.env.DATABASE_URL || env.DATABASE_URL);
for (const [slug, html] of Object.entries(POL)) {
  const r = await sql`update public.pages set draft_html=${html}, published_html=${html} where slug=${slug} and draft_html='' returning slug`;
  console.log(slug, html.length, r.length ? 'seeded' : 'skipped (already has text)');
}
