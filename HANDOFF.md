# Thirdbots: handoff (14 Dec 2026)

Where things stand, so anyone (or a new Claude session) can pick up from here.
No secrets are in this file. They live in `admin-app/.env.local` (local only) and in Vercel.

## What's live

| Address | What | Vercel project |
|---|---|---|
| https://thirdbots.com | Public website (`website/`, plain HTML) | `thirdbots-site` |
| https://www.thirdbots.com | Redirects to thirdbots.com | `thirdbots-site` |
| https://team.thirdbots.com | Thirdbots Workspace admin panel (`admin-app/`, Next.js 16) | `thirdbots-admin` |

- GitHub: https://github.com/Thirdbots/Thirdbotswebsite, branch `main`.
- Vercel team: `thirdbots` (Hobby plan; Hobby is non-commercial, so move to Pro).
- DNS stays at Hostinger (nameservers unchanged, so email keeps working):
  - `A @` → `216.198.79.1`
  - `CNAME www` → `0775f2db3267f3cc.vercel-dns-017.com`
  - `CNAME team` → `eeba9cf2e039a4af.vercel-dns-017.com`
  - MX → Hostinger mail (untouched).

## How the pieces connect

- The website loads `site-connect.js`, which reads `<meta name="thirdbots-workspace" content="https://team.thirdbots.com">` on each page.
  - It shows the published home page, services, sections, settings and policies from `GET /api/public/site`.
  - It sends contact-form briefs to `POST /api/public/lead`, which go to Leads and an inbox notice.
  - It loads `/track.js` for Analytics.
- If the workspace is down, the site shows its built-in text and the form falls back to email (support@thirdbots.com).
- `PUBLIC_SITE_ORIGINS` (in Vercel) must list every website address.
- Database: Neon project `raspy-hill-06648778`.
  - Production branch: `br-flat-haze-bif7v10o`.
  - Test branch: `claude-test` / `br-cold-bar-bi835rcu`, holding test data only; safe to delete later.
- Sign-in: Neon Auth, with email and password plus a 6-digit code, or Google.
  - Only emails invited in Settings → Team access get in. Work and personal emails are both allowed.
  - `ADMIN_EMAILS=support@thirdbots.com` becomes Admin on first sign-in.
  - Trusted domain in Neon Auth: `https://team.thirdbots.com`.
- AI assistant: Gemini (`gemini-3.5-flash`, low thinking) by default. Claude is available via `AI_PROVIDER`.

## Team (Settings → Team access)

| Who | Role | Status |
|---|---|---|
| support@thirdbots.com | Admin | Signed in |
| aatisharote07@gmail.com | Admin | Signed in |
| viraj.gawari28@gmail.com | Admin | Signed in (Google) |
| sohamsgujar03@gmail.com | Admin | Invited, not signed in yet |

All four are Admins. Consider moving people who only need tasks, docs and leads to Member.

## Recent changes (all on `main` and deployed)

- `e286f3d`: invited personal emails allowed. The database check `team_members_email_check` was also relaxed on both branches.
- `22e0d03`: `admin-app/proxy.ts` finishes "Continue with Google". Before it, Google sign-ins never completed.
- `745c611`: "Edit name" in Team access. Admins can rename anyone; people can rename themselves.

## How to deploy right now

Vercel is **not linked to GitHub yet**, so pushes don't deploy on their own. Vercel also blocks CLI deploys from a git folder, because the commit author's email isn't a Vercel team member. Until GitHub is linked, deploy a clean copy:

```bash
git archive HEAD:admin-app | tar -x -C <empty folder>   # or HEAD:website
cp -r admin-app/.vercel <that folder>/                    # or website/.vercel
cd <that folder> && npx vercel@69 deploy --prod --yes --scope thirdbots
```

Neither Vercel project has a Root Directory set (it is `null`), because the CLI deploys from inside each folder.

## Open items

1. **Link GitHub to Vercel.** In Vercel → `thirdbots-site` → Settings → Git → Connect, install the Vercel GitHub app on the **Thirdbots** organization and allow `Thirdbotswebsite`. Then connect both projects and set Root Directory to `website` and `admin-app`. Every push to `main` will then deploy.
2. **Sign-in codes go to Spam.** They come from Neon's shared sender `auth@mail.myneon.app`. Fix: in the Neon console → Auth → Email, use your own SMTP (for example support@thirdbots.com through Hostinger). Enter that mailbox password there yourself.
3. **Own Google login client.** The Google screen says "continue to Neon Auth". Create a Google OAuth client in Google Cloud and add it in Neon Auth to show Thirdbots instead.
4. **Security tidy-ups.**
   - Turn on two-factor sign-in for the Vercel account.
   - Make a fresh Gemini API key before wider use; the free tier may let Google use the data.
5. **Optional.**
   - A "Copy invite message" button in Team access.
   - Delete the Neon test branch when no longer needed.
   - The old static admin preview (`admin/`, git-ignored) can be thrown away.

## Local development

```bash
cd admin-app
npm install
npm run dev:local     # uses .env.development.local → the test branch; --use-system-ca for this PC's certificates
```

Set `DEV_AUTH_EMAIL=tester@thirdbots.com` in `.env.development.local` to skip sign-in locally. Keep it commented out otherwise.
