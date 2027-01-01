# Armonía OS — Competition Submission Package

Ready-to-paste submission fields, demo script, and compliance checklist for **Build the future with the Gemini API (New Year Virtual Hackathon)** on Cerebral Valley (Dec 31, 2026 – Jan 10, 2027, 11:59pm PT).

---

## 1. Project Title & One-Line Pitch

- **Project Title**: `Armonía OS`
- **One-Line Pitch** *(133 characters — limit is 160)*:
  > A minimalist, verb-driven voice and text OS that replaces app grids and settings menus with invisible, intent-first Gemini execution.
- **Suggested Optional Focus Area**: `Communities and daily life`

---

## 2. Project Description

Modern mobile operating systems force users to act as manual routers—hunting through dozens of app icons, remembering which contact uses which messenger, and navigating nested settings menus just to accomplish everyday goals.

**Armonía OS** reimagines mobile computing around human intent instead of isolated apps. The home screen is a calm, borderless canvas showing only the time, date, active background service notifications, and a single harmonic emblem. Tapping the emblem opens a clean voice-and-text intent surface (with tap-to-correct on-screen keyboard editing) and customizable verb categories (`Connect`, `Move`, `Do`, `Watch`, `Create`, `Learn`, `Plan`).

- **Zero Settings Menus & Compound Macro Chains**: Saying `"Volume to 50%"` applies immediately via an ephemeral HUD, while compound commands like `"Heading home: dim screen, Night Shift on, and text Sofia my ETA"` execute sequentially in one Harmonize macro chain.
- **Zero-App Personal Memory Vault & Live Bilingual Interpreter**: Replace separate Notes, Files, Scanner, and Translator apps by saving camera captures or spoken facts to a semantic Memory Vault (`"What gate is my flight?"`), or launching real-time bilingual voice interpretation powered by server-minted ephemeral tokens.
- **Eyes-Free Accessibility & Whisper-Quiet Routines**: Eyes-Free mode auto-enables large high-contrast typography, spoken confirmations, distinct haptic feedback, and 1-tap camera scene narration, while high-confidence situational whispers surface quietly only when genuinely helpful.
- **Who It Helps**: Everyday smartphone users overwhelmed by app clutter, blind, low-vision, and older accessibility-first users who prefer eyes-free voice interaction, and developers exploring intent-first OS design.

---

## 3. Gemini API Write-Up *(strictly within 150–300 word requirement)*

Armonía OS runs entirely on the Gemini API Free Tier using the official `@google/genai` TypeScript SDK (`^3.8.0`), with `GEMINI_API_KEY` isolated on a Node.js and Express backend deployed to Cloud Run on port 8080.

Every command enters a multi-model server pipeline. First, `gemini-decision-2` on the `v1beta` Decisions API (`decisions.create`) classifies intents across seven routes—including settings, summons, categories, Maps discovery, web grounding, Personal Memory Vault, and service actions—with zero output tokens, while also powering whisper-quiet situational routine suggestions.

Compound multi-action macros (`macro_execution`), service disambiguations, and stateful follow-ups flow into the `v1` Interactions API (`interactions.create`) with `store: true`, strict JSON schemas, and `previous_interaction_id` chaining across `gemini-3.5-flash-lite` and `gemini-helium` (`thinking_level: "minimal"`). Real-world queries invoke built-in `google_search`, `google_maps`, and `url_context` grounding tools, alongside multimodal camera vision and live text translation. `gemini-embedding-2` (`embedContent`) powers both semantic Settings Catalog search and the zero-app Personal Memory Vault, ranking saved notes and camera captures before `gemini-3.5-flash-lite` synthesizes grounded answers or message actions. For real-time speech, a server-minted `v1beta` ephemeral token (`authTokens.create`) unlocks direct browser WebSocket sessions to `gemini-live-1` for bilingual Live Interpretation with an automatic turn-by-turn fallback using `gemini-transcribe-1` and `gemini-3.8-flash-lite-tts` (which also drives Eyes-Free accessibility narration). A deterministic offline kernel keeps core controls responsive without connectivity, while a voice-summoned telemetry overlay inspects live model routing.

Disclosures: Initialized with the `google-gemini/aistudio-repository-template` starter template in Google AI Studio Build Mode and built newly between December 31, 2026, and January 10, 2027, using React, Vite, TypeScript, Tailwind CSS, Express, Lucide Icons, Google Maps Platform, privacy-enhanced YouTube embeds, and Blender Foundation Creative Commons CC-BY films (Big Buck Bunny and Sintel).

---

## 4. Models & Tools Used (Optional Multi-Select Reference)

- **Gemini Models (100% Free Tier — Full 7-Model Stack)**:
  - `gemini-decision-2` (Decisions API `v1beta` — 7-route pre-router & situational routine whispers)
  - `gemini-3.5-flash-lite` (Interactions API `v1` — structured orchestration, macros, vision & memory synthesis)
  - `gemini-helium` (Interactions API `v1`, `thinking_level: "minimal"` — complex disambiguation)
  - `gemini-transcribe-1` (Interactions API `v1beta` — server-side STT & turn-by-turn interpreter fallback)
  - `gemini-3.8-flash-lite-tts` (Interactions API `v1beta` — unary WAV confirmations & Eyes-Free narration)
  - `gemini-embedding-2` (Embeddings API `models.embedContent` — semantic settings search & Personal Memory Vault)
  - `gemini-live-1` (Live API `v1beta` via server-minted `authTokens.create` ephemeral token — Live Interpreter)
- **Built-In Gemini Tools & Google Platform Services**:
  - Official `@google/genai` SDK (`^3.8.0`, strictly server-side)
  - Google Search Grounding (`google_search`)
  - Google Maps Grounding (`google_maps`)
  - URL Context Tool (`url_context`) + Public YouTube Video Analysis & Embed
  - Google Maps Platform (Embed API — Place & Directions modes)
  - Google AI Studio / Google Cloud Run / Firebase App Hosting

---

## 5. 90-Second Demo Video Script (English — App Live Within First 10 Seconds)

*Record at 1080p in English (or with clear English captions) and upload public or unlisted to YouTube, Vimeo, or Loom. Keep total length between 60 and 120 seconds.*

- **0:00 – 0:12 (Hook + Live App Immediately Visible)**
  - *Visual*: Open the live Cloud Run URL of Armonía OS showing the minimalist borderless clock home screen.
  - *Voiceover*: "Phones today are cluttered grids of dozens of apps. This is Armonía OS—a borderless, verb-driven voice and text OS powered 100% by the 7-model Gemini API Free Tier."
- **0:12 – 0:28 (Decision 2 Pre-Routing & Compound Macro Chains)**
  - *Visual*: Tap the Armonía emblem, speak `"Volume to 50%"` (instant zero-token HUD), then run `"Heading home: dim screen, Night Shift on, and text Sofia my ETA"` to trigger a staggered multi-action Harmonize chain.
  - *Voiceover*: "There is no settings menu. Gemini Decision 2 pre-routes single controls with zero output tokens, while compound intents chain device changes and background services automatically."
- **0:28 – 0:50 (Zero-App Personal Memory Vault & Camera Vision)**
  - *Visual*: Ask `"What gate is my flight?"` to recall the pre-seeded boarding pass via `gemini-embedding-2` + `gemini-3.5-flash-lite`, then open the Camera to show `"Save to Memory"` and `"Narrate Scene Aloud"`.
  - *Voiceover*: "Instead of separate notes and scanner apps, Armonía's Personal Memory Vault semantically indexes voice facts and camera captures with Gemini Embedding 2—and Eyes-Free Mode narrates scenes aloud with tactile haptics."
- **0:50 – 1:12 (Ephemeral-Token Live Interpreter & Stateful Chaining)**
  - *Visual*: Say `"Start live interpreter"` to launch the borderless `gemini-live-1` speech interpreter, then follow up `"I want to go home"` -> `"Actually make it a ride instead"`.
  - *Voiceover*: "Server-minted ephemeral tokens unlock real-time bilingual interpretation on Gemini Live 1 without ever exposing our API key, while stateful Interactions chaining handles natural multi-turn follow-ups."
- **1:12 – 1:30 (Voice-Summoned Telemetry & Closing)**
  - *Visual*: Say `"Show kernel telemetry"` to inspect the live 7-model routing log, then return to the calm idle clock canvas.
  - *Voiceover*: "All seven Gemini models run securely on the Free Tier with offline resilience and zero exposed keys. Try Armonía OS live at the link below."

---

## 6. Optional Public Social Post Template (No Hashtags)

> My entry for Build the future with the Gemini API: I built Armonía OS, a borderless voice-and-text mobile OS that replaces app grids and settings menus with compound intent macros, a semantic Personal Memory Vault, ephemeral-token Live Interpretation, Eyes-Free accessibility, and Gemini Decision 2 zero-token routing—running 100% on the Free Tier.
>
> Live demo: https://armonia-os.ai.studio/
> Code: https://github.com/ernestolana/armonis-os-app

*(Reminder: Per the Submission Guide, include the plain-English contest disclosure near the top and skip hashtags completely.)*

---

## 7. Final 8-Point Pre-Submit Compliance Checklist

1. **Incognito Access Check**: Open your deployed live URL, public GitHub repository, and demo video link in an incognito browser window to confirm HTTP 200, zero paywalls, zero login walls, and public permissions.
2. **Automated 9-Point Live Verification**: Run `npm run verify:live -- https://your-deployed-url.run.app` and verify all 9 checks pass (public reachability, 0 exposed `GEMINI_API_KEY` strings, `/api/health` 7 Free-Tier models, live `gemini-decision-2` routing, two-turn `previous_interaction_id` chaining, live `gemini-3.8-flash-lite-tts` WAV audio, `gemini-embedding-2` semantic settings search, `/api/os/memory/query` semantic Memory Vault recall, and `/api/os/live-token` ephemeral token minting).
3. **Demo Video Check**: 60–120 seconds, English audio or subtitles, hosted on YouTube/Vimeo/Loom (public or unlisted), showing the running app within the first 20 seconds.
4. **API Key Security**: Confirm `.env` is NOT committed to GitHub, `@google/genai` is never imported under `src/`, and `GEMINI_API_KEY` is configured only in Cloud Run / Firebase App Hosting server environment variables or Secret Manager.
5. **Uptime Through Judging**: Keep your deployed Cloud Run / Firebase App Hosting app and demo video live through **Friday, January 15, 2027** (and **Monday, January 18, 2027** if judging extends).
6. **Early Publishing**: Deploy and test well before **Sunday, January 10, 2027, at 11:59pm Pacific Time**.
7. **Transparent Write-Up**: Paste the Section 3 Gemini API write-up above (strictly 150–300 words, including all OSS/API/CC-BY disclosures) into the Cerebral Valley form.
8. **Personal Eligibility Verification (Self-Attestation Required)**: Confirm you (and any teammates, max 4) meet Official Rules requirements—age of majority (20+ in Taiwan), not residing in restricted territories (Italy, Quebec, Crimea, Cuba, Iran, Syria, North Korea, Sudan, Belarus, Russia, or US-sanctioned territories), not an employee/contractor/family member of Google or Cerebral Valley, not a judge or government employee, original core work built Dec 31, 2026 – Jan 10, 2027, and no clinical medical/mental-health advice.
