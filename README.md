# Musify

Offline-first, cross-platform music streaming and local audio player built with Expo SDK 58, React Native, TypeScript, Zustand, `expo-audio`, and `expo-sqlite`.

## Features

- **Multi-Source Aggregation** ([src/services/sources/](src/services/sources/)):
  - **Local Device Music** (`expo-media-library` auto-scan + `expo-document-picker` import)
  - **Audius** (trending & search, no API key required)
  - **HearThis.at** (popular mixes & search, respects per-track download flags)
  - **Internet Archive** (public-domain & Creative Commons audio)
  - **Radio Browser** (live global internet radio streams)
  - **Jamendo** (optional via `EXPO_PUBLIC_JAMENDO_CLIENT_ID` in `.env`)
  - **Custom Audio Server** (configurable in Settings: `/search?q=`, `/trending`, `/tracks/:id`, `/stream/:id`)
- **Offline Downloads** ([downloadManager.ts](src/services/downloads/downloadManager.ts)):
  - Native pause/resume (`DownloadTask.savable()`), concurrent queue limiting, storage quota enforcement, `HEAD`/`Content-Type` extension detection, and local cover art caching.
- **Audio & Player** ([AudioService.ts](src/services/audio/AudioService.ts), [player.tsx](src/app/player.tsx)):
  - Background playback, lock-screen metadata controls, queue reordering, shuffle history, repeat modes (`off` / `all` / `one`), sleep timer (`duration` and `end_of_track`), and dynamic artwork color extraction ([ArtworkColorSampler.tsx](src/components/ArtworkColorSampler.tsx)).
- **Themes & Persistence** ([database.ts](src/services/storage/database.ts), [theme.ts](src/constants/theme.ts)):
  - Dark, AMOLED Black, and Light themes; SQLite persistence for tracks, playlists, liked songs, play counts, downloads, hidden tracks, followed artists, and settings.

## Setup

```bash
npm install
cp .env.example .env # optional: add EXPO_PUBLIC_JAMENDO_CLIENT_ID
npx expo start
```

## Scripts

```bash
npm test              # Run Jest unit & component tests
npm run lint          # Run Expo ESLint checks
npx tsc --noEmit      # Run TypeScript strict type-checking
```

## Over-the-Air (OTA) App Updates

Musify uses `expo-updates` ([appUpdateService.ts](src/services/updates/appUpdateService.ts), [AppUpdateBanner.tsx](src/components/AppUpdateBanner.tsx)) so JavaScript, UI, and asset bug fixes or features push directly to installed Android & iOS apps without rebuilding APKs/IPAs.

### One-Time Setup

1. Link your Expo account & project:
   ```bash
   npx eas-cli login
   npx eas-cli init
   npx eas-cli update:configure
   ```
2. Add an `EXPO_TOKEN` repository secret on GitHub (for [publish-ota-update.yml](.github/workflows/publish-ota-update.yml)).
3. Rebuild and distribute the APK/IPA once so devices include your `extra.eas.projectId` and `updates.url`.

### Publishing Future Updates

- From GitHub Actions: run **Publish OTA Update** (or push changes on `main`), or run locally:
  ```bash
  npx eas-cli update --branch production --message "Fix player bug"
  ```
- Note: Rebuild APK/IPA only when changing native dependencies/permissions or bumping `expo.version` in [app.json](app.json).
