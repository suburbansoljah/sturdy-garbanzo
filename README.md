# Capitol Police Patrol Assist

Offline field reference (PWA and Android app) for NRS statutes, plate prefixes, local codes, and booking codes.

- `npm ci`, then `npm run build:mobile` builds the web app into `dist-mobile/`.
- `npx cap sync android` copies it into the Android project.
- GitHub Actions publish the PWA (Pages) and build the Android APK.
- Charge library: `src/data/field-library.json`. Crime elements: `npm run build:offenses`.
- Downloads page: put files in `mobile/public/downloads/`.
