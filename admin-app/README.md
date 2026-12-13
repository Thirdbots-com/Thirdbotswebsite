# Thirdbots Workspace

The team admin panel: website analytics, home page and policy editing, leads, settings, tasks, projects, docs, and an AI chat assistant (Gemini or Claude). Built with Next.js and Neon (database and sign-in).

## How it fits together

- **Database:** Neon project `raspy-hill-06648778`, branch `production` (`br-flat-haze-bif7v10o`), database `neondb`.
- **Sign-in:** Neon Auth on the same branch. Email and password with a 6-digit email code, or Google.
- **Who gets in:** only emails in the `team_members` table that are active. Admins invite people in Settings, Team access. Everyone else gets a "not on the team" page, even with a valid account. Invites can be a @thirdbots.com work email or a personal one (Gmail and so on).
- **Roles:** Admin (everything, including access), Editor (website, pages, settings), Member (tasks, projects, docs, leads).
- **Assistant:** `/api/claude` answers with Gemini (`lib/gemini.ts`, Gemini 3.5 Flash) or Claude (`lib/claude.ts`, Claude Opus 5.5). Both use the same tools, which act as the signed-in person. It can change tasks, docs and drafts. Publishing, emailing and deleting stay with people. Each change is logged in `activity_log` with `by_claude = true` (the column name is historical; it means "by the assistant"). The screens show whichever assistant is active.
- **Public website hooks** (for thirdbots.com, no sign-in):
  - `GET /api/public/site`: published home page content and settings.
  - `POST /api/public/lead`: the contact form, which lands in Leads.
  - `POST /api/public/track`: page views and clicks, which feed Analytics.
  - `/track.js`: a one-line script for the website that sends both.

## Environment variables

| Name | What it is |
|---|---|
| `DATABASE_URL` | Neon connection string for the production branch (pooled). |
| `NEON_AUTH_BASE_URL` | Neon Auth URL of the same branch. |
| `NEON_AUTH_COOKIE_SECRET` | Random secret, 32+ characters. Make a new one per environment. |
| `ADMIN_EMAILS` | Comma-separated emails that become Admin on first sign-in. |
| `GEMINI_API_KEY` | Gemini API key, from aistudio.google.com. |
| `GEMINI_MODEL` | Optional. Defaults to `gemini-3.5-flash`. |
| `GEMINI_THINKING` | Optional. `low` (default, a few seconds per answer) or `high` (slower, more careful). |
| `ANTHROPIC_API_KEY` | Optional. Claude API key, from platform.claude.com, then Settings, API keys. |
| `AI_PROVIDER` | Optional: `gemini` or `claude`. Without it, Claude is used when `ANTHROPIC_API_KEY` is set, otherwise Gemini. |
| `PUBLIC_SITE_ORIGINS` | Website origins allowed to send leads and analytics, e.g. `https://thirdbots.com,https://www.thirdbots.com`. |
| `APP_TIMEZONE` | Optional. Defaults to `Asia/Kolkata`. Sets what "today" means. |

`.env.local` holds the production values for local use. `.env.development.local` points local development at the `claude-test` branch, so testing never touches real data. Never commit either file.

## Run locally

```
npm install
npm run dev:local
```

Open http://localhost:3000. `dev:local` is `next dev` with the system certificate store trusted, which this Windows machine needs to reach Neon.

## Deploy (Vercel)

1. Push this folder to a GitHub repository and import it in Vercel.
2. Add the environment variables above in Vercel, under Production.
3. Add your domain in Vercel, for example `team.thirdbots.com`.
4. In Neon, open Auth, then Domains, and add `https://team.thirdbots.com`. Sign-in fails with "Invalid origin" until you do.
5. For Google sign-in in production, create a Google OAuth client and add it in Neon Auth. Neon's shared Google keys are for development only.
6. Deploy the website (the four HTML files plus `site-connect.js` and `favicon.svg`) to thirdbots.com.

## How the website is connected

The website stays plain HTML, so it can be hosted anywhere. Each page has:

```html
<meta name="thirdbots-workspace" content="https://team.thirdbots.com">
<script src="site-connect.js"></script>
```

`site-connect.js` reads `GET /api/public/site` and shows what was last **published** here:

| In the workspace | On the website |
|---|---|
| Home page: hero | Headline, intro and button |
| Home page: services | Service cards (name, label, description, points, button), the "Two services" heading, and the choices in the contact form |
| Home page: sections | Which sections show, and their order |
| Settings | Contact email (every email link), tagline, social links, SEO title and description |
| Pages and policies | Privacy, terms and data deletion text, with the contents list rebuilt |

It also loads `/track.js` (visits and clicks for Analytics) and sends the contact form to `POST /api/public/lead` (Leads, plus an inbox notice for admins and editors).

If the workspace can't be reached, the text written in the HTML shows instead and the form falls back to "Open in email". Content that was loaded once is kept in the visitor's browser for the next visit.

- If the workspace moves, change the `thirdbots-workspace` meta tag in all four pages.
- `PUBLIC_SITE_ORIGINS` must list every address the website is served from, or the browser blocks these calls.
- A publish shows on the website within about 30 seconds (the hosting CDN may keep the content that long).
