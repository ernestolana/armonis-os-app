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

**Armonía OS** reimagines mobile and desktop computing as an installable, borderless Progressive Web OS centered on human intent. The idle home screen shows only the time, date, an optional high-confidence proactive whisper, active background notifications, and a single harmonic emblem. Tapping the emblem opens clean voice-and-text capture (with tap-to-correct editing) and customizable verb categories (`Connect`, `Move`, `Do`, `Watch`, `Create`, `Learn`, `Plan`).

- **Zero Settings Menus, Compound Macros & Quantitative Utilities**: Single controls (`"Volume to 50%"`) apply immediately via ephemeral HUDs; compound intents (`"Heading home: dim screen, Night Shift on, and text Sofia my ETA"`) run sequentially in one Harmonize chain; and bill splits, unit conversions, and Camera `"Receipt & Math"` run inside a Python `code_execution` sandbox with inline SVG charts.
- **See-and-Speak Live Visual Co-Pilot & Zero-App Memory Vault**: Stream 1-FPS Camera Lens or desktop Screen Co-Worker video alongside 16 kHz duplex voice coaching with automatic barge-in and 1-tap saving to the semantic Personal Memory Vault (`"What gate is my flight?"`), replacing separate Notes, Scanner, Calculator, and Translator apps.
- **Dual-Mode Workspace Fabric, Background Cloud Daemons & On-Device Privacy Shield**: Boots with zero login wall into a rich Workspace Digital Twin (Agenda, Inbox, Tasks, Briefs) with opt-in Google OAuth 2.0, dispatches non-blocking asynchronous research daemons (`background: true`), and tokenizes payment cards, IDs, and secrets locally before prompts leave the browser.
- **Who It Helps**: Everyday users overwhelmed by app clutter, blind, low-vision, and older users benefiting from Eyes-Free mode and hands-free visual coaching, and developers exploring intent-first OS architecture.

---

## 3. Gemini API Write-Up *(strictly within 150–300 word requirement)*

Armonía OS runs 100% on the Gemini API Free Tier using the official `@google/genai` TypeScript SDK (`^3.8.0`), with `GEMINI_API_KEY` strictly isolated inside a Node.js and Express backend deployed on Cloud Run (port 8080) and never bundled into client assets.

An eight-model pipeline powers every layer of the OS. First, `gemini-decision-2` on the `v1beta` Decisions API (`decisions.create`) pre-routes commands across OS categories with zero output tokens and evaluates whisper-quiet situational routines. Stateful intent orchestration, compound multi-action macros (`macro_execution`), Dual-Mode Workspace mutations, and multi-turn follow-ups execute on the Interactions API (`interactions.create`) with `store: true`, strict JSON schemas, and `previous_interaction_id` chaining across `gemini-3.5-flash-lite` and `gemini-helium`. Built-in tools deliver grounded `google_search`, `google_maps`, `url_context`, Python `code_execution` quantitative utilities (including visual receipt math), and non-blocking asynchronous Cloud Kernel Daemons (`background: true`).

For semantic recall, `gemini-embedding-2` (`models.embedContent`) indexes both the 30-setting catalog and the zero-app Personal Memory Vault. For real-time multimodal interaction, server-minted single-use `v1beta` ephemeral tokens (`authTokens.create`) unlock direct browser WebSockets to `gemini-live-1` (alongside registered `gemini-live-duplex-1` capabilities) for bilingual Live Interpretation and our See-and-Speak Live Visual Co-Pilot streaming 1-FPS camera or desktop screen frames with 16 kHz duplex voice and instant barge-in. `gemini-transcribe-1` and `gemini-3.8-flash-lite-tts` drive speech capture, resilient fallback turns, and Eyes-Free narration, complemented by an on-device Privacy Shield and offline kernel.

Disclosures: Initialized with the `google-gemini/aistudio-repository-template` starter template in Google AI Studio Build Mode and built newly between December 31, 2026, and January 10, 2027, using React, Vite, TypeScript, Tailwind CSS, Express, Lucide Icons, Google Maps Platform, optional Google Identity Services OAuth, privacy-enhanced YouTube embeds, and Blender Foundation Creative Commons CC-BY films (Big Buck Bunny and Sintel).

---

## 4. Models & Tools Used (Optional Multi-Select Reference)

- **Gemini Models (100% Free Tier — Full 8-Model Stack)**:
  - `gemini-decision-2` (Decisions API `v1beta` — zero-token pre-router & situational routine whispers)
  - `gemini-3.5-flash-lite` (Interactions API `v1` — structured orchestration, macros, vision, workspace & memory synthesis)
  - `gemini-helium` (Interactions API `v1`/`v1beta` — complex disambiguation, grounded tools, Python `code_execution` & background daemons)
  - `gemini-transcribe-1` (Interactions API `v1beta` — server-side STT & fallback voice turns)
  - `gemini-3.8-flash-lite-tts` (Interactions API `v1beta` — unary WAV confirmations & Eyes-Free narration)
  - `gemini-embedding-2` (Embeddings API `models.embedContent` — semantic settings search & Personal Memory Vault)
  - `gemini-live-1` (Live API `v1beta` via server-minted `authTokens.create` ephemeral token — Live Visual Co-Pilot & Live Interpreter)
  - `gemini-live-duplex-1` (Registered Free-Tier duplex voice co-pilot model in `/api/health` and `/api/os/live-copilot-token`)
- **Built-In Gemini Tools & Google Platform Services**:
  - Official `@google/genai` SDK (`^3.8.0`, strictly server-side)
  - Python Code Execution (`code_execution`) for invisible quantitative utilities & receipt math
  - Asynchronous Background Interactions (`background: true`) for Cloud Kernel Daemons
  - Google Search Grounding (`google_search`), Google Maps Grounding (`google_maps`), and URL Context (`url_context`)
  - Google Maps Platform (Embed API — Place & Directions modes)
  - Opt-In Google Identity Services OAuth 2.0 (Calendar, Gmail, Tasks, Drive) over a Zero-Login Digital Twin
  - Google AI Studio / Google Cloud Run / Firebase App Hosting

---

## 5. 90-Second Demo Video Script (English — App Live Within First 10 Seconds)

*Record at 1080p in English (or with clear English captions) and upload public or unlisted to YouTube, Vimeo, or Loom. Keep total length between 60 and 120 seconds.*

- **0:00 – 0:12 (Hook + Live App Immediately Visible)**
  - *Visual*: Open the live Cloud Run URL of Armonía OS showing the minimalist borderless clock home screen (zero login wall).
  - *Voiceover*: "Phones today are cluttered grids of dozens of apps. This is Armonía OS—an installable, borderless, verb-driven OS powered 100% by the 8-model Gemini API Free Tier."
- **0:12 – 0:28 (Decision 2 Pre-Routing, Macros & Python Code Execution)**
  - *Visual*: Tap the Armonía emblem, speak `"Volume to 50%"` (instant zero-token HUD), run `"Split a $148.60 dinner with 15% tip 4 ways"` to show Python `code_execution` + inline SVG chart, then trigger `"Heading home: dim screen, Night Shift on, and text Sofia my ETA"`.
  - *Voiceover*: "Gemini Decision 2 routes controls with zero output tokens, Python code execution solves exact math invisibly, and compound intents chain settings and services automatically."
- **0:28 – 0:50 (Dual-Mode Workspace & Background Cloud Daemon)**
  - *Visual*: Say `"Move my 3pm review to tomorrow at 4pm and add prepare deck to my tasks"` (updating the zero-login Digital Twin live), then dispatch `"Run a background research daemon on solid-state EV batteries vs LFP in 2027"` while returning seamlessly to the home canvas.
  - *Voiceover*: "Armonía orchestrates your Calendar, Gmail, Tasks, and Briefs with zero login friction, and dispatches asynchronous Gemini background daemons without blocking your workflow."
- **0:50 – 1:14 (See-and-Speak Live Visual Co-Pilot & Memory Vault)**
  - *Visual*: Say `"Start visual co-pilot"` to stream 1-FPS Camera Lens or Screen Co-Worker with real-time duplex voice captions and `"Save Insight to Memory"`, then ask `"What gate is my flight?"` via `gemini-embedding-2`.
  - *Voiceover*: "Server-minted ephemeral tokens power our See-and-Speak Live Visual Co-Pilot over camera or screen share—with instant barge-in and one-tap saving into your semantic Memory Vault."
- **1:14 – 1:30 (On-Device Privacy Shield, Telemetry & Closing)**
  - *Visual*: Say `"Show kernel telemetry"` to display the 8-model Free-Tier stack, zero-token savings, Privacy Shield counter, and `previous_interaction_id`, then return to the calm idle clock.
  - *Voiceover*: "All eight Gemini models run securely on the Free Tier with on-device PII masking and zero exposed keys. Try Armonía OS live at the link below."

---

## 6. Optional Public Social Post Template (No Hashtags)

> My entry for Build the future with the Gemini API: I built Armonía OS, an installable borderless Progressive Web OS that replaces app grids and settings menus with an 8-model Free-Tier Gemini stack—featuring See-and-Speak Live Visual Co-Pilot (camera and screen share), Python code execution utilities, a zero-login Workspace Digital Twin, async Cloud Daemons, an On-Device Privacy Shield, and a semantic Memory Vault.
>
> Live demo: https://armonia-os.ai.studio/
> Code: https://github.com/ernestolana/armonis-os-app

*(Reminder: Per the Submission Guide, include the plain-English contest disclosure near the top and skip hashtags completely.)*

---

## 7. Final 8-Point Pre-Submit Compliance Checklist

1. **Incognito Access Check**: Open your deployed live URL, public GitHub repository, and demo video link in an incognito browser window to confirm HTTP 200, zero paywalls, zero login walls, and working Workspace Digital Twin.
2. **Automated 12-Point Live Verification**: Run `npm run verify:live -- https://your-deployed-url.run.app` and verify all 12 checks pass (public reachability, 0 exposed `GEMINI_API_KEY` or `AIza...` keys in client bundles, `/api/health` 8 Free-Tier models + `code_execution`, live `gemini-decision-2` routing, two-turn `previous_interaction_id` chaining, live `gemini-3.8-flash-lite-tts` WAV audio, `gemini-embedding-2` semantic search, `/api/os/memory/query`, `/api/os/live-token`, `/api/os/compute` Python math, `/api/os/workspace` Digital Twin task creation, and `/api/os/live-copilot-token` `auth_tokens/` minting).
3. **Demo Video Check**: 60–120 seconds, English audio or subtitles, hosted on YouTube/Vimeo/Loom (public or unlisted), showing the running app within the first 20 seconds.
4. **API Key Security**: Confirm `.env` is NOT committed to GitHub, `@google/genai` is never imported under `src/`, and `GEMINI_API_KEY` is configured only in Cloud Run / Firebase App Hosting server environment variables or Secret Manager.
5. **Uptime Through Judging**: Keep your deployed Cloud Run / Firebase App Hosting app and demo video live through **Friday, January 15, 2027** (and **Monday, January 18, 2027** if judging extends).
6. **Early Publishing**: Deploy and test well before **Sunday, January 10, 2027, at 11:59pm Pacific Time**.
7. **Transparent Write-Up**: Paste the Section 3 Gemini API write-up above (strictly 150–300 words, including all OSS/API/CC-BY disclosures) into the Cerebral Valley form.
8. **Personal Eligibility Verification (Self-Attestation Required)**: Confirm you (and any teammates, max 4) meet Official Rules requirements—age of majority (20+ in Taiwan), not residing in restricted territories (Italy, Quebec, Crimea, Cuba, Iran, Syria, North Korea, Sudan, Belarus, Russia, or US-sanctioned territories), not an employee/contractor/family member of Google or Cerebral Valley, not a judge or government employee, original core work built Dec 31, 2026 – Jan 10, 2027, and no clinical medical/mental-health advice.
