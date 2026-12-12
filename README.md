# Vikon Studio

An AI video creation studio built with **Next.js**, **TypeScript**, **Tailwind CSS**, and a provider layer for **Luma Ray 3.2** (Agents API) or a **self-hosted GPU worker**.

Describe a shot, pick a frame shape and camera move, and Vikon turns it into a 5- or 10-second cinematic clip. Renders are tracked live in a screening room and kept in a local render index.

## Features

- **Text to video** and **image to video** (start frame, end frame, or both)
- **Luma Ray 3.2** via the Luma Agents API
- **Self-hosted provider** for your own worker (Wan / LTX + Diffusers)
- 6 aspect ratios, 4 resolutions (360p → 1080p), 5s / 10s durations, loop
- Camera-move presets appended to the prompt
- Prompt idea chips and ⌘/Ctrl + Enter to render
- Live status polling with an estimated progress bar and elapsed timer
- Screening room with in-page playback, download, open, copy prompt
- Gallery of recent renders with hover previews and one-click reuse
- Studio-grade dark UI with responsive layout
- **In-app Settings**: choose a provider, save/test/remove keys without editing files
- Clear setup state when nothing is configured, plus provider error mapping
- **Windows desktop app** (Electron) with a Desktop shortcut or installer

## Getting started

```bash
npm install
cp .env.example .env.local
```

Add your key to `.env.local`:

```env
LUMA_AGENTS_API_KEY=luma-api-your-key-here
```

Create an **Agents API** key at [platform.lumalabs.ai](https://platform.lumalabs.ai), then start the app:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

> The key is only read on the server. It is never sent to the browser.

## Providers

Vikon talks to Luma through a small `VideoProvider` interface, so the studio UI is identical for both backends.

### Luma (default)

- Base URL: `https://agents.lumalabs.ai/v1`
- Create: `POST /generations` with `{ model: "ray-3.2", type: "video", prompt, aspect_ratio, video: { resolution, duration, loop, start_frame, end_frame } }`
- Poll: `GET /generations/{id}` — states are `queued`, `processing`, `completed`, `failed`
- Output MP4s are presigned URLs that expire after about an hour; the app re-polls finished renders to mint fresh links
- The Agents API has **no list endpoint**, so Vikon keeps its own index at `<config dir>/history.json`

`LUMA_API_KEY` is still accepted as a legacy alias for `LUMA_AGENTS_API_KEY`.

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
| `/api/settings/verify` | `POST` | Test a candidate key or worker before saving |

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
    settings-dialog.tsx  Provider, key and worker settings
    ui.tsx               Buttons, segmented controls, pills
    icons.tsx            Inline SVG icon set
  lib/
    luma.ts              Luma Agents client + error mapping
    history.ts           Local render index for the Agents API
    providers/           Provider registry, custom worker client
    api.ts               Request validation + route error helper
    types.ts             Shared types and option lists
    format.ts            Status, progress and time helpers
worker/                  FastAPI + Diffusers reference worker
electron/                Desktop shell (server spawn, splash, window)
```

## Notes and limits

- **Image to video** needs publicly reachable image URLs — Luma fetches them, so `localhost` files will not work.
- Ray 3.2 cannot combine **10-second** clips with start/end frames or looping.
- Render time varies with resolution and queue depth; the progress bar is an estimate, not a provider-reported number.
- Concurrency, credit and rate limits come from your Luma plan. Provider errors are surfaced in the UI with hints.
- `LUMA_API_BASE` can point at a proxy or the legacy API if needed.

## Troubleshooting

- **“Luma rejected the API key” / `invalid_api_key`** — the app now uses the **Agents API**. Old Dream Machine keys (often starting with `user_`) do not work. Create a fresh key at [platform.lumalabs.ai](https://platform.lumalabs.ai); it starts with `luma-api-`. Paste it into **Settings** and use **Test** to confirm.
- **The desktop app takes several seconds to open** — the portable exe extracts the whole bundle to `%TEMP%` on every launch. Use the installer, or the Desktop shortcut created by `npm run desktop:build` (it targets the already-unpacked `release\win-unpacked` build).
- **A finished render shows a broken video** — Luma’s output URLs expire after about an hour. Reload the gallery; the app re-polls finished generations to mint fresh links.

## Deploying

Set `LUMA_AGENTS_API_KEY` in your hosting provider's environment variables and deploy. The page and config routes render per request, so configuration is read from the runtime environment.

Built with Next.js App Router, React 19, and Tailwind CSS v4.
