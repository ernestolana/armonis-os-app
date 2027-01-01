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

- **Zero Settings Menus**: Saying or typing `"Volume to 50%"`, `"Brightness to 75%"`, or `"Background color to aurora"` applies the change immediately and floats an ephemeral HUD that disappears after 3.5 seconds.
- **Invisible Background Execution & Affinity Routing**: Requests like `"Tell my girlfriend I'm coming in 30 minutes"` resolve relationship affinities and dispatch silently in the background via connected services without interrupting the screen.
- **Contextual Disambiguation & Stateful Memory**: Broad goals like `"I want to go home"` offer concise cross-modal choices (navigation vs. ride-hailing), while multi-turn Interactions API memory handles natural follow-ups like `"Actually make it a ride instead"` or `"Show my ride"`.
- **Who It Helps**: Everyday smartphone users overwhelmed by notification clutter, older adults and accessibility-first users who prefer speaking intent over navigating dense app grids, and developers exploring app-abstracted OS design.

---

## 3. Gemini API Write-Up *(~278 words — strictly within 150–300 word requirement)*

Armonía OS runs entirely on the Gemini API Free Tier through the official `@google/genai` TypeScript SDK (`^3.8.0`), with `GEMINI_API_KEY` isolated on a Node.js and Express backend deployed to Cloud Run on port 8080.

Every user command enters a two-stage server-side pipeline. First, `gemini-decision-2` on the `v1beta` Decisions API (`decisions.create`) evaluates two batched questions with zero generated output tokens: classifying the command across six routes (`ephemeral_setting`, `foreground_summon`, `category_customization`, `maps_discovery`, `web_grounding`, or `service_action`) and estimating whether deeper reasoning is needed. High-confidence device settings and summons resolve immediately without consuming generation tokens.

Service actions, disambiguations, and follow-ups flow into the stateful `v1` Interactions API (`interactions.create`) with `store: true`, strict JSON schema outputs, and `previous_interaction_id` chaining across `gemini-3.5-flash-lite` and `gemini-helium` (`thinking_level: "minimal"`). Real-world queries invoke built-in Gemini Free-Tier tools: `google_search` grounding with clickable citations, `google_maps` grounding with geolocation and clickable Maps venue cards, and `url_context` for live webpages and public YouTube video summaries. Inside the 29-setting Settings Catalog, an explicit Smart Match control uses `gemini-embedding-2` (`embedContent`) with lazily cached vectors for semantic search. For voice, a dedicated `v1beta` audio client runs `gemini-transcribe-1` as a server-side speech-to-text fallback and `gemini-3.8-flash-lite-tts` to synthesize brief unary WAV confirmations. All server calls enforce exponential backoff with jitter on HTTP 429 and 503 responses.

Disclosures: Built newly between December 31, 2026, and January 10, 2027, using open-source packages (React, Vite, TypeScript, Tailwind CSS, Express, Lucide Icons), Google Maps Platform Embed (Place and Directions), privacy-enhanced YouTube embeds, browser Web Speech API, and Creative Commons CC-BY sample films from the Blender Foundation (Big Buck Bunny and Sintel).

---

## 4. Models & Tools Used (Optional Multi-Select Reference)

- **Gemini Models (100% Free Tier)**:
  - `gemini-decision-2` (Decisions API `v1beta`)
  - `gemini-3.5-flash-lite` (Interactions API `v1`)
  - `gemini-helium` (Interactions API `v1`, `thinking_level: "minimal"`)
  - `gemini-transcribe-1` (Interactions API `v1beta`)
  - `gemini-3.8-flash-lite-tts` (Interactions API `v1beta`)
  - `gemini-embedding-2` (Embeddings API `models.embedContent`)
- **Built-In Gemini Tools & Google Platform Services**:
  - Official `@google/genai` SDK (`^3.8.0`)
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
  - *Voiceover*: "Phones today are cluttered grids of dozens of apps. This is Armonía OS—a minimalist, verb-driven voice and text OS powered 100% by the Gemini API Free Tier."
- **0:12 – 0:28 (Decision 2 Pre-Routing & Ephemeral Settings)**
  - *Visual*: Tap the Armonía emblem, speak or type `"Volume to 50%"`, then `"Background color to aurora"`. Show the ephemeral slider and ambient gradient updating instantaneously.
  - *Voiceover*: "There is no settings menu. Every command first hits Gemini Decision 2 with zero output tokens to route settings instantly, floating a temporary HUD that fades away on its own."
- **0:28 – 0:52 (Stateful Interactions API & Background Execution)**
  - *Visual*: Run `"I want to go home"` -> show the concise options (Google Maps, RouteFlow Live, VeloRide). Then follow up with `"Actually make it a ride instead"` -> show VeloRide running silently as a home-screen notification, then say `"Show my ride"` to summon the foreground card.
  - *Voiceover*: "For complex intents, Armonía uses the stateful Gemini Interactions API with `previous_interaction_id` chaining across Gemini 3.5 Flash-Lite and Gemini Helium—resolving follow-ups naturally while keeping services quietly in the background until you summon them."
- **0:52 – 1:15 (Contact Affinity, Cinema Mode & Voice Pipeline)**
  - *Visual*: Run `"Tell my girlfriend I'm coming in 30 minutes"` (dispatches silently to Sofia via PulseChat + plays brief Gemini 3.8 Flash-Lite TTS voice reply). Then run `"I want to watch Blue Forest Tales"` to launch full-screen CC-BY cinema playback and tap once to show controls.
  - *Voiceover*: "Contact affinities route messages silently with spoken confirmations from Gemini 3.8 Flash-Lite TTS, while visual tasks like watching a film open full-screen with zero chrome."
- **1:15 – 1:30 (Closing & Architecture Summary)**
  - *Visual*: Return to the calm idle clock canvas.
  - *Voiceover*: "All five Gemini models run securely server-side on the Free Tier with zero exposed keys. Try Armonía OS live at the link below."

---

## 6. Optional Public Social Post Template (No Hashtags)

> My entry for Build the future with the Gemini API: I built Armonía OS, a minimalist voice-and-text mobile OS concept that replaces app grids and settings menus with verb-driven intents, Gemini Decision 2 zero-token routing, stateful Interactions API memory, and Gemini 3.8 Flash-Lite TTS—running 100% on the Free Tier.
>
> Live demo: [PASTE YOUR PUBLIC CLOUD RUN / APP HOSTING URL]
> Code: [PASTE YOUR PUBLIC GITHUB REPO URL]

*(Reminder: Per the Submission Guide, include the plain-English contest disclosure near the top and skip hashtags completely.)*

---

## 7. Final 8-Point Pre-Submit Compliance Checklist

1. **Incognito Access Check**: Open your deployed live URL, public GitHub repository, and demo video link in an incognito browser window to confirm HTTP 200, zero paywalls, zero login walls, and public permissions.
2. **Automated 6-Point Live Verification**: Run `npm run verify:live -- https://your-deployed-url.run.app` and verify all 6 checks pass (public reachability, 0 exposed `AIza` keys, `/api/health` Free-Tier models, live `gemini-decision-2` routing, two-turn `previous_interaction_id` chaining, and live `gemini-3.8-flash-lite-tts` WAV audio).
3. **Demo Video Check**: 60–120 seconds, English audio or subtitles, hosted on YouTube/Vimeo/Loom (public or unlisted), showing the running app within the first 20 seconds.
4. **API Key Security**: Confirm `.env` is NOT committed to GitHub and `GEMINI_API_KEY` is configured only in Cloud Run / Firebase App Hosting server environment variables or Secret Manager.
5. **Uptime Through Judging**: Keep your deployed Cloud Run / Firebase App Hosting app and demo video live through **Friday, January 15, 2027** (and **Monday, January 18, 2027** if judging extends).
6. **Early Publishing**: Deploy and test well before **Sunday, January 10, 2027, at 11:59pm Pacific Time**.
7. **Transparent Write-Up**: Paste the 256-word Gemini API write-up above (including all OSS/API/CC-BY disclosures) into the Cerebral Valley form.
8. **Personal Eligibility Verification (Self-Attestation Required)**: Confirm you (and any teammates, max 4) meet Official Rules requirements—age of majority (20+ in Taiwan), not residing in restricted territories (Italy, Quebec, Crimea, Cuba, Iran, Syria, North Korea, Sudan, Belarus, Russia, or US-sanctioned territories), not an employee/contractor/family member of Google or Cerebral Valley, not a judge or government employee, original core work built Dec 31, 2026 – Jan 10, 2027, and no clinical medical/mental-health advice.
