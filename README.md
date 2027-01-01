# Armonía OS

Armonía OS is an experimental, verb-driven mobile operating system interface built as a full-stack web application for **Build the future with the Gemini API (New Year Virtual Hackathon)**. Instead of presenting grids of isolated application icons or nested settings menus, Armonía OS organizes mobile computing around human intent, customizable verbs, stateful conversation memory, and invisible background service connectors.

Every AI capability in Armonía OS runs **100% on the Gemini API Free Tier** via the official `@google/genai` SDK (`^3.8.0`), with `GEMINI_API_KEY` protected strictly behind server-side Express routes.

## Core Design Principles

1. **Minimalist Borderless Canvas**: The idle home screen displays only the current time, date, an optional 1-line proactive situational whisper (only when high confidence and not in Do Not Disturb), active background service notifications, and the single Armonía emblem trigger—with zero borders, outlines, or card boxes across the OS.
2. **Verb-Oriented Taxonomy**: Exploring intents reveals customizable verb categories (`Connect`, `Move`, `Do`, `Watch`, `Create`, `Learn`, and `Plan`) rather than application brands.
3. **Clean Tap-to-Listen Voice & Text Input with Tap-to-Correct**: Tapping the Armonía emblem or interacting with the screen launches clean voice capture. Live transcription streams on screen; tapping the live transcript pauses capture immediately and opens a borderless on-screen touch keyboard for instant editing.
4. **Prompt-Driven Ephemeral Settings & Compound Macro Chains**: Device controls have no permanent settings menu. Single commands (`"Volume to 50%"`, `"Background color to aurora"`) apply immediately via ephemeral HUDs, while compound multi-action phrases (`"Heading home: dim screen, Night Shift on, and text Sofia my ETA"`) execute sequentially in a single `"Harmonize"` macro chain.
5. **Invisible Background Execution, Zero-App Memory Vault & Eyes-Free Mode**: Connected services run silently in the background by default; the Personal Memory Vault replaces separate Notes, Files, and Scanner apps; and Eyes-Free accessibility mode enables large high-contrast typography, distinct haptic cues, spoken confirmations, and 1-tap scene narration.

## 100% Free-Tier Google & Gemini API Architecture

All 7 Gemini models execute strictly server-side (or via server-minted ephemeral tokens) using `@google/genai` (`^3.8.0`), exponential backoff with random jitter on HTTP `429`/`503`, and dedicated `v1` and `v1beta` clients—never importing `@google/genai` into client bundles:

- **Zero-Output-Token Pre-Router & Situational Routines (`gemini-decision-2` via `v1beta` Decisions API)**: Every incoming command is first evaluated by `decisionsAi.decisions.create` across 7 routes (`ephemeral_setting`, `foreground_summon`, `category_customization`, `maps_discovery`, `web_grounding`, `memory_vault`, `service_action` + `needs_helium`). The same Decisions API powers whisper-quiet situational routine suggestions via `POST /api/os/proactive-routine`.
- **Stateful Intent Orchestration & Compound Macros (`gemini-3.5-flash-lite` + `gemini-helium` via `v1` Interactions API)**: Structured JSON schema outputs with `store: true` and `previous_interaction_id` chaining handle multi-turn follow-ups and 2–5 step `macro_execution` chains (`thinking_level: "minimal"` on `gemini-helium`).
- **Real-Time Live Voice & Bilingual Interpreter (`gemini-live-1` via `v1beta` Ephemeral Token)**: `POST /api/os/live-token` mints a short-lived server-side token via `authTokens.create(...)`, allowing the browser to stream 16 kHz PCM audio and play 24 kHz PCM responses over a direct `BidiGenerateContentConstrained` WebSocket with zero exposed `GEMINI_API_KEY`—automatically falling back to a Turn-by-Turn Free-Tier Interpreter (`gemini-transcribe-1` -> `gemini-3.5-flash-lite` -> `gemini-3.8-flash-lite-tts`) if live quota is exhausted.
- **Zero-App Personal Memory Vault & Semantic Settings (`gemini-embedding-2` via `ai.models.embedContent`)**: Powers both `"Smart Match"` across the 30-setting Settings Catalog (`POST /api/os/semantic-search`) and semantic recall in the Personal Memory Vault (`POST /api/os/memory/query`), where `gemini-3.5-flash-lite` synthesizes concise grounded answers and optional messaging actions from saved voice notes and camera captures.
- **Google Search, Google Maps & URL Context Grounding**: Live web questions (`google_search`), nearby venue discovery (`google_maps` with geolocation and clickable Maps venue cards), and webpage/public YouTube summaries (`url_context` + privacy-enhanced `youtube-nocookie.com` embeds).
- **Voice Transcription & Expressive Brief Speech (`gemini-transcribe-1` + `gemini-3.8-flash-lite-tts` via `v1beta` Interactions API)**: Server-side speech-to-text (`/api/os/transcribe`) and unary WAV confirmations (`/api/os/tts`), including Eyes-Free spoken confirmations and camera scene narration.
- **Hybrid Offline Kernel & Voice-Summoned Telemetry**: A deterministic client-side offline kernel (`src/utils/offlineKernel.ts`) handles device settings, OS navigation, and local Memory Vault lookup in `< 15 ms` when offline, while saying `"Show kernel telemetry"` opens a borderless live inspector showing model routing, zero-token savings, latency, and active `previous_interaction_id`.

## Technical Stack

- **Frontend**: React 19, TypeScript 5.7, Vite 6, Tailwind CSS 3, and Lucide Icons.
- **Backend Kernel**: Node.js 22 and Express 4 serving both the compiled Vite SPA and `/api/os/*` endpoints (`/interpret`, `/transcribe`, `/tts`, `/vision`, `/semantic-search`, `/memory/query`, `/live-token`, `/proactive-routine`) from a single container on port `8080`.
- **Google Maps Platform & Sandboxed Connectors**: Google Maps Platform Embed API (interactive **Place** and **Directions** modes) alongside trademark-safe sandboxed connectors (`RouteFlow Live`, `VeloRide`, `PulseChat`, `DirectSMS`, `CineStream`, `AuraVideo+`, and `FocusNotes Cloud`) pre-loaded with a demo profile, pre-seeded Memory Vault entries, and open-licensed Creative Commons cinema streams (`Big Buck Bunny` and `Sintel`, Blender Foundation CC-BY).

## Project Structure

```text
armonia-os/
├── Dockerfile                        # Single-container production build (Cloud Run, port 8080)
├── apphosting.yaml                   # Firebase App Hosting runtime & secret configuration
├── cloudbuild.yaml                   # Cloud Build deployment pipeline
├── firebase.json                     # Firebase project binding
├── package.json                      # Client + server build, start, and verify:live scripts
├── .env.example                      # Free-Tier environment template (GEMINI_API_KEY + model defaults)
├── SUBMISSION.md                     # Competition submission copy, demo script, and checklist
├── scripts/
│   └── verify_live_deployment.mjs    # Automated 9-point live URL, key-scan & Gemini runtime verifier
├── shared/
│   ├── types.ts                      # Shared OS state, macros, memory vault, live & telemetry types
│   └── settingsCatalog.ts            # 30-setting semantic catalog including Eyes-Free Mode
├── server/
│   ├── index.ts                      # Express server, validated /api/os/* routes, and static SPA host
│   └── geminiService.ts              # All 7 Free-Tier Gemini models, grounding, memory & ephemeral tokens
└── src/
    ├── App.tsx                       # Minimalist borderless shell, macros, whispers, and overlays
    ├── components/
    │   ├── CameraOverlay.tsx         # Vision Q&A, Live Translate, Save to Memory & Narrate Aloud
    │   ├── MemoryVaultOverlay.tsx    # Borderless semantic Personal Memory Vault
    │   ├── LiveInterpreterOverlay.tsx# Ephemeral-token gemini-live-1 WebSocket + turn-by-turn fallback
    │   └── KernelTelemetryOverlay.tsx# Voice-summoned judge telemetry inspector
    ├── data/
    │   └── defaultProfile.ts         # Demo persona, verb categories, pre-seeded memories & CC-BY catalog
    ├── hooks/
    │   ├── useOSSettings.ts          # Ephemeral settings & Eyes-Free Mode haptics/accessibility
    │   └── useVoiceEngine.ts         # Tap-to-listen Web Speech + MediaRecorder STT + Gemini TTS hook
    └── utils/
        └── offlineKernel.ts          # <15ms deterministic offline fallback for settings, nav & memory
```

## Local Quickstart

1. Install Node.js 22 or newer.
2. Copy `.env.example` to `.env` and add your server-side Google AI Studio `GEMINI_API_KEY`:
   ```bash
   cp .env.example .env
   ```
3. Install dependencies and start both the Express kernel (port `8080`) and Vite client (port `5173` proxying `/api` to `8080`):
   ```bash
   npm install
   npm run dev
   ```
4. Open `http://localhost:5173` and try:
   - `"Volume to 50%"` (routed by `gemini-decision-2` -> instant ephemeral HUD)
   - `"Heading home: dim screen, Night Shift on, and text Sofia my ETA"` (compound `macro_execution` chain)
   - `"What gate is my flight?"` or `"Show my memory vault"` (semantic recall via `gemini-embedding-2`)
   - `"Start live interpreter"` (server-minted `v1beta` ephemeral token -> `gemini-live-1` live speech)
   - `"Turn on Eyes-Free mode"` (large high-contrast text, spoken confirmations, haptics, and 1-tap scene narration)
   - `"Show kernel telemetry"` (live 7-model Free-Tier architecture & latency inspector)

## Cloud Deployment (Cloud Run & Firebase App Hosting — Port 8080)

- **Google Cloud Run**: Build and deploy using the included `Dockerfile` (listens on `0.0.0.0:${PORT:-8080}`). Configure `GEMINI_API_KEY` as a server environment variable or Secret Manager secret so no credentials ever reach client bundles.
- **Firebase App Hosting**: Link your GitHub repository to Firebase App Hosting. `apphosting.yaml` maps `GEMINI_API_KEY` from Cloud Secret Manager and scales to zero when idle.
- **Automated Live Verification**: After deploying, verify public access, zero exposed browser keys, Decision 2 routing, stateful Interactions chaining, TTS synthesis, Embedding 2 search, Memory Vault query, and Live API ephemeral token minting:
  ```bash
  npm run verify:live -- https://your-deployed-url.run.app
  ```

## Disclosures and License

Built newly between December 31, 2026, and January 10, 2027, by Ernesto Pablo Lana Ulloa as original work for **Build the future with the Gemini API**.

**Disclosures**: Initialized with the `google-gemini/aistudio-repository-template` starter template in Google AI Studio Build Mode. Uses standard open-source packages (`react`, `react-dom`, `express`, `cors`, `dotenv`, `tailwindcss`, `lucide-react`, `vite`, `typescript`, `tsx`), the official `@google/genai` SDK, Google Maps Platform, privacy-enhanced YouTube embeds, and open-licensed Creative Commons CC-BY animated films from the Blender Foundation (`Big Buck Bunny` and `Sintel`). Released under the MIT License.
