# Armonía OS

**Live App:** [https://armonia-os.ai.studio/](https://armonia-os.ai.studio/) (use a mobile device for the best experience) 

**Demo Video:** [https://youtu.be/Ua7v2pC66jY](https://youtu.be/Ua7v2pC66jY)

Armonía OS is an experimental, verb-driven Progressive Web OS built as a full-stack application for **Build the future with the Gemini API (New Year Virtual Hackathon)**. Instead of presenting grids of isolated application icons or nested settings menus, Armonía OS organizes mobile and desktop computing around human intent, customizable verbs, stateful conversation memory, and invisible background service connectors.

Every AI capability in Armonía OS runs **100% on the Gemini API Free Tier** via the official `@google/genai` SDK (`^3.8.0`), with `GEMINI_API_KEY` protected strictly behind server-side Express routes and never bundled into browser assets.

## Comprehensive User Manual (PDF)

Read the full 15-page **[Armonía OS Comprehensive User Manual (PDF)](./docs/Armonia_OS_User_Manual.pdf)** for a complete operating guide covering quick-start gestures, PWA installation & Web Share Target, the 7 customizable verb categories, the full 30-setting catalog, adaptive WCAG 2.1 luminance theming, Python quantitative utilities, Live Visual Co-Pilot & Live Interpreter, Dual-Mode Workspace Fabric, asynchronous Cloud Kernel Daemons, the On-Device Privacy Shield, 8-model architecture diagrams, API endpoints, and troubleshooting.

## Core Design Principles

1. **Minimalist Borderless Canvas & Adaptive WCAG 2.1 Luminance Theming**: The idle home screen displays only the current time, date, an optional 1-line proactive situational whisper (when high confidence and not in Do Not Disturb), active background notifications, and the single Armonía emblem trigger—with zero borders, outlines, or card boxes anywhere in the OS. Dynamic canvas color changes automatically compute WCAG 2.1 relative luminance (`src/utils/themeLuminance.ts`) to switch typography, charts, and translucent surfaces between light and dark ink while keeping camera/video feeds dark-backed.
2. **Verb-Oriented Taxonomy**: Exploring intents reveals customizable verb categories (`Connect`, `Move`, `Do`, `Watch`, `Create`, `Learn`, and `Plan`) rather than application brands.
3. **Clean Tap-to-Listen Voice & Text Input with Tap-to-Correct**: Microphone hardware stays OFF on the idle home screen until tapped. Live transcription appears in full before action execution, and tapping the live transcript pauses capture and opens a borderless on-screen keyboard for instant correction.
4. **Prompt-Driven Ephemeral Settings, Quantitative Utilities & Compound Macros**: Single controls (`"Volume to 50%"`) apply immediately via ephemeral HUDs; compound phrases (`"Heading home: dim screen, Night Shift on, and text Sofia my ETA"`) execute sequentially in a `"Harmonize"` macro chain; and math/receipt questions run silently in a Python `code_execution` sandbox.
5. **Zero-Login Workspace Fabric, Live Visual Co-Pilot, Privacy Shield & Installable PWA**: Judges boot directly into an interactive Workspace Digital Twin (with opt-in client-side Google OAuth 2.0), stream 1-FPS camera or desktop screen + 16 kHz duplex voice via Live Visual Co-Pilot, tokenize sensitive PII locally via On-Device Privacy Shield, and install Armonía OS as a standalone PWA with Web Share Target support.

## 100% Free-Tier Google & Gemini API Architecture (8-Model Stack)

All 8 Gemini models execute strictly server-side (or via server-minted single-use ephemeral tokens) using `@google/genai` (`^3.8.0`), exponential backoff with jitter on HTTP `429`/`503`, and dedicated `v1` and `v1beta` clients—never importing `@google/genai` under `src/`:

- **Zero-Output-Token Pre-Router & Situational Routines (`gemini-decision-2` via `v1beta` Decisions API)**: Classifies commands across OS routes with zero output tokens (`decisions.create`) and evaluates whisper-quiet situational routines (`POST /api/os/proactive-routine`).
- **Stateful Intent Orchestration, Compound Macros, Workspace & Background Daemons (`gemini-3.5-flash-lite` + `gemini-helium` via Interactions API)**: Structured JSON schema outputs with `store: true` and `previous_interaction_id` chaining handle multi-turn follow-ups, `macro_execution` chains, multi-step Google Workspace orchestration (`POST /api/os/workspace`), and non-blocking asynchronous Cloud Kernel Daemons (`background: true` via `/api/os/daemon/*`).
- **Invisible OS Quantitative Utilities (`code_execution` + `google_search`)**: `POST /api/os/compute` runs server-side Python code execution on `gemini-helium` (with structured fallback) for exact bill splitting, receipt math from Camera captures, unit/currency conversions, and inline SVG charts.
- **See-and-Speak Live Visual Co-Pilot & Bilingual Interpreter (`gemini-live-1` + `gemini-live-duplex-1` via `v1beta` Ephemeral Tokens)**: `POST /api/os/live-copilot-token` and `POST /api/os/live-token` mint short-lived single-use `auth_tokens/` tokens via `authTokens.create(...)` for direct browser `BidiGenerateContentConstrained` WebSockets—streaming 1-FPS Camera Lens (`640x360`) or desktop Screen Co-Worker (`1280x720`) JPEG frames simultaneously with 16 kHz duplex PCM voice, 24 kHz barge-in audio playback, live rolling captions, automatic `"Snap & Coach Turn"` fallback, and 1-tap Memory Vault saving.
- **Zero-App Personal Memory Vault & Semantic Settings (`gemini-embedding-2` via `ai.models.embedContent`)**: Powers `"Smart Match"` across the 30-setting Settings Catalog (`POST /api/os/semantic-search`) and semantic recall in the Personal Memory Vault (`POST /api/os/memory/query`).
- **Google Search, Google Maps & URL Context Grounding**: Live web questions (`google_search`), nearby venue discovery (`google_maps` with clickable Maps cards), and webpage/public YouTube analysis (`url_context` + privacy-enhanced `youtube-nocookie.com` embeds).
- **Voice Transcription & Expressive Brief Speech (`gemini-transcribe-1` + `gemini-3.8-flash-lite-tts` via `v1beta` Interactions API)**: Server-side speech-to-text (`/api/os/transcribe`) and unary WAV confirmations (`/api/os/tts`), including Eyes-Free narration and fallback Co-Pilot turns.
- **On-Device Privacy Shield, Offline Kernel & Voice-Summoned Telemetry**: `src/utils/privacyShield.ts` deterministically tokenizes payment cards, IDs, IBANs, and secrets in-memory before prompts leave the browser and re-hydrates responses locally; `src/utils/offlineKernel.ts` handles offline settings/navigation/memory in `< 15 ms`; and `"Show kernel telemetry"` opens the live 8-model inspector.

## Technical Stack

- **Frontend**: React 19, TypeScript 5.7, Vite 6, Tailwind CSS 3, Lucide Icons, adaptive WCAG 2.1 luminance theming (`src/utils/themeLuminance.ts`), and PWA (`public/manifest.json` + `public/sw.js` with Web Share Target).
- **Backend Kernel**: Node.js 22 and Express 4 serving the compiled Vite SPA and `/api/os/*` endpoints (`/interpret`, `/transcribe`, `/tts`, `/vision`, `/semantic-search`, `/memory/query`, `/compute`, `/workspace`, `/daemon/start`, `/daemon/:id`, `/daemon/:id/cancel`, `/live-token`, `/live-copilot-token`, `/proactive-routine`) from a single container on port `8080`.
- **Google Maps Platform, Dual-Mode Workspace & Sandboxed Connectors**: Google Maps Platform Embed API (**Place** and **Directions** modes), Zero-Login Workspace Digital Twin + opt-in client-side Google Identity Services OAuth 2.0 (Calendar, Gmail, Tasks, Drive), trademark-safe sandboxed connectors, and Blender Foundation Creative Commons CC-BY cinema streams (`Big Buck Bunny` and `Sintel`).

## Project Structure

```text
armonia-os/
├── Dockerfile                          # Single-container production build (Cloud Run, port 8080)
├── apphosting.yaml                     # Firebase App Hosting runtime & secret configuration
├── cloudbuild.yaml                     # Cloud Build deployment pipeline
├── firebase.json                       # Firebase project binding
├── package.json                        # Client + server build, start, and verify:live scripts
├── .env.example                        # 8-model Free-Tier environment template
├── SUBMISSION.md                       # Competition submission copy, demo script, and checklist
├── docs/
│   ├── Armonia_OS_User_Manual.pdf      # Comprehensive 15-page User Manual & Operating Guide (PDF)
│   └── screenshots/                    # Live-captured UI & integration showcase screenshots (9 PNGs)
├── public/
│   ├── manifest.json                   # Installable PWA manifest + Web Share Target (/share-target)
│   └── sw.js                           # Offline shell cache & share-target handler
├── scripts/
│   ├── build_user_manual.mjs           # Automated publication-grade PDF manual generator
│   └── verify_live_deployment.mjs      # Automated 12-point live URL, key-scan & Gemini runtime verifier
├── shared/
│   ├── types.ts                        # Shared OS, compute, workspace, daemon & Co-Pilot types
│   ├── settingsCatalog.ts              # 30-setting semantic catalog including Eyes-Free Mode
│   └── workspaceSeed.ts                # Zero-login Judge Workspace Digital Twin seed
├── server/
│   ├── index.ts                        # Express server, validated /api/os/* routes, and static SPA host
│   ├── geminiService.ts                # All 8 Free-Tier Gemini models, code_execution, daemons & tokens
│   └── workspaceService.ts             # Dual-Mode Workspace orchestrator (Digital Twin + live Google APIs)
└── src/
    ├── App.tsx                         # Minimalist borderless shell, macros, daemons, whispers & overlays
    ├── components/
    │   ├── CameraOverlay.tsx           # Vision Q&A, Live Translate, Receipt & Math & Live Co-Pilot launch
    │   ├── LiveCoPilotOverlay.tsx      # 1-FPS Camera Lens & Screen Co-Worker + 16 kHz duplex voice
    │   ├── ComputeResultOverlay.tsx    # Borderless Python code_execution math & inline SVG charts
    │   ├── WorkspaceOverlay.tsx        # Zero-login Digital Twin + opt-in client-side Google OAuth 2.0
    │   ├── MemoryVaultOverlay.tsx      # Borderless semantic Personal Memory Vault
    │   ├── LiveInterpreterOverlay.tsx  # Ephemeral-token gemini-live-1 bilingual voice interpreter
    │   └── KernelTelemetryOverlay.tsx  # Voice-summoned 8-model & Privacy Shield telemetry inspector
    ├── data/defaultProfile.ts          # Demo persona, verb categories, pre-seeded memories & CC-BY catalog
    ├── hooks/
    │   ├── useOSSettings.ts            # Ephemeral settings & Eyes-Free Mode accessibility
    │   ├── usePWAInstall.ts            # Installable PWA prompt & standalone detection
    │   └── useVoiceEngine.ts           # Tap-to-listen Web Speech + MediaRecorder STT + Gemini TTS
    └── utils/
        ├── offlineKernel.ts            # <15ms deterministic offline fallback for settings, nav & memory
        ├── privacyShield.ts            # On-device reversible PII tokenization & local re-hydration
        └── themeLuminance.ts           # Adaptive WCAG 2.1 relative luminance light/dark canvas theming
```

## Local Quickstart

1. Install Node.js 22 or newer.
2. Copy `.env.example` to `.env` and add your server-side Google AI Studio `GEMINI_API_KEY`:
   ```bash
   cp .env.example .env
   ```
3. Install dependencies and start the server (`npm run dev`):
   ```bash
   npm install
   npm run dev
   ```
4. Try flagship commands:
   - `"Volume to 50%"` (zero-token `gemini-decision-2` -> instant ephemeral HUD)
   - `"Heading home: dim screen, Night Shift on, and text Sofia my ETA"` (compound `macro_execution` chain)
   - `"Split a $148.60 dinner with 15% tip 4 ways"` (Python `code_execution` invisible quantitative utility)
   - `"Open workspace"` or `"Move my 3pm review to tomorrow at 4pm and add prepare deck to my tasks"` (Dual-Mode Workspace Digital Twin)
   - `"Run a background research daemon on solid-state EV batteries vs LFP in 2027"` (asynchronous `background: true` Cloud Daemon)
   - `"Start visual co-pilot"` or `"Share my screen with Armonía"` (1-FPS Camera Lens / Screen Co-Worker + 16 kHz duplex voice)
   - `"What gate is my flight?"` (semantic recall via `gemini-embedding-2`)
   - `"Show kernel telemetry"` (live 8-model Free-Tier & Privacy Shield inspector)

## Cloud Deployment & 12-Point Live Verification

- **Google Cloud Run / Firebase App Hosting**: Deploy using `Dockerfile` or `apphosting.yaml` (port `8080`) with `GEMINI_API_KEY` stored only in server secrets.
- **Automated 12-Point Verification**:
  ```bash
  npm run verify:live -- https://your-deployed-url.run.app
  ```

## Disclosures and License

Built newly between December 31, 2026, and January 10, 2027, by Ernesto Pablo Lana Ulloa as original work for **Build the future with the Gemini API**.

**Disclosures**: Initialized with the `google-gemini/aistudio-repository-template` starter template in Google AI Studio Build Mode. Uses standard open-source packages (`react`, `react-dom`, `express`, `cors`, `dotenv`, `tailwindcss`, `lucide-react`, `vite`, `typescript`, `tsx`), the official `@google/genai` SDK, Google Maps Platform, optional Google Identity Services OAuth 2.0, privacy-enhanced YouTube embeds, and open-licensed Creative Commons CC-BY animated films from the Blender Foundation (`Big Buck Bunny` and `Sintel`). Released under the MIT License.

## Limitations and Future Work

### Current Limitations

- **Web & PWA Sandbox Boundaries**: Because Armonía OS currently runs as an installable Progressive Web App inside the browser sandbox, hardware-level controls (such as Wi-Fi, Bluetooth, Airplane Mode, cellular radios, and native display backlight) operate as reactive Web OS state and visual canvas filters rather than low-level kernel hardware drivers.
- **Sandboxed Third-Party Connectors**: While Google Maps Platform (live Place & Directions embeds) and opt-in Google Workspace OAuth 2.0 (Calendar, Gmail, Tasks, Drive) connect to live Google services, third-party consumer actions such as ride-hailing, private messaging, and cinema playback currently run through trademark-safe sandboxed connectors.
- **Browser Media & Platform Constraints**: Desktop screen sharing (`getDisplayMedia`) for the Live Visual Co-Pilot is supported only on desktop browsers; mobile browsers automatically use the 1-FPS Camera Lens stream. On-device Web Speech recognition availability also varies by browser engine, falling back seamlessly to server-side `gemini-transcribe-1` audio capture.
- **Free-Tier Quotas & Ephemeral Server State**: Running 100% on the Gemini API Free Tier entails daily rate limits on real-time Live WebSocket sessions (mitigated automatically by turn-by-turn fallback modes and zero-token `gemini-decision-2` routing). In addition, background daemon jobs and server response caches are currently held in server memory and reset on container restart.

### Future Work

The long-term vision is to evolve **Armonía into a true operating system** with native system-level capabilities and **deep, seamless integrations with common and mainstream apps**—spanning messaging, navigation, ride-hailing, productivity suites, media streaming, personal finance, and smart-home ecosystems—while **strictly maintaining Armonía's simple, calm, borderless, and intuitive intent-first interface**.

Key planned milestones toward that goal include:

- **Native OS Kernel & Hardware Layer**: Packaging Armonía beyond the browser sandbox (via native mobile/desktop runtimes or a dedicated Linux/Android-based shell) to provide real system control over radios, notifications, audio routing, power management, and inter-process multitasking.
- **Mainstream App Integration Fabric**: Building a standardized, user-consented connector and OAuth/MCP bridge so everyday mainstream apps (WhatsApp, Spotify, Uber, Slack, Notion, Apple/Google ecosystems, and banking/calendar tools) execute invisibly behind Armonía's customizable verb taxonomy without reintroducing cluttered home-screen icon grids.
- **Persistent Encrypted Memory & Sync**: Adding opt-in end-to-end encrypted persistence for the Personal Memory Vault, custom verb profiles, and long-running Cloud Kernel Daemons across devices.
- **Hybrid On-Device Intelligence**: Pairing Gemini cloud reasoning with local on-device models for instant offline voice transcription, private local vision analysis, and sub-second intent routing even without network connectivity.

## Feature Showcase

The screenshots below were captured directly from the live running Armonía OS interface, highlighting its borderless design, Google Maps integration, Python quantitative engine, Dual-Mode Workspace Fabric, semantic Memory Vault, adaptive WCAG 2.1 theming, and 8-model Free-Tier Kernel Telemetry.

<table align="center">
  <tr>
    <td align="center" valign="top" width="33%">
      <img src="./docs/screenshots/01-home-canvas.png" alt="Armonía OS Minimalist Home Canvas" width="240" /><br />
      <strong>Calm Home Canvas</strong><br />
      <sub>Borderless obsidian idle screen with time, date, and the single translucent Armonía orbital trigger.</sub>
    </td>
    <td align="center" valign="top" width="33%">
      <img src="./docs/screenshots/02-listening-intents.png" alt="Tap-to-Listen and Edit Intent View" width="240" /><br />
      <strong>Intent Input &amp; Quick Prompts</strong><br />
      <sub>Tap-to-edit intent view with flagship 1-tap commands, borderless keyboard, and direct access to Verbs.</sub>
    </td>
    <td align="center" valign="top" width="33%">
      <img src="./docs/screenshots/03-google-maps.png" alt="Live Google Maps Platform Integration" width="240" /><br />
      <strong>Google Maps Integration</strong><br />
      <sub>Live interactive Google Maps Platform Place &amp; Directions view with background multitasking and route handoff.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" valign="top" width="33%">
      <img src="./docs/screenshots/04-python-compute.png" alt="Python Code Execution Quantitative Utility" width="240" /><br />
      <strong>Python Quantitative Utility</strong><br />
      <sub>Verified <code>code_execution</code> dinner bill split with itemized breakdown, memory save, and 1-tap messaging handoff.</sub>
    </td>
    <td align="center" valign="top" width="33%">
      <img src="./docs/screenshots/05-workspace-fabric.png" alt="Dual-Mode Google Workspace Fabric" width="240" /><br />
      <strong>Dual-Mode Workspace Fabric</strong><br />
      <sub>Zero-login Digital Twin (Agenda, Mail, Tasks, Briefs) with opt-in live Google Account OAuth 2.0 sync.</sub>
    </td>
    <td align="center" valign="top" width="33%">
      <img src="./docs/screenshots/07-memory-vault.png" alt="Semantic Personal Memory Vault" width="240" /><br />
      <strong>Personal Memory Vault</strong><br />
      <sub>Grounded semantic recall powered by <code>gemini-embedding-2</code> answering flight gate and credential queries instantly.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" valign="top" width="33%">
      <img src="./docs/screenshots/08-verb-categories.png" alt="Customizable Verb Taxonomy" width="240" /><br />
      <strong>Verb-Oriented Taxonomy</strong><br />
      <sub>Intent exploration organized by human verbs (Connect, Move, Do, Watch, Create, Learn, Plan) instead of app icons.</sub>
    </td>
    <td align="center" valign="top" width="33%">
      <img src="./docs/screenshots/09-adaptive-light-theme.png" alt="Adaptive WCAG 2.1 Light Theme" width="240" /><br />
      <strong>Adaptive Light Theme</strong><br />
      <sub>Automatic WCAG 2.1 relative luminance contrast switching with ephemeral canvas color swatches.</sub>
    </td>
    <td align="center" valign="top" width="33%">
      <img src="./docs/screenshots/06-kernel-telemetry.png" alt="8-Model Free-Tier Kernel Telemetry" width="240" /><br />
      <strong>8-Model Kernel Telemetry</strong><br />
      <sub>Voice-summoned inspector showing live latencies, zero-token Decision 2 savings, and Privacy Shield redactions.</sub>
    </td>
  </tr>
</table>
