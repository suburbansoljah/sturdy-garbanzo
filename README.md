# Capitol Police Patrol Assist

Offline field reference (PWA, Android app, and portable Windows program) for NRS statutes, plate prefixes,
ordinances, and booking codes.

## What each GitHub Action produces

| Action | What you download |
| --- | --- |
| Android CI | The phone APK |
| MDC PWA | Nothing to download. It publishes the website. |
| Portable program | The `PatrolAssist` folder with `PatrolAssist.exe` |
| Check NRS against the Legislature | A report listing where the NRS library differs from the Legislature's site |

## Working on the code

- `npm ci`, then `npm run build:mobile` builds the web app into `dist-mobile/`.
- NRS: the full text is in `nrs-library/` (one text file per Title). `npm run build:mobile` turns it into the
  files the app reads. To update the NRS, replace those text files and publish again.
- Charge library: `src/data/field-library.json`. The Crime Elements list is rebuilt from the NRS text on every build:
  it covers the crime chapters plus every statute used on a Common card.
- Phone directory, templates, links: `src/data/directory.json`, `templates.json`, `links.json`.
- Downloads page: put files in `mobile/public/downloads/`.
- Portable program: `portable/` (Go). The workflow builds and tests it.
