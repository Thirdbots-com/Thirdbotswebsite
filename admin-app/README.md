# Thirdbots Workspace

The team admin panel: tasks, team chat, daily notes, projects, ideas, docs, money, website analytics, leads and settings. Built with Next.js and Neon (database and sign-in).

## How it fits together

- **Database:** Neon project `raspy-hill-06648778`, branch `production` (`br-flat-haze-bif7v10o`), database `neondb`.
- **Sign-in:** Neon Auth on the same branch. Email and password with a 6-digit email code, or Google.
- **Who gets in:** only emails in the `team_members` table that are active. Admins invite people in Settings, Team access. Everyone else gets a "not on the team" page, even with a valid account. Invites can be a @thirdbots.com work email or a personal one (Gmail and so on).
- **Roles:** Admin (everything, including access), Editor (also settings, and deleting other people's ideas, daily notes and sales leads), Member (tasks, chat, projects, docs, leads).
- **Daily notes:** `lib/daily.ts`, table `daily_items`. Folders, written docs and files in one table; `parent_id` is the folder. Files live in `files`, like every other upload.
- **Clients:** a client is a lead with status `won`, so its contact, calls and notes stay in one place. `projects.client_id` links its projects (`projects.lead_id` is the team member who leads a project), and its payments are the money entries of those projects.
- **Calls and morning summary:** `lib/clients.ts`, tables `lead_calls` and `morning_sent`. Vercel opens `/api/cron/morning` daily at 03:00 UTC (8:30 in India; on the Hobby plan, any time in the hour after). It sends only between 8 and 11 am and once a day.
- **Home page and policy text:** edited in the database (`site_content`, `pages`), not in the panel. The website still reads the published copy from there.
- **Public website hooks** (for thirdbots.com, no sign-in):
  - `GET /api/public/site`: published home page content and settings.
  - `POST /api/public/lead`: the contact form, which lands in Leads under Website leads. Sales leads are in the same table with `source` `manual` or `import`; Excel files are read in the browser.
  - `POST /api/public/track`: page views and clicks, which feed Analytics.
  - `/track.js`: a one-line script for the website that sends both.

## Environment variables

| Name | What it is |
|---|---|
| `DATABASE_URL` | Neon connection string for the production branch (pooled). |
| `NEON_AUTH_BASE_URL` | Neon Auth URL of the same branch. |
| `NEON_AUTH_COOKIE_SECRET` | Random secret, 32+ characters. Make a new one per environment. |
| `ADMIN_EMAILS` | Comma-separated emails that become Admin on first sign-in. |
| `PUBLIC_SITE_ORIGINS` | Website origins allowed to send leads and analytics, e.g. `https://thirdbots.com,https://www.thirdbots.com`. |
| `SMTP_PASSWORD` | Password of support@thirdbots.com. Sends website visitors the 6-digit code that confirms their email. Without it no codes are sent and enquiries still arrive. `SMTP_HOST`, `SMTP_PORT` and `SMTP_USER` change the mailbox. |
| `CRON_SECRET` | Optional. If set, only Vercel can start the morning summary. |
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
