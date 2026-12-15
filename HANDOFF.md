# Thirdbots: handoff (14 Dec 2026)

Where things stand, so anyone (or a new Claude session) can pick up from here.
No secrets are in this file. They live in `admin-app/.env.local` (local only) and in Vercel.

## What's live

| Address | What | Vercel project |
|---|---|---|
| https://thirdbots.com | Public website (`website/`, plain HTML) | `thirdbots-site` |
| https://www.thirdbots.com | Redirects to thirdbots.com | `thirdbots-site` |
| https://team.thirdbots.com | Thirdbots Workspace admin panel (`admin-app/`, Next.js 16) | `thirdbots-admin` |

- GitHub: https://github.com/Thirdbots-com/Thirdbotswebsite (public, owned by the Thirdbots-com organization), branch `main`. Keep it public: on the Hobby plan Vercel cannot deploy private repos owned by an organization. The Vercel GitHub app is installed on Thirdbots-com and both projects are linked to this repo, so pushes to `main` deploy both sites.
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
| Aatish (personal Gmail) | Admin | Signed in |
| Viraj (personal Gmail) | Admin | Signed in (Google) |
| Soham (personal Gmail) | Admin | Invited, not signed in yet |

All four are Admins. Exact addresses are in the workspace's Team page. Consider moving people who only need tasks, docs and leads to Member.

## Recent changes (all on `main` and deployed)

- `e286f3d`: invited personal emails allowed. The database check `team_members_email_check` was also relaxed on both branches.
- `22e0d03`: `admin-app/proxy.ts` finishes "Continue with Google". Before it, Google sign-ins never completed.
- `745c611`: "Edit name" in Team access. Admins can rename anyone; people can rename themselves.

## How to deploy

Both Vercel projects are linked to GitHub (`Thirdbots/Thirdbotswebsite`, branch `main`), so every push to `main` deploys on its own:
- `thirdbots-site` builds from the `website` folder.
- `thirdbots-admin` builds from the `admin-app` folder.

The Vercel account is on the Hobby plan, so it only builds commits whose author is the GitHub user **Thirdbots** (the GitHub login linked to Vercel). Commits by any other GitHub account are blocked. The owner chose to have this repo's local git config commit as Thirdbots (`user.name=Thirdbots`, `user.email=368696741+Thirdbots@users.noreply.github.com`). To let teammates' own pushes deploy, move Vercel to Pro and add them to the team.

## Open items

1. **Sign-in emails (done 15 Dec 2026).** Neon Auth now sends codes from `support@thirdbots.com` through Hostinger SMTP (smtp.hostinger.com, port 465). If the mailbox password changes, update it in the Neon console → Settings → Better Auth → Email provider.
2. **Own Google login client.** The Google screen says "continue to Neon Auth". Create a Google OAuth client in Google Cloud and add it in Neon Auth to show Thirdbots instead.
3. **Security tidy-ups.**
   - Turn on two-factor sign-in for the Vercel account.
   - Make a fresh Gemini API key before wider use; the free tier may let Google use the data.
4. **Optional.**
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
