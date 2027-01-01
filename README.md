# Armonía OS

Armonía OS is an experimental, verb-driven mobile operating system interface built as a full-stack web application for **Build the future with the Gemini API (New Year Virtual Hackathon)**. Instead of presenting grids of isolated application icons or nested settings menus, Armonía OS organizes mobile computing around human intent, customizable verbs, stateful conversation memory, and invisible background service connectors.

Every AI capability in Armonía OS runs **100% on the Gemini API Free Tier** via the official `@google/genai` SDK (`^3.8.0`), with `GEMINI_API_KEY` protected strictly behind server-side Express routes.

## Core Design Principles

1. **Minimalist Idle Canvas**: The home screen displays only the current time, date, active background service notifications, and the single Armonía emblem trigger.
2. **Verb-Oriented Taxonomy**: Exploring intents reveals customizable verb categories (`Connect`, `Move`, `Do`, `Watch`, `Create`, `Learn`, and `Plan`) rather than application brands.
3. **Clean Tap-to-Listen Voice & Text Input with Tap-to-Correct**: Tapping the Armonía emblem launches a single, clean voice capture session (engineered to avoid background microphone polling and Bluetooth HFP/A2DP audio clicks). Live transcription streams on screen; tapping the live transcript pauses capture immediately and opens a borderless on-screen touch keyboard for instant editing.
4. **Prompt-Driven Ephemeral Settings**: Device controls have no permanent settings menu. Speaking or typing `"Volume to 50%"`, `"Brightness to 75%"`, or `"Background color to aurora"` applies the change immediately and floats a temporary control HUD that fades out after 3.5 seconds.
5. **Invisible Background Execution & Affinity Routing**: Connected services run silently in the background by default and surface only through compact notifications unless full-screen playback is inherent to the task (such as watching a film) or the user explicitly summons a surface (`"Show my ride"`, `"Show my map"`). Contact and provider affinities resolve routine choices automatically while cross-modal ambiguity presents concise options.

## 100% Free-Tier Google & Gemini API Architecture

All Gemini calls execute server-side in `server/geminiService.ts` using `@google/genai` (`^3.8.0`), exponential backoff with random jitter on HTTP `429`/`503`, and dedicated `v1` and `v1beta` clients:

- **Zero-Output-Token Pre-Router (`gemini-decision-2` via `v1beta` Decisions API)**: Every incoming command is first evaluated by `decisionsAi.decisions.create` in a single batched call (6-route classifier: `ephemeral_setting`, `foreground_summon`, `category_customization`, `maps_discovery`, `web_grounding`, `service_action` + `needs_helium` yes/no probability). High-confidence settings, foreground summons, and verb customizations resolve instantaneously without burning LLM generation tokens.
- **Stateful Intent Orchestration (`gemini-3.5-flash-lite` + `gemini-helium` via `v1` Interactions API)**: Structured JSON schema outputs with `store: true` and `previous_interaction_id` chaining allow natural multi-turn follow-ups (e.g., `"I want to go home"` followed by `"Actually make it a ride instead"`). `gemini-helium` runs with `thinking_level: "minimal"` for responsive turn latency.
- **Google Search Grounding (`{ type: "google_search" }`)**: Live web questions and current-event queries under `Learn` return grounded answers with clickable `url_citation` source cards.
- **Google Maps Grounding (`{ type: "google_maps" }`)**: Nearby place and venue discovery (e.g., `"Find coffee shops nearby"`) forwards optional geolocation coordinates, renders mandatory clickable Google Maps links and review snippets, and lets users open any venue directly on the embedded Google Maps surface.
- **URL Context & Public YouTube Analysis (`{ type: "url_context" }`)**: Pasting or speaking any public `https://` URL summarizes the live page with citations; public YouTube URLs additionally mount a privacy-enhanced `youtube-nocookie.com` video player alongside the summary.
- **Semantic Settings Search (`gemini-embedding-2` via `ai.models.embedContent`)**: The 29-setting Settings Catalog includes an explicit `"Smart Match"` button powered by `POST /api/os/semantic-search`, lazily caching catalog embeddings once per server boot and ranking controls by cosine similarity without firing on every keystroke.
- **Voice Transcription Fallback (`gemini-transcribe-1` via `v1beta` Interactions API)**: When browser Web Speech recognition is unavailable or blocked, the client captures audio via `MediaRecorder` and transcribes it server-side through `/api/os/transcribe`.
- **Expressive Brief Speech (`gemini-3.8-flash-lite-tts` via `v1beta` Interactions API)**: Spoken OS confirmations synthesize unary WAV audio (`audio/wav`) via `/api/os/tts` with `response_format: { type: "audio" }` and `speech_config`, falling back gracefully to browser SpeechSynthesis if audio playback is blocked.
- **Procedural Ambient Moods (Zero Paid Models)**: Canvas color and mood requests render rich dark CSS gradients natively on the Free Tier with zero paid image generation required.

## Technical Stack

- **Frontend**: React 19, TypeScript 5.7, Vite 6, Tailwind CSS 3, and Lucide Icons.
- **Backend Kernel**: Node.js 22 and Express 4 serving both the compiled Vite SPA and `/api/os/*` endpoints from a single container on port `8080`.
- **Google Maps Platform & Sandboxed Connectors**: Google Maps Platform Embed API (interactive **Place** and **Directions** modes) alongside trademark-safe sandboxed connectors (`RouteFlow Live`, `VeloRide`, `PulseChat`, `DirectSMS`, `CineStream`, `AuraVideo+`, and `FocusNotes Cloud`) pre-loaded with a demo profile and open-licensed Creative Commons cinema streams (`Big Buck Bunny` and `Sintel`, Blender Foundation CC-BY).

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
│   └── verify_live_deployment.mjs    # Automated 6-point live URL, key-scan & Gemini runtime verifier
├── shared/
│   └── types.ts                      # Shared OS state, connector, and Gemini JSON schema interfaces
├── server/
│   ├── index.ts                      # Express server, validated /api/os/* routes, and static SPA host
│   └── geminiService.ts              # Decision 2, stateful Interactions, Transcribe 1, and 3.8 TTS
└── src/
    ├── App.tsx                       # Minimalist clock shell, ephemeral HUDs, keyboard, and overlays
    ├── main.tsx                      # React root mount
    ├── index.css                     # Tailwind base and transition keyframes
    ├── data/
    │   └── defaultProfile.ts         # Demo persona, verb categories, affinities, and CC-BY catalog
    └── hooks/
        └── useVoiceEngine.ts         # Tap-to-listen Web Speech + MediaRecorder STT + Gemini TTS hook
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
   - `"Background color to aurora"` (free-tier ambient gradient canvas)
   - `"I want to go home"` -> follow up with `"Actually make it a ride instead"` (stateful `previous_interaction_id` chaining)
   - `"Show my ride"` (summons the background ride surface)
   - `"Tell my girlfriend I'm coming in 30 minutes"` (contact affinity -> background PulseChat dispatch)
   - `"I want to watch Blue Forest Tales"` (full-screen CC-BY cinema playback; tap to reveal controls)

## Cloud Deployment (Cloud Run & Firebase App Hosting — Port 8080)

- **Google Cloud Run**: Build and deploy using the included `Dockerfile` (listens on `0.0.0.0:${PORT:-8080}`). Configure `GEMINI_API_KEY` as a server environment variable or Secret Manager secret so no credentials ever reach client bundles.
- **Firebase App Hosting**: Link your GitHub repository to Firebase App Hosting. `apphosting.yaml` maps `GEMINI_API_KEY` from Cloud Secret Manager and scales to zero when idle.
- **Automated Live Verification**: After deploying, verify public access, zero exposed browser keys, Decision 2 routing, stateful Interactions chaining, and TTS synthesis:
  ```bash
  npm run verify:live -- https://your-deployed-url.run.app
  ```

## Disclosures and License

Built newly between December 31, 2026, and January 10, 2027, by Ernesto Pablo Lana Ulloa as original work for **Build the future with the Gemini API**.

**Disclosures**: Initialized with the `google-gemini/aistudio-repository-template` starter template in Google AI Studio Build Mode. Uses standard open-source packages (`react`, `react-dom`, `express`, `cors`, `dotenv`, `tailwindcss`, `lucide-react`, `vite`, `typescript`, `tsx`), the official `@google/genai` SDK, Google Maps Platform, privacy-enhanced YouTube embeds, and open-licensed Creative Commons CC-BY animated films from the Blender Foundation (`Big Buck Bunny` and `Sintel`). Released under the MIT License.
