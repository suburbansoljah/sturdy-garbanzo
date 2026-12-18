# Capitol Police Patrol Assist

Offline field reference (PWA, Android app, and portable Windows program) for NRS statutes, plate prefixes,
ordinances, and booking codes.

## What each GitHub Action produces

| Action | What you download |
| --- | --- |
| Android CI | The phone APK |
| MDC PWA | Nothing to download. It publishes the website. |
| Portable program | The `PatrolAssist` folder with `PatrolAssist.exe` |
| Check NRS against the Legislature | A report (and, if asked, refreshed NRS files) |

## Working on the code

- `npm ci`, then `npm run build:mobile` builds the web app into `dist-mobile/`.
- Charge library: `src/data/field-library.json`. Crime elements: `npm run build:offenses`.
- Phone directory, templates, links: `src/data/directory.json`, `templates.json`, `links.json`.
- Downloads page: put files in `mobile/public/downloads/`.
- Portable program: `portable/` (Go). The workflow builds and tests it.
