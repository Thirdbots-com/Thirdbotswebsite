# Thirdbots

| Folder | What it is | Deployed to |
|---|---|---|
| `website/` | The public site: plain HTML, CSS and one script (`site-connect.js`) | thirdbots.com |
| `admin-app/` | Thirdbots Workspace: the team admin panel (Next.js, Neon, Gemini or Claude) | team.thirdbots.com |
| `logo/` | Brand files | — |

The website reads its published content from the admin panel and sends contact-form briefs and visit analytics to it. Setup, environment variables and deployment steps are in [admin-app/README.md](admin-app/README.md).

On Vercel these are two projects from this one repository: set **Root Directory** to `website` for the site and `admin-app` for the admin panel.
