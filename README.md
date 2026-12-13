# Vikon Studio

An AI video creation studio built with **Next.js**, **TypeScript**, **Tailwind CSS**, and a provider layer for **Luma Ray 3.2**, **Runway**, **Google Gemini Omni**, **Kling**, **MiniMax Hailuo**, **OpenAI Sora** (legacy), or a **self-hosted GPU worker**.

Describe a shot, pick a frame shape and camera move, and Vikon turns it into a 5- or 10-second cinematic clip. Renders are tracked live in a screening room and kept in a local render index.

## Features

- **Text to video** and **image to video** (start frame, end frame, or both)
- **Seven provider slots**: Luma Ray 3.2, Runway Gen-4.5, Google Omni Flash, Kling 2.6, MiniMax Hailuo H3, OpenAI Sora 2 (retired), self-hosted worker
- Controls adapt to each provider: aspect ratios, resolutions, durations, looping and anchor frames are filtered to what the model actually supports
- **Self-hosted provider** for your own worker (Wan / LTX + Diffusers)
- 6 aspect ratios, 4 resolutions (360p → 1080p), 5s / 10s durations, loop
- Camera-move presets appended to the prompt
- Prompt idea chips and ⌘/Ctrl + Enter to render
- Live status polling with an estimated progress bar and elapsed timer
- Screening room with in-page playback, download, open, copy prompt
- Gallery of recent renders with hover previews and one-click reuse
- Studio-grade dark UI with responsive layout
- **In-app Settings**: pick a provider and save/test/remove its keys without editing files
- Clear setup state when nothing is configured, plus provider error mapping
- **Windows desktop app** (Electron) with a Desktop shortcut or installer
- **Android companion app** (Capacitor) that mirrors the desktop over Tailscale or LAN

## Getting started

```bash
npm install
cp .env.example .env.local
```

Start the app:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and click **Settings** to choose a provider and paste its API key. Keys are saved to `./.vikon/config.json` during development and to `%APPDATA%\Vikon Studio\config.json` in the desktop build.

Environment variables still work and always win over saved settings:

```env
# Luma example — the default provider
LUMA_AGENTS_API_KEY=luma-api-your-key-here
```

> Keys are only read on the server. They are never sent to the browser.

## Providers

Every backend implements the same small `VideoProvider` interface, so the studio UI is identical across providers. Settings shows one tab per provider; only the active provider needs credentials.

| Provider | Models | Env variable(s) |
| --- | --- | --- |
| Luma Ray 3.2 (default) | `ray-3.2` | `LUMA_AGENTS_API_KEY` |
| Runway | `gen4.5`, `gen4_turbo` | `RUNWAY_API_KEY` |
| Google Gemini Omni | `gemini-omni-1.2-flash` | `GEMINI_API_KEY` |
| Kling | `kling-v2-6`, `kling-v2-5-turbo` | `KLING_ACCESS_KEY`, `KLING_SECRET_KEY` |
| MiniMax Hailuo | `MiniMax-H3`, `MiniMax-H3-Highspeed`, `MiniMax-H3-Lite` | `MINIMAX_API_KEY` |
| OpenAI Sora (retired) | `sora-2`, `sora-2-pro` | `OPENAI_API_KEY` |
| Self-hosted | worker models | `VIKON_CUSTOM_BASE_URL`, `VIKON_CUSTOM_API_KEY` |

Use `VIKON_PROVIDER=luma|runway|google|kling|minimax|openai|custom` to pin the active provider; otherwise the last choice saved in Settings is used.

### Luma (default)

- Base URL: `https://agents.lumalabs.ai/v1`
- Create: `POST /generations` with `{ model: "ray-3.2", type: "video", prompt, aspect_ratio, video: { resolution, duration, loop, start_frame, end_frame } }`
- Poll: `GET /generations/{id}` — states are `queued`, `processing`, `completed`, `failed`
- Output MP4s are presigned URLs that expire after about an hour; the app re-polls finished renders to mint fresh links
- The Agents API has **no list endpoint**, so Vikon keeps its own index at `<config dir>/history.json`

`LUMA_API_KEY` is still accepted as a legacy alias for `LUMA_AGENTS_API_KEY`.

### Runway

- Base URL: `https://api.dev.runwayml.com`, `X-Runway-Version: 2024-11-06`
- Create: `POST /v1/text_to_video` or `/v1/image_to_video` (when a start frame is set)
- Poll: `GET /v1/tasks/{id}` — `PENDING`, `RUNNING`, `SUCCEEDED`, `FAILED`
- `gen4.5` renders 16:9 or 9:16 only; `gen4_turbo` accepts more ratios
- **Test connection** calls `GET /v1/avatars?limit=1`, a read-only request

### Google Gemini Omni

- Replaces the retired Veo 3.1 preview (shut down Oct 22, 2026)
- `POST https://generativelanguage.googleapis.com/v1beta/interactions?key=…` with `response_format: { type: "video", … }`
- Synchronous: the MP4 arrives base64-encoded in `steps[].content[]` and is stored locally
- First/last-frame interpolation is limited to 3–10 s clips
- No list endpoint, so history comes from the local index

### Kling

- `POST https://api.klingai.com/v1/videos/text2video` or `/image2video`
- Auth: short-lived HS256 JWT signed locally from the access + secret keys
- Poll: `GET /v1/videos/{path}/{task_id}`; video links land in `task_result.videos[].url`
- `image` is the start frame, `image_tail` the end frame; 720p → `std`, 1080p → `pro`

### MiniMax Hailuo

- `POST https://api.minimax.io/v2/video_generation`, then poll `GET /v2/query/video_generation/{task_id}`
- Resolutions map 720p → `768P` and 1080p → `2K`
- Supports text, first frame, last frame, or both as content roles

### OpenAI Sora (legacy)

OpenAI shut down the Sora 2 Videos API on **Sep 24, 2026**. The adapter and UI are kept for archival renders and OpenAI-compatible endpoints, and both Settings and the composer show a retirement warning. New renders will fail unless the endpoint is restored or replaced.

### Self-hosted worker

The **Self-hosted** provider calls the worker contract implemented in [`worker/`](worker/README.md): health, models, create, poll, list, delete, and static output files. Set the worker URL and optional bearer key in **Settings → Self-hosted**, or with `VIKON_CUSTOM_BASE_URL` / `VIKON_CUSTOM_API_KEY`.

Use `VIKON_PROVIDER=custom` to force the self-hosted provider, or pick it in the app.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm start` | Run the production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript, no emit |
| `npm run build:standalone` | Production build plus the standalone bundle |
| `npm run desktop` | Build, then run the desktop app from source |
| `npm run desktop:build` | Build the portable exe and create a Desktop shortcut |
| `npm run desktop:installer` | Build the Windows installer (Desktop + Start Menu shortcuts) |
| `npm run desktop:shortcut` | Point the Desktop shortcut at the newest local build |
| `npm run android:assets` | Generate the 1024px icon, splash and Android launcher assets |
| `npm run android:sync` | Regenerate assets and copy `mobile/www` into the Android project |
| `npm run android:keystore` | Create the release keystore + `android/keystore.properties` (gitignored) |
| `npm run android:build` | Build signed debug + release APKs into `release/` |
| `npm run android:open` | Open the Android project in Android Studio |

### Versioning

Releases use `Major.Minor.Sub.Year`, stored in `package.json` as `releaseVersion` (for example `000.001.000.2026`). The npm `version` field stays strict semver because npm and electron-builder require it; the packaging scripts inject `releaseVersion` into the artifact names:

```text
release/Vikon-Studio-000.001.000.2026-portable.exe
release/Vikon-Studio-000.001.000.2026-setup.exe
```

Bump `releaseVersion` for each release and build through `npm run desktop:build` / `npm run desktop:installer` — those scripts wrap electron-builder and pass `VIKON_VERSION` through. Running `electron-builder` directly requires that variable to be set.

## How it works

1. The composer POSTs to `/api/generations`.
2. The route validates the payload, then calls the active provider's create endpoint.
3. The returned generation is added to the screening room immediately and saved to the local index.
4. The client polls `/api/generations/:id` every 4 seconds until the state is `completed` or `failed`, then swaps in the video player.
5. History loads from `/api/generations` on mount. For Luma that is the local index; unfinished jobs are refreshed by id and stale video URLs are re-minted.

### API routes

| Route | Methods | Purpose |
| --- | --- | --- |
| `/api/config` | `GET` | Active provider and whether it is configured |
| `/api/generations` | `GET`, `POST` | List history, create a video |
| `/api/generations/[id]` | `GET`, `DELETE` | Poll or delete a generation |
| `/api/settings` | `GET`, `PUT`, `DELETE` | Read status, save settings, remove saved settings |
| `/api/settings/verify` | `POST` | Test candidate credentials before saving |
| `/api/remote` | `GET`, `PUT` | Mobile access status, toggle and port |
| `/api/media/[id]` | `GET` | Stream stored MP4s with HTTP Range support |

## Desktop app

The desktop build runs the Next.js standalone server in an Electron window, so the same UI works offline from the browser — only provider calls leave the machine.

```bash
npm run desktop            # try it from source
npm run desktop:build      # release\ + Desktop shortcut
npm run desktop:installer  # release\Vikon-Studio-<releaseVersion>-setup.exe
```

### Startup speed

- The **installer** is the fastest option: it installs once and launches directly, with no unpack step.
- `npm run desktop:build` points the Desktop shortcut at `release\win-unpacked\Vikon Studio.exe` when it exists, which also launches instantly.
- The **portable exe** self-extracts the whole app to `%TEMP%` on every launch, which is why it can take several seconds longer to boot.
- Electron shows a splash screen immediately while the local Next server starts, so the window appears right away instead of waiting on a blank frame.

Builds are unsigned, so Windows SmartScreen may ask for confirmation on first launch.

### Where settings live

| Priority | Source | Location |
| --- | --- | --- |
| 1 | Real environment variable or `.env.local` | `.env.local` beside the exe, or the process environment |
| 2 | Settings saved in the app | `%APPDATA%\Vikon Studio\config.json` |

Environment variables win, and when one is set the Settings dialog shows the value as environment-managed and refuses edits. Without an environment value, use **Settings** in the app header to paste, test, and save a key; it is stored locally and only sent to the provider from the server process.

When running `npm run dev`, saved settings fall back to `.vikon/config.json` inside the project (gitignored).

### Project layout

```
src/
  app/
    api/                 Route handlers (server-only provider calls)
    globals.css          Tailwind theme, grain, shimmer
    page.tsx             Server entry, passes provider status
  components/
    studio.tsx           State, polling, history, layout
    composer.tsx         Prompt and render options
    featured.tsx         Player, progress, failure/empty states
    generation-card.tsx  Gallery tile with hover preview
    settings-dialog.tsx  Provider tabs, credentials, test/save
    mobile-dialog.tsx    Mobile access: Tailscale/LAN addresses
    ui.tsx               Buttons, segmented controls, pills
    icons.tsx            Inline SVG icon set
  lib/
    luma.ts              Luma Agents client + error mapping
    history.ts           Local render index (provider-scoped)
    providers/
      index.ts           Registry, models, settings snapshot
      catalog.ts         Labels, capabilities, credential fields
      shared.ts          Normalization, HTTP, media, local history
      runway.ts google.ts kling.ts minimax.ts openai.ts
    remote.ts            Tailscale / LAN detection for the companion
    media.ts             Local MP4 store (Range-friendly)
    settings.ts          Config v2, per-provider keys, migration
    api.ts               Request validation + route error helper
    types.ts             Shared types and option lists
    format.ts            Status, progress and time helpers
worker/                  FastAPI + Diffusers reference worker
electron/                Desktop shell (server spawn, splash, window)
mobile/www/              Capacitor companion shell (connect + iframe)
android/                 Generated Capacitor Android project
```

## Mobile access and the Android companion

The desktop can expose the same studio to a phone on **Tailscale** (first choice) or your **LAN** (fallback). Generation and API keys stay on the PC — the phone is only a screen.

Open **Mobile** in the app header:

1. Turn on **Share this studio on the network**. The server switches from `127.0.0.1` to `0.0.0.0` on port **43110**, and the desktop window keeps using `127.0.0.1`.
2. Restart the app when prompted; Windows may ask to allow the port through the firewall.
3. Copy the **Tailscale name** (`…ts.net`), **Tailscale IP** (`100.x`), or a **LAN** address.

Environment overrides: `VIKON_REMOTE=1` (alias `VIKON_LAN=1`) enables remote access and `VIKON_PORT` changes the port; when set, the dialog shows the controls as locked.

### Building the APK

```bash
npm run android:build
```

This creates `android/vikon-release.keystore` + `android/keystore.properties` on first run (both gitignored — back them up), regenerates icons/splash, syncs the web shell, and writes:

```text
release/Vikon-Companion-000.001.000.2026-debug.apk
release/Vikon-Companion-000.001.000.2026-release.apk
```

Requirements: JDK 21 (`JAVA_HOME`) and the Android SDK with platform + build-tools matching `android/variables.gradle` (`ANDROID_HOME`). The build script auto-detects `F:\dev\jdk21` and `F:\dev\android-sdk` when those exist.

Install the APK with `adb install -r release\Vikon-Companion-…-debug.apk`, then enter one of the addresses from the Mobile dialog. The shell remembers the last address and enforces port 43110 when you omit one.

Tailscale on both devices is the stable choice because the address survives network changes; the LAN address only works while both devices share the same Wi-Fi.

## Notes and limits

- **Image to video** needs image URLs the provider can fetch; `localhost` files will not work because the provider downloads them.
- Ray 3.2 cannot combine **10-second** clips with start/end frames or looping.
- Render time varies with resolution and queue depth; the progress bar is an estimate, not a provider-reported number.
- Concurrency, credit and rate limits come from your plan with each provider. Errors are surfaced in the UI with hints.
- **OpenAI Sora** is kept for archival compatibility only — the Videos API was retired on Sep 24, 2026.
- **Google Veo 3.1 preview** was retired on Oct 22, 2026; that slot now uses Gemini Omni Flash.
- Remote access is plain HTTP. Use Tailscale (encrypted) or a trusted LAN; do not port-forward `0.0.0.0:43110` to the internet.
- `LUMA_API_BASE` can point the Luma adapter at a proxy, and the self-hosted slot accepts any worker URL; other hosted providers use their official endpoints.

## Troubleshooting

- **“Luma rejected the API key” / `invalid_api_key`** — the app uses the **Agents API**. Old Dream Machine keys (often starting with `user_`) do not work. Create a fresh key at [platform.lumalabs.ai](https://platform.lumalabs.ai); it starts with `luma-api-`. Paste it into **Settings** and use **Test** to confirm.
- **The desktop app takes several seconds to open** — the portable exe extracts the whole bundle to `%TEMP%` on every launch. Use the installer, or the Desktop shortcut created by `npm run desktop:build` (it targets the already-unpacked `release\win-unpacked` build).
- **A finished render shows a broken video** — remote output URLs expire. The app stores renders it can download locally and re-polls finished generations to mint fresh links.
- **The phone can't reach the desktop** — confirm the Mobile dialog says “Serving on port 43110”, allow the port in Windows Defender Firewall, and make sure the desktop app is open. Tailscale addresses only work while both devices are signed in to the same tailnet.
- **The APK installs but shows a blank page** — the address is probably wrong or the port is missing. Enter the full `http://…:43110` URL from the Mobile dialog and use **Test** on the desktop first.
- **Sora renders fail** — expected: the OpenAI Videos API was retired. Use another provider, or point the adapter at a compatible endpoint you control.

## Deploying

Set the environment variable for the provider you use (for example `LUMA_AGENTS_API_KEY` or `RUNWAY_API_KEY`) in your hosting provider and deploy. The page and config routes render per request, so configuration is read from the runtime environment.

Deploying to a host instead of the desktop build is also how you can expose the studio without the companion APK — the Android shell simply wraps whatever URL you give it.

Built with Next.js App Router, React 19, and Tailwind CSS v4.
