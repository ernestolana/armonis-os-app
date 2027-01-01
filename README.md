# Armonía OS

Armonía OS is an experimental, verb-driven mobile operating system interface built as a progressive web application for the Build the future with the Gemini API (New Year Virtual Hackathon). Instead of presenting grids of isolated application icons or nested settings menus, Armonía OS organizes mobile computing around human intent, customizable verbs, and background service connectors.

## Core Design Principles

1. **Minimalist Idle Canvas**: The home screen displays only the current time, the date, active background service notifications, and a single Action Button.
2. **Verb-Oriented Taxonomy**: Pressing the Action Button reveals customizable verb categories (`Connect`, `Move`, `Do`, `Watch`, `Create`, `Learn`, and `Plan`) rather than application brands.
3. **Dual Voice and Text Input with Tap-to-Correct**: Users activate the interface by speaking the wake word `"Armonía"` or pressing the voice trigger. Live transcription streams directly on screen. Tapping the live transcript signals a recognition error, pauses automatic submission, and opens an on-screen touch keyboard for immediate editing.
4. **Prompt-Driven Ephemeral Settings**: Device controls have no dedicated settings screen. Speaking or typing `"volume to 50%"` or `"background color to deep ocean blue"` applies the change immediately and displays a floating adjustment control that fades out after a few seconds.
5. **Invisible Background Execution and Affinity Routing**: Connected services run in the background by default and surface only through compact notifications unless full-screen playback is inherent to the task (such as watching a film) or the user explicitly asks to bring a service forward (such as `"show my ride"`). Historical contact and provider preferences resolve routine choices automatically while true cross-modal ambiguity presents concise options.

## Technical Stack

- **Frontend**: React 19, TypeScript 5.7, Vite 6, Tailwind CSS, and Lucide Icons.
- **Voice and Audio Pipeline**: Browser Web Speech API for zero-quota continuous `"Armonía"` wake-word detection and live interim transcription, paired with server-side `gemini-transcribe-1` fallback and `gemini-3.8-flash-tts` brief voice responses.
- **Backend Kernel**: Node.js 22 and Express serving both the compiled single-page application and `/api/os/*` endpoints from a single container so `GEMINI_API_KEY` remains strictly server-side.
- **Runtime Gemini Integration (`@google/genai` >= 3.8.0)**:
  - **Interactions API (`ai.interactions.create`)**: Manages stateful multi-turn OS context using `previous_interaction_id` and structured JSON schema outputs.
  - **`gemini-decision-2`**: Ultra-low-latency pre-router classifying incoming commands across setting mutations, background service dispatches, foreground summons, and verb customizations.
  - **`gemini-helium` and `gemini-3.5-flash-lite`**: Primary free-tier structured intent resolvers (configured with `thinking_level: "minimal"` on Helium for responsive turn latency).
  - **`gemini-nano-banana-3` (Optional Paid Tier)**: Generates custom atmospheric wallpapers when `ENABLE_PAID_WALLPAPER_GEN=true` is enabled on a billed project.
- **Maps and Sandboxed Connectors**: Google Maps Platform embed integration alongside trademark-safe sandboxed connectors (`RouteFlow Live`, `VeloRide`, `PulseChat`, `DirectSMS`, `CineStream`, `AuraVideo+`, and `FocusNotes Cloud`) pre-loaded with a judge profile and open-licensed Creative Commons cinema streams (Blender Foundation CC-BY).

## Project Structure

```text
armonia-os/
├── Dockerfile                  # Single-container build for Cloud Run / AI Studio Starter Tier
├── apphosting.yaml             # Firebase App Hosting runtime configuration
├── firebase.json               # Firebase project binding
├── package.json                # Unified client and server scripts and dependencies
├── tsconfig.json               # Client TypeScript configuration
├── tsconfig.server.json        # Server TypeScript build configuration
├── vite.config.ts              # Vite bundler and local /api proxy setup
├── .env.example                # Environment variable template (Free Tier default + Paid flags)
├── shared/
│   └── types.ts                # Shared OS state, connector, and Gemini JSON schema interfaces
├── server/
│   ├── index.ts                # Express server, API routes, and static SPA host
│   └── geminiService.ts        # Gemini Interactions API routing, backoff, STT, TTS, and wallpaper gen
└── src/
    ├── App.tsx                 # Minimalist clock shell, ephemeral HUDs, keyboard, and service overlays
    ├── main.tsx                # React root mount
    ├── index.css               # Tailwind base and subtle transition keyframes
    ├── data/
    │   └── defaultProfile.ts   # Judge demo persona, verb categories, affinities, and CC-BY media catalog
    └── hooks/
        └── useVoiceEngine.ts   # Continuous "Armonía" wake-word listener and TTS playback controller
```

## Local Quickstart

1. Install Node.js 22 or newer.
2. Copy `.env.example` to `.env` and add your Google AI Studio API key:
   ```bash
   cp .env.example .env
   ```
3. Install dependencies and start both the Express server and Vite client:
   ```bash
   npm install
   npm run dev
   ```
4. Open `http://localhost:5173` in Chrome or Edge (for native Web Speech wake-word support) and try:
   - `"Volume to 50%"`
   - `"Background color to midnight emerald"`
   - `"Armonía, I want to go home"`
   - `"Show my ride"`
   - `"Tell my girlfriend I'm coming in 30 minutes"`
   - `"Armonía, I want to watch The Smurfs movie"` (plays an open-licensed CC-BY animated feature stream full-screen, revealing controls on tap)

## Cloud Deployment (Google AI Studio Starter Tier, Cloud Run, or Firebase)

- **Google Cloud Run / AI Studio Starter Tier**: Build and deploy using the included `Dockerfile`. Configure `GEMINI_API_KEY` as a server environment variable or secret so no credentials appear in client code.
- **Firebase App Hosting**: Link your GitHub repository to Firebase App Hosting. `apphosting.yaml` maps `GEMINI_API_KEY` from Cloud Secret Manager and scales cleanly to zero when idle.

## Disclosures and License

Built newly between December 31, 2026, and January 10, 2027, by Ernesto Pablo Lana Ulloa as original work for Build the future with the Gemini API. Uses open-source packages (`react`, `express`, `tailwindcss`, `lucide-react`), the official `@google/genai` SDK, Google Maps Platform, Web Speech API, and Creative Commons CC-BY animated sample streams from the Blender Foundation (`Big Buck Bunny` and `Sintel`). Released under the MIT License.
