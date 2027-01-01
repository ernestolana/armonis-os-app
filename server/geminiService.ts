import { GoogleGenAI } from '@google/genai';
import type {
  CameraFacingMode,
  CameraLaunchMode,
  ComputeLineItem,
  ComputePlotPoint,
  ComputeUtilityResponse,
  ContactAffinity,
  DaemonPollResponse,
  DaemonStartResponse,
  DaemonStatus,
  GroundedPlaceResult,
  GroundedSourceLink,
  LiveCoPilotMode,
  LiveCoPilotTokenResponse,
  MacroStep,
  MemoryQueryRequest,
  MemoryQueryResponse,
  MemoryVaultItem,
  OSInterpretRequest,
  OSInterpretationResult,
  OSNavigationDirective,
  OSSettingKey,
  ProactiveRoutineId,
  ProactiveRoutineRequest,
  ProactiveRoutineResponse,
  SemanticSettingMatch,
  ServiceExecutionDirective,
  VisionAnalysisRequest,
  VisionAnalysisResponse,
  VisionFrameInput,
  YouTubeVideoOption,
} from '../shared/types.js';
import { ALL_SETTING_KEYS, OS_SETTINGS_CATALOG } from '../shared/settingsCatalog.js';

const DEPRECATED_MODEL_RE = /^(gemini-(1\.5|2\.0|2\.5|4-argon)|gemini-3\.5-transcribe|gemini-3\.8-flash-tts$)/i;

function resolveSafeModel(envValue: string | undefined, fallback: string): string {
  const trimmed = envValue?.trim();
  if (!trimmed || DEPRECATED_MODEL_RE.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

// 100% Free-Tier current Gemini API models (no deprecated or paid-only models)
// Always keep fast gemini-3.5-flash-lite as primary even if legacy env vars set gemini-helium as primary.
const rawPrimary = resolveSafeModel(process.env.GEMINI_PRIMARY_MODEL, 'gemini-3.5-flash-lite');
const rawEscalation = resolveSafeModel(process.env.GEMINI_FALLBACK_MODEL, 'gemini-helium');

export const FREE_TIER_MODELS = {
  decision: resolveSafeModel(process.env.GEMINI_DECISION_MODEL, 'gemini-decision-2'),
  primary: rawPrimary === 'gemini-helium' ? 'gemini-3.5-flash-lite' : rawPrimary,
  escalation: rawEscalation === 'gemini-3.5-flash-lite' ? 'gemini-helium' : rawEscalation,
  transcribe: resolveSafeModel(process.env.GEMINI_TRANSCRIBE_MODEL, 'gemini-transcribe-1'),
  tts: resolveSafeModel(process.env.GEMINI_TTS_MODEL, 'gemini-3.8-flash-lite-tts'),
  embedding: resolveSafeModel(process.env.GEMINI_EMBEDDING_MODEL, 'gemini-embedding-2'),
  live: resolveSafeModel(process.env.GEMINI_LIVE_MODEL, 'gemini-live-1'),
  liveDuplex: resolveSafeModel(process.env.GEMINI_LIVE_DUPLEX_MODEL, 'gemini-live-duplex-1'),
} as const;

const COMMON_HTTP_OPTIONS = {
  headers: {
    'User-Agent': 'aistudio-build',
  },
};

let cachedV1Client: GoogleGenAI | null = null;
let cachedV1BetaClient: GoogleGenAI | null = null;
let cachedDecisionsClient: GoogleGenAI | null = null;
let cachedAudioClient: GoogleGenAI | null = null;

function isUsableApiKey(val: string | undefined): val is string {
  if (!val) return false;
  const trimmed = val.trim();
  if (trimmed.length < 15) return false;
  if (/^(MY_|YOUR_|REPLACE_|PLACEHOLDER|TODO)/i.test(trimmed)) return false;
  return true;
}

function requireApiKey(): string {
  const candidates = [process.env.GEMINI_API_KEY, process.env.API_KEY];
  for (const candidate of candidates) {
    if (isUsableApiKey(candidate)) {
      return candidate.trim();
    }
  }
  throw new Error('GEMINI_API_KEY is missing or invalid on the server. Set it in .env or Cloud Run / App Hosting secrets.');
}

/**
 * Shared v1 client for Gemini Interactions API text/structured reasoning models
 * (gemini-3.5-flash-lite and gemini-helium).
 */
export function getV1Client(): GoogleGenAI {
  if (!cachedV1Client) {
    cachedV1Client = new GoogleGenAI({
      apiKey: requireApiKey(),
      httpOptions: COMMON_HTTP_OPTIONS,
    });
  }
  return cachedV1Client;
}

/**
 * Shared v1beta client for grounded Gemini Interactions tool calls
 * (google_maps, google_search, url_context on gemini-helium).
 */
function getV1BetaClient(): GoogleGenAI {
  if (!cachedV1BetaClient) {
    cachedV1BetaClient = new GoogleGenAI({
      apiKey: requireApiKey(),
      apiVersion: 'v1beta',
      httpOptions: COMMON_HTTP_OPTIONS,
    });
  }
  return cachedV1BetaClient;
}

/**
 * Dedicated v1beta client for Gemini Decisions API (gemini-decision-2).
 * SDK >= 3.0 defaults to v1, where /v1/decisions returns HTTP 404.
 */
function getDecisionsClient(): GoogleGenAI {
  if (!cachedDecisionsClient) {
    cachedDecisionsClient = new GoogleGenAI({
      apiKey: requireApiKey(),
      apiVersion: 'v1beta',
      httpOptions: COMMON_HTTP_OPTIONS,
    });
  }
  return cachedDecisionsClient;
}

/**
 * Dedicated v1beta client for Gemini Audio Transcription (gemini-transcribe-1)
 * and Speech Synthesis (gemini-3.8-flash-lite-tts).
 */
function getAudioClient(): GoogleGenAI {
  if (!cachedAudioClient) {
    cachedAudioClient = new GoogleGenAI({
      apiKey: requireApiKey(),
      apiVersion: 'v1beta',
      httpOptions: COMMON_HTTP_OPTIONS,
    });
  }
  return cachedAudioClient;
}

interface InteractionStepLike {
  type?: string;
  arguments?: {
    code?: string;
    language?: string;
  };
  code?: string;
  content?: Array<{
    type?: string;
    text?: string;
    annotations?: Array<{
      type?: string;
      url?: string;
      title?: string;
      name?: string;
      review_snippets?: unknown[];
    }>;
  }>;
  result?:
    | string
    | Array<{
        type?: string;
        text?: string;
        places?: Array<{
          name?: string;
          url?: string;
          review_snippets?: unknown[];
        }>;
      }>;
}

interface InteractionResponseLike {
  id?: string;
  status?: string;
  errors?: Array<{ message?: string; code?: string } | string>;
  output_text?: string;
  output_audio?: { data?: string; mime_type?: string };
  steps?: InteractionStepLike[];
}

interface DecisionChoiceAnswer {
  type: 'choice';
  choice: string;
  confidence: number;
  probabilities?: Record<string, number>;
}

interface DecisionNoulAnswer {
  type: 'noul';
  noul: number;
  confidence: number;
}

interface DecisionResponseLike {
  answers?: {
    route?: DecisionChoiceAnswer;
    needs_helium?: DecisionNoulAnswer;
  };
}

export type DecisionRoute =
  | 'ephemeral_setting'
  | 'foreground_summon'
  | 'category_customization'
  | 'maps_discovery'
  | 'youtube_media'
  | 'camera_vision'
  | 'os_navigation'
  | 'web_grounding'
  | 'memory_vault'
  | 'compute_utility'
  | 'workspace_fabric'
  | 'background_daemon'
  | 'service_action';

interface DecisionRoutingResult {
  route: DecisionRoute;
  confidence: number;
  needsHelium: boolean;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs)
    ),
  ]);
}

export async function createInteractionWithTimeout(
  ai: GoogleGenAI,
  params: Record<string, unknown>,
  timeoutMs = 10000
): Promise<InteractionResponseLike> {
  const interactionsApi = (ai as unknown as {
    interactions: { create: (req: Record<string, unknown>) => Promise<InteractionResponseLike> };
  }).interactions;

  return withTimeout(interactionsApi.create(params), timeoutMs, 'Gemini Interactions API');
}

export function extractHttpStatus(err: unknown): number | undefined {
  const errObj = err as { status?: number; statusCode?: number; code?: number };
  const status = errObj?.status ?? errObj?.statusCode ?? errObj?.code;
  return typeof status === 'number' ? status : undefined;
}

/**
 * Exponential backoff with random jitter strictly on HTTP 429 (quota) and 503 (overload).
 * Never retries 4xx validation errors or local timeouts.
 */
async function withRetryBackoff<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err: unknown) {
      attempt++;
      const status = extractHttpStatus(err);
      const isTransient = status === 429 || status === 503;
      if (attempt > maxRetries || !isTransient) {
        throw err;
      }
      const baseMs = 400 * Math.pow(2, attempt - 1);
      const jitterMs = Math.floor(Math.random() * 240);
      await new Promise((resolve) => setTimeout(resolve, baseMs + jitterMs));
    }
  }
}

const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

const NAMED_COLOR_PALETTE: Array<{ keywords: string[]; hex: string; gradient?: string }> = [
  { keywords: ['obsidian', 'default', 'pitch', 'charcoal', 'black', 'dark theme', 'dark mode', 'night mode', 'dark'], hex: '#0b0e18' },
  {
    keywords: ['aurora', 'northern lights', 'nebula', 'cosmos', 'space', 'galaxy'],
    hex: '#0b1628',
    gradient: 'radial-gradient(circle at 20% 20%, #14495a 0%, #0d1f3a 45%, #0b0e18 100%)',
  },
  {
    keywords: ['paper', 'ivory', 'cream', 'linen', 'porcelain', 'warm light'],
    hex: '#f6f2ea',
    gradient: 'radial-gradient(circle at 75% 18%, #fffdf8 0%, #f6f2ea 55%, #ebe4d6 100%)',
  },
  {
    keywords: ['snow', 'frost', 'ice', 'cloud', 'alabaster', 'cool light'],
    hex: '#f1f5f9',
    gradient: 'radial-gradient(circle at 20% 20%, #ffffff 0%, #f1f5f9 55%, #e2e8f0 100%)',
  },
  {
    keywords: ['light theme', 'light mode', 'daylight', 'day mode', 'bright theme', 'white', 'light'],
    hex: '#f4f3ef',
    gradient: 'radial-gradient(circle at 25% 15%, #ffffff 0%, #f4f3ef 55%, #e9e6de 100%)',
  },
  {
    keywords: ['sunset', 'dusk', 'horizon', 'twilight glow'],
    hex: '#1f1522',
    gradient: 'radial-gradient(circle at 80% 18%, #4d262b 0%, #241933 52%, #0b0e18 100%)',
  },
  {
    keywords: ['ocean', 'navy', 'twilight', 'midnight blue', 'deep blue', 'blue', 'sea'],
    hex: '#0d2238',
    gradient: 'radial-gradient(circle at 30% 15%, #153c5e 0%, #0d2238 55%, #081220 100%)',
  },
  {
    keywords: ['emerald', 'forest', 'pine', 'jade', 'green', 'teal', 'moss'],
    hex: '#0d2621',
    gradient: 'radial-gradient(circle at 25% 22%, #13443a 0%, #0d2621 55%, #071412 100%)',
  },
  {
    keywords: ['ember', 'terracotta', 'crimson', 'burgundy', 'warm', 'red', 'rust'],
    hex: '#2e1616',
    gradient: 'radial-gradient(circle at 72% 20%, #4d2121 0%, #2e1616 55%, #140a0a 100%)',
  },
  {
    keywords: ['violet', 'indigo', 'plum', 'amethyst', 'purple', 'lavender'],
    hex: '#1a142e',
    gradient: 'radial-gradient(circle at 30% 18%, #34255c 0%, #1a142e 55%, #0d0a18 100%)',
  },
  {
    keywords: ['amber', 'gold', 'sand', 'ochre', 'desert'],
    hex: '#261f12',
    gradient: 'radial-gradient(circle at 65% 20%, #4a3a1e 0%, #261f12 55%, #120f08 100%)',
  },
  { keywords: ['slate', 'graphite', 'ash', 'grey', 'gray', 'mist'], hex: '#181e29' },
];

function resolveProceduralAmbientCanvas(promptText: string): { hex: string; gradient: string } {
  const lower = promptText.toLowerCase();
  for (const entry of NAMED_COLOR_PALETTE) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      return {
        hex: entry.hex,
        gradient:
          entry.gradient ||
          `radial-gradient(circle at 30% 18%, ${entry.hex} 0%, #0b0e18 100%)`,
      };
    }
  }
  return {
    hex: '#0d2238',
    gradient: 'radial-gradient(circle at 25% 20%, #193b5c 0%, #0d2238 52%, #0b0e18 100%)',
  };
}

/**
 * Step 1 of the Gemini Pipeline:
 * Calls gemini-decision-2 via the v1beta Decisions API (zero output tokens, ~143ms, 200 RPM / 10,000 RPD Free Tier)
 * to classify incoming commands and determine whether Gemini Helium escalation is needed.
 */
async function classifyWithDecision2(
  cleanUtterance: string,
  req: OSInterpretRequest
): Promise<DecisionRoutingResult | null> {
  const decisionsAi = getDecisionsClient();
  const decisionsApi = (decisionsAi as unknown as {
    decisions: { create: (payload: Record<string, unknown>) => Promise<DecisionResponseLike> };
  }).decisions;

  const activeTaskSummary = req.osContext.activeTasks.length
    ? req.osContext.activeTasks.map((t) => `${t.serviceName} (${t.surfaceType})`).join(', ')
    : 'none';

  const result = await withRetryBackoff(() =>
    withTimeout(
      decisionsApi.create({
        model: FREE_TIER_MODELS.decision,
        input: [
          {
            type: 'text',
            text: `Active background tasks: ${activeTaskSummary}. Has prior conversation turn: ${Boolean(
              req.previousInteractionId
            )}.\n`,
          },
          {
            type: 'text',
            text: `User command: ${cleanUtterance}`,
          },
        ],
        questions: {
          route: {
            type: 'choice',
            instructions: 'Which Armonía OS handler category best matches the user command?',
            criteria: {
              category_customization:
                'Adding, removing, or renaming a verb category in the launcher (e.g. "add category Meditate").',
              ephemeral_setting:
                'Adjusting, inspecting, or listing a SINGLE device/OS setting: volume, mute, brightness, background/theme/wallpaper, Do Not Disturb, Eyes-Free accessibility mode, battery check, show/hide battery on home screen, battery saver, keep screen awake, night shift/warm screen, grayscale, high contrast, reduce motion, text size, 12h/24h clock, show/hide seconds or date or status bar, Wi-Fi, Bluetooth, airplane mode, mobile data, location/GPS, voice replies, haptics, voice pause delay, speech language, keyboard numbers row, flashlight/torch, reset settings, or opening the settings catalog.',
              foreground_summon:
                'Explicitly asking to show, open, view, or bring forward a currently running background task such as a ride, map, or video.',
              maps_discovery:
                'Discovering local real-world places, nearby restaurants, cafes, pharmacies, parks, hotels, or venue recommendations (NOT "I want to go home" or hailing a ride).',
              youtube_media:
                'Searching for, playing, or watching a video, music stream, tutorial, or channel on YouTube (NOT local demo films Blue Forest Tales or Cosmos Odyssey).',
              camera_vision:
                'Opening the camera, taking a photo or selfie, recording a video, switching main/selfie camera, live translating text via camera, scanning a document/receipt/sign, or asking what is in front of the camera.',
              os_navigation:
                'Navigating the OS itself: exiting, quitting, closing, or terminating the current screen or running task ("exit", "end service", "close map", "stop navigation"), minimizing to background ("background", "minimize", "go back", "home screen"), viewing running actions ("show me running actions", "what is running", "task switcher"), closing all tasks ("close all"), opening categories ("show categories"), opening kernel telemetry ("show kernel telemetry"), switching between tasks ("next task", "switch to ride"), or opening the keyboard.',
              web_grounding:
                'Asking factual knowledge questions, current news, live weather, science explanations, or summarizing a public web URL.',
              memory_vault:
                'Saving a personal fact/code/note into the Personal Memory Vault ("Remember that...", "Save to memory..."), opening the Memory Vault ("Show my memory vault"), or recalling/using a saved personal memory ("What gate is my flight?", "What is the Wi-Fi password?", "Text Carlos the Wi-Fi code from my memory").',
              compute_utility:
                'Multi-step arithmetic, currency/FX or unit conversions, restaurant bill or tip splitting, loan/mortgage/interest/compound calculations, timezone overlap math, data plotting or chart visualizations, and quantitative comparisons.',
              workspace_fabric:
                'Managing or checking Google Workspace items: calendar, schedule, meetings, rescheduling events, inbox, email, drafting emails, tasks, to-do list, daily agenda, or Drive document briefings.',
              background_daemon:
                'Explicitly launching an asynchronous background cloud research daemon or long-running background web monitor/comparison (e.g. "Run a background research daemon on...", "Research in the background...", "Monitor and compare in background...").',
              service_action:
                'Invoking a personal service or compound multi-action macro chain: sending a chat message to a contact, navigating home ("I want to go home", "drive home"), hailing a ride, watching demo films (Blue Forest Tales, Cosmos Odyssey), taking notes, compound multi-step routines ("Heading home: dim screen, Night Shift on, and text Sofia"), or contextual follow-up refinement.',
            },
          },
          needs_helium: {
            type: 'noul',
            instructions:
              'Does this user command require deeper reasoning, multi-step synthesis, knowledge explanation, or subtle follow-up disambiguation?',
            criteria: {
              true_description:
                'Open-ended knowledge question, multi-constraint request, or ambiguous follow-up requiring nuanced reasoning.',
              false_description:
                'Direct OS setting adjustment, single-service dispatch, straightforward verb customization, OS navigation, or simple foreground summon.',
            },
          },
        },
      }),
      3500,
      'Gemini Decisions API'
    )
  );

  const routeAnswer = result.answers?.route;
  const heliumAnswer = result.answers?.needs_helium;
  if (routeAnswer?.type !== 'choice') {
    return null;
  }

  const validRoute: DecisionRoute =
    routeAnswer.choice === 'ephemeral_setting' ||
    routeAnswer.choice === 'foreground_summon' ||
    routeAnswer.choice === 'category_customization' ||
    routeAnswer.choice === 'maps_discovery' ||
    routeAnswer.choice === 'youtube_media' ||
    routeAnswer.choice === 'camera_vision' ||
    routeAnswer.choice === 'os_navigation' ||
    routeAnswer.choice === 'web_grounding' ||
    routeAnswer.choice === 'memory_vault' ||
    routeAnswer.choice === 'compute_utility' ||
    routeAnswer.choice === 'workspace_fabric' ||
    routeAnswer.choice === 'background_daemon' ||
    routeAnswer.choice === 'service_action'
      ? routeAnswer.choice
      : 'service_action';

  return {
    route: validRoute,
    confidence: routeAnswer.confidence,
    needsHelium: heliumAnswer?.type === 'noul' ? heliumAnswer.noul >= 0.72 : false,
  };
}

function parseExplicitBoolean(lower: string): boolean | undefined {
  if (/\b(turn off|switch off|disable|hide|stop|deactivate|exit|remove|don't show|do not show|off)\b/.test(lower)) {
    return false;
  }
  if (/\b(turn on|switch on|enable|show|activate|display|keep on|start|on)\b/.test(lower)) {
    return true;
  }
  return undefined;
}

function makeSettingResult(
  decision: DecisionRoutingResult,
  setting: OSSettingKey,
  extra: { numericValue?: number; stringValue?: string; booleanValue?: boolean; ambientGradient?: string } = {}
): OSInterpretationResult {
  const { ambientGradient, ...mutationFields } = extra;
  return {
    intentType: 'ephemeral_setting',
    spokenReply: '',
    decisionRoute: `${FREE_TIER_MODELS.decision}:ephemeral_setting`,
    decisionConfidence: decision.confidence,
    settingChange: {
      setting,
      ...mutationFields,
    },
    ...(ambientGradient ? { ambientGradient } : {}),
  };
}

/**
 * Detects multi-action compound macro utterances (e.g. "Heading home: dim screen, Night Shift on, and text Sofia")
 * so single-intent fast-paths never swallow a compound routine before Stage 2 decomposes it into macroSteps.
 */
function isCompoundMacroUtterance(lower: string): boolean {
  if (!/[,;:]|\band\b|\bthen\b/.test(lower)) return false;
  let signals = 0;
  if (/\b(dim|brightness|brighter)\b/.test(lower)) signals++;
  if (/\b(night\s*shift|blue\s*light|warm\s*screen)\b/.test(lower)) signals++;
  if (/\b(volume|mute|unmute)\b/.test(lower)) signals++;
  if (/\b(dnd|do\s+not\s+disturb|silent\s+mode)\b/.test(lower)) signals++;
  if (/\b(battery\s*saver|low\s*power)\b/.test(lower)) signals++;
  if (/\b(wi-?fi|bluetooth|airplane\s*mode)\b/.test(lower)) signals++;
  if (/\b(eyes[\s-]*free|grayscale|high\s*contrast)\b/.test(lower)) signals++;
  if (/\b(text|message|tell|send|notify|ping)\s+[a-z]+/.test(lower)) signals++;
  if (/\b(drive|navigate|directions|heading\s+home|ride|veloride)\b/.test(lower)) signals++;
  if (/\b(add\s+category|create\s+category)\b/.test(lower)) signals++;
  return signals >= 2;
}

/**
 * Deterministic parameter extractor invoked ONLY AFTER gemini-decision-2 has classified
 * the command with high confidence. Keeps device controls instantaneous while preserving
 * Interactions API token quota for complex intent resolution.
 */
function tryExtractAfterDecision(
  cleanUtterance: string,
  req: OSInterpretRequest,
  decision: DecisionRoutingResult
): OSInterpretationResult | null {
  if (decision.confidence < 0.7) return null;
  const lower = cleanUtterance.toLowerCase().trim();
  if (isCompoundMacroUtterance(lower)) return null;

  if (decision.route === 'ephemeral_setting') {
    const explicitBool = parseExplicitBoolean(lower);

    // Eyes-Free Humanitarian Accessibility Mode
    if (/\b(eyes[\s-]*free|accessibility\s+narrator|narrator\s+mode|blind\s+mode|screen\s+reader)\b/.test(lower)) {
      return makeSettingResult(decision, 'eyes_free_mode', { booleanValue: explicitBool });
    }

    // Settings catalog open / discovery
    if (
      /\b(settings?\s*catalog|all\s+settings|list\s+(?:all\s+)?settings|show\s+(?:me\s+)?(?:the\s+)?settings|open\s+settings|what\s+settings)\b/.test(
        lower
      )
    ) {
      return makeSettingResult(decision, 'open_settings_catalog');
    }

    // Reset settings
    if (/\b(reset|restore)\b.*\b(settings?|defaults?|preferences)\b/.test(lower)) {
      return makeSettingResult(decision, 'reset_settings');
    }

    // Battery saver / low power mode
    if (/\b(battery\s*saver|low\s*power|power\s*sav(?:ing|er))\b/.test(lower)) {
      return makeSettingResult(decision, 'battery_saver', { booleanValue: explicitBool });
    }

    // Show / hide battery state of charge on home screen
    if (
      /\b(battery|charge|state of charge)\b/.test(lower) &&
      (/\b(home\s*screen|home|hide|show|display|percentage|badge|indicator)\b/.test(lower) &&
        !/\b(check|what|how much|status|level\?)\b/.test(lower))
    ) {
      const show =
        /\b(hide|remove|don't show|do not show|off|disable)\b/.test(lower)
          ? false
          : /\b(show|display|on|enable)\b/.test(lower)
            ? true
            : explicitBool;
      return makeSettingResult(decision, 'show_battery_on_home', { booleanValue: show });
    }

    // Check battery status / level / state of charge
    if (/\b(battery|state of charge|charge level|power level)\b/.test(lower)) {
      return makeSettingResult(decision, 'check_battery');
    }

    // Flashlight / Torch
    if (/\b(flashlight|torch)\b/.test(lower)) {
      return makeSettingResult(decision, 'flashlight', { booleanValue: explicitBool });
    }

    // Volume / Mute
    if (/\b(volume|mute|unmute|louder|quieter|softer)\b/.test(lower) && !/\bvoice\s+repl/.test(lower)) {
      if (lower.includes('unmute')) {
        return makeSettingResult(decision, 'mute', { booleanValue: false });
      }
      if (/\bmute\b/.test(lower)) {
        return makeSettingResult(decision, 'mute', { booleanValue: true });
      }
      if (/\b(max|maximum|full)\b/.test(lower)) {
        return makeSettingResult(decision, 'volume', { numericValue: 100 });
      }
      if (/\b(up|louder|higher|increase|raise)\b/.test(lower)) {
        return makeSettingResult(decision, 'volume', { numericValue: Math.min(100, req.osContext.volume + 15) });
      }
      if (/\b(down|quieter|lower|softer|decrease)\b/.test(lower)) {
        return makeSettingResult(decision, 'volume', { numericValue: Math.max(0, req.osContext.volume - 15) });
      }
      const match = lower.match(/(\d{1,3})/);
      if (match) {
        return makeSettingResult(decision, 'volume', {
          numericValue: Math.min(100, Math.max(0, Number(match[1]))),
        });
      }
    }

    // Brightness
    if (/\b(brightness|brighter|dim|dimmer)\b/.test(lower)) {
      if (/\b(max|maximum|full)\b/.test(lower)) {
        return makeSettingResult(decision, 'brightness', { numericValue: 100 });
      }
      if (/\b(min|minimum|lowest)\b/.test(lower)) {
        return makeSettingResult(decision, 'brightness', { numericValue: 20 });
      }
      const match = lower.match(/(\d{1,3})/);
      const val = match
        ? Math.min(100, Math.max(20, Number(match[1])))
        : /\b(dim|dimmer|lower|down|decrease)\b/.test(lower)
          ? Math.max(20, req.osContext.brightness - 20)
          : Math.min(100, req.osContext.brightness + 20);
      return makeSettingResult(decision, 'brightness', { numericValue: val });
    }

    // Do Not Disturb
    if (/\b(do not disturb|dnd|silence notifications|silent mode)\b/.test(lower)) {
      return makeSettingResult(decision, 'dnd', { booleanValue: explicitBool });
    }

    // Spoken / voice replies
    if (/\b(voice repl(?:y|ies)|spoken repl(?:y|ies)|voice feedback|speech feedback|tts)\b/.test(lower)) {
      return makeSettingResult(decision, 'voice_replies', { booleanValue: explicitBool });
    }

    // Haptics / vibration
    if (/\b(haptics?|vibration|vibrate|tactile)\b/.test(lower)) {
      return makeSettingResult(decision, 'haptics', { booleanValue: explicitBool });
    }

    // Night shift / blue light filter
    if (/\b(night\s*shift|night\s*light|blue\s*light|warm\s*screen|eye\s*comfort)\b/.test(lower)) {
      return makeSettingResult(decision, 'night_shift', { booleanValue: explicitBool });
    }

    // Grayscale / monochrome
    if (/\b(grayscale|greyscale|monochrome|black\s+and\s+white)\b/.test(lower)) {
      return makeSettingResult(decision, 'grayscale', { booleanValue: explicitBool });
    }

    // High contrast
    if (/\b(high\s*contrast|contrast\s*mode)\b/.test(lower)) {
      return makeSettingResult(decision, 'high_contrast', { booleanValue: explicitBool });
    }

    // Reduce motion
    if (/\b(reduce\s*motion|reduced\s*motion|animations?)\b/.test(lower)) {
      const boolVal = /\banimations?\b/.test(lower)
        ? explicitBool !== undefined
          ? !explicitBool
          : undefined
        : explicitBool;
      return makeSettingResult(decision, 'reduce_motion', { booleanValue: boolVal });
    }

    // Text size / scale
    if (/\b(text\s*size|font\s*size|text\s*scale|larger\s*text|bigger\s*text|smaller\s*text|compact\s*text)\b/.test(lower)) {
      const scale = /\b(large|larger|big|bigger|huge)\b/.test(lower)
        ? 'large'
        : /\b(compact|small|smaller|tiny)\b/.test(lower)
          ? 'compact'
          : /\b(standard|normal|default|medium)\b/.test(lower)
            ? 'standard'
            : undefined;
      return makeSettingResult(decision, 'text_scale', { stringValue: scale });
    }

    // Keep screen awake / wake lock
    if (/\b(keep\s+screen\s+awake|wake\s*lock|stay\s+awake|prevent\s+sleep|screen\s+sleep)\b/.test(lower)) {
      const boolVal = /\bscreen\s+sleep\b/.test(lower) && /\b(allow|enable)\b/.test(lower) ? false : explicitBool;
      return makeSettingResult(decision, 'keep_screen_awake', { booleanValue: boolVal });
    }

    // Clock format 12h / 24h
    if (/\b(12[\s-]*hour|24[\s-]*hour|military\s*time|am[\s/]*pm|clock\s*format)\b/.test(lower)) {
      const fmt = /\b(12|am|pm)\b/.test(lower) ? '12h' : /\b(24|military)\b/.test(lower) ? '24h' : undefined;
      return makeSettingResult(decision, 'clock_format', { stringValue: fmt });
    }

    // Show / hide seconds on clock
    if (/\bseconds?\b/.test(lower) && !/\bpause\b/.test(lower)) {
      return makeSettingResult(decision, 'show_seconds', { booleanValue: explicitBool });
    }

    // Show / hide date on home screen
    if (/\bdate\b/.test(lower) && /\b(show|hide|home|clock|toggle|display|remove)\b/.test(lower)) {
      return makeSettingResult(decision, 'show_date', { booleanValue: explicitBool });
    }

    // Show / hide status bar / indicators
    if (/\b(status\s*(?:bar|strip|icons?|indicators?))\b/.test(lower)) {
      return makeSettingResult(decision, 'show_status_indicators', { booleanValue: explicitBool });
    }

    // Airplane mode
    if (/\b(airplane|flight)\s*mode\b/.test(lower)) {
      return makeSettingResult(decision, 'airplane_mode', { booleanValue: explicitBool });
    }

    // Wi-Fi
    if (/\b(wi-?fi|wireless)\b/.test(lower)) {
      return makeSettingResult(decision, 'wifi', { booleanValue: explicitBool });
    }

    // Bluetooth
    if (/\bbluetooth\b/.test(lower)) {
      return makeSettingResult(decision, 'bluetooth', { booleanValue: explicitBool });
    }

    // Mobile / cellular data
    if (/\b(mobile\s*data|cellular\s*data|cellular|5g\s*data)\b/.test(lower)) {
      return makeSettingResult(decision, 'mobile_data', { booleanValue: explicitBool });
    }

    // Location / GPS
    if (/\b(location\s*services?|location|gps)\b/.test(lower)) {
      return makeSettingResult(decision, 'location_services', { booleanValue: explicitBool });
    }

    // Voice pause delay (1.5s - 4s)
    if (/\b(voice\s*pause|speech\s*pause|pause\s*delay|pause\s*time|silence\s*timeout)\b/.test(lower)) {
      const secMatch = lower.match(/(\d(?:\.\d)?)\s*(?:s|sec|second)/);
      const msMatch = lower.match(/(\d{4})\s*ms/);
      const ms = msMatch
        ? Number(msMatch[1])
        : secMatch
          ? Math.round(Number(secMatch[1]) * 1000)
          : /\b(faster|shorter|quick)\b/.test(lower)
            ? 1500
            : /\b(slower|longer)\b/.test(lower)
              ? 3500
              : 2500;
      return makeSettingResult(decision, 'speech_pause_ms', {
        numericValue: Math.min(4000, Math.max(1500, ms)),
      });
    }

    // Speech language
    if (/\b(language|voice\s+language|speech\s+language)\b/.test(lower)) {
      const langMap: Array<[RegExp, string]> = [
        [/\b(english|ingl[eé]s)\b/, 'en-US'],
        [/\b(spanish|espa[nñ]ol)\b/, 'es-ES'],
        [/\b(french|fran[cç]ais)\b/, 'fr-FR'],
        [/\b(german|deutsch)\b/, 'de-DE'],
        [/\b(portuguese|portugu[eê]s)\b/, 'pt-BR'],
        [/\b(italian|italiano)\b/, 'it-IT'],
      ];
      for (const [re, code] of langMap) {
        if (re.test(lower)) {
          return makeSettingResult(decision, 'speech_language', { stringValue: code });
        }
      }
    }

    // Keyboard numbers row
    if (/\b(number(?:s)?\s*row|keyboard\s*numbers?)\b/.test(lower)) {
      return makeSettingResult(decision, 'keyboard_numbers_row', { booleanValue: explicitBool });
    }

    // Background color or ambient mood / light & dark themes (100% Free-Tier procedural canvas)
    if (
      /\b(background|canvas|theme|wallpaper|mood|ambient|light\s+mode|dark\s+mode|day\s+mode|night\s+mode|daylight)\b/.test(
        lower
      )
    ) {
      const hexLiteral = lower.match(/#[0-9a-f]{6}\b/i);
      if (hexLiteral) {
        return makeSettingResult(decision, 'background_color', { stringValue: hexLiteral[0] });
      }
      for (const entry of NAMED_COLOR_PALETTE) {
        if (entry.keywords.some((kw) => lower.includes(kw))) {
          return makeSettingResult(decision, 'background_color', {
            stringValue: entry.hex,
            ambientGradient: entry.gradient,
          });
        }
      }
    }
  }

  if (decision.route === 'foreground_summon') {
    if (/\b(ride|veloride|car|driver|map|routeflow|route|navigation|movie|video|film|stream|cinema)\b/.test(lower)) {
      const q = /\b(ride|veloride|car|driver)\b/.test(lower)
        ? 'ride'
        : /\b(map|routeflow|route|navigation)\b/.test(lower)
          ? 'map'
          : 'video';
      return {
        intentType: 'foreground_surface',
        spokenReply: '',
        decisionRoute: `${FREE_TIER_MODELS.decision}:foreground_summon`,
        decisionConfidence: decision.confidence,
        targetForegroundQuery: q,
      };
    }
  }

  if (decision.route === 'category_customization') {
    const addCatMatch = cleanUtterance.match(/^(?:add|create)\s+(?:category|verb)\s+([A-Za-z][A-Za-z\s]{1,20})$/i);
    if (addCatMatch) {
      const rawVerb = addCatMatch[1].trim();
      const formatted = rawVerb.charAt(0).toUpperCase() + rawVerb.slice(1);
      return {
        intentType: 'category_customization',
        spokenReply: '',
        decisionRoute: `${FREE_TIER_MODELS.decision}:category_customization`,
        decisionConfidence: decision.confidence,
        categoryMutation: { operation: 'add', verb: formatted },
      };
    }
  }

  return null;
}

/**
 * Direct fast-path extractor for explicit Google Maps driving/navigation/directions commands
 * (e.g. "Drive home", "Navigate to Quito airport", "Directions to Central Park", "Open Google Maps").
 * Keeps "I want to go home" ambiguous so the user still gets the Navigation vs Ride disambiguation sheet.
 */
function tryExtractDirectMapsNavigation(
  cleanUtterance: string,
  req: OSInterpretRequest,
  decision: DecisionRoutingResult | null
): OSInterpretationResult | null {
  const stripped = cleanUtterance.replace(/[.!?]+$/g, '').trim();
  const lower = stripped.toLowerCase();
  if (isCompoundMacroUtterance(lower)) return null;

  // Keep broad "I want to go home" / "take me home" / ride-hailing ambiguous or routed to LLM
  if (/\b(ride|uber|taxi|cab|veloride|driver)\b/.test(lower)) return null;
  if (/^(?:i\s+want\s+to\s+go\s+home|go\s+home|head\s+home)$/i.test(stripped)) return null;

  // 1. Explicit Drive / Navigate / Directions / Route to Home
  if (/^(?:drive|navigate|directions|route|guide\s+me|map)\s+(?:me\s+)?(?:to\s+)?home$/i.test(stripped)) {
    return {
      intentType: 'direct_service_execution',
      spokenReply: '',
      decisionRoute: decision
        ? `${FREE_TIER_MODELS.decision}:${decision.route}->google-maps-direct`
        : 'google-maps-direct',
      decisionConfidence: decision?.confidence,
      serviceAction: {
        connectorId: 'google-maps',
        categoryVerb: 'Move',
        surfaceType: 'map',
        openInForeground: true,
        title: 'Directions Home',
        notificationText: `Driving to ${req.osContext.homeAddress}`,
        destination: req.osContext.homeAddress,
        mapMode: 'directions',
      },
    };
  }

  // 2. Explicit Drive / Navigate / Directions / Route to a specific destination
  const destMatch = stripped.match(
    /^(?:drive(?:\s+me)?|navigate(?:\s+me)?|get\s+directions|directions|route(?:\s+me)?|take\s+me\s+on\s+(?:google\s+)?maps)\s+(?:to\s+)?(.{2,120})$/i
  );
  if (destMatch) {
    const rawDest = destMatch[1].trim();
    const isHome = /^(?:my\s+)?home$/i.test(rawDest);
    const destination = isHome ? req.osContext.homeAddress : rawDest;
    return {
      intentType: 'direct_service_execution',
      spokenReply: '',
      decisionRoute: decision
        ? `${FREE_TIER_MODELS.decision}:${decision.route}->google-maps-direct`
        : 'google-maps-direct',
      decisionConfidence: decision?.confidence,
      serviceAction: {
        connectorId: 'google-maps',
        categoryVerb: 'Move',
        surfaceType: 'map',
        openInForeground: true,
        title: isHome ? 'Directions Home' : `Directions to ${destination}`,
        notificationText: `Navigating to ${destination}`,
        destination,
        mapMode: 'directions',
      },
    };
  }

  // 3. Open Google Maps / Show <place> on Google Maps
  const openMapPlaceMatch = stripped.match(
    /^(?:open|show|launch|view)\s+(?:google\s+)?maps?(?:\s+(?:for|of|to)\s+(.{2,120}))?$/i
  );
  if (openMapPlaceMatch) {
    const placeArg = openMapPlaceMatch[1]?.trim();
    const hasExistingMap = req.osContext.activeTasks.some((t) => t.surfaceType === 'map');
    if (!placeArg && hasExistingMap) {
      return {
        intentType: 'foreground_surface',
        spokenReply: '',
        decisionRoute: decision
          ? `${FREE_TIER_MODELS.decision}:foreground_summon`
          : 'google-maps-foreground',
        decisionConfidence: decision?.confidence,
        targetForegroundQuery: 'map',
      };
    }
    const destination = placeArg || req.osContext.homeAddress;
    return {
      intentType: 'direct_service_execution',
      spokenReply: '',
      decisionRoute: decision
        ? `${FREE_TIER_MODELS.decision}:${decision.route}->google-maps-direct`
        : 'google-maps-direct',
      decisionConfidence: decision?.confidence,
      serviceAction: {
        connectorId: 'google-maps',
        categoryVerb: 'Move',
        surfaceType: 'map',
        openInForeground: true,
        title: placeArg ? placeArg : 'Google Maps',
        notificationText: `Google Maps • ${destination}`,
        destination,
        mapMode: 'place',
      },
    };
  }

  return null;
}

const SETTING_CHANGE_SCHEMA = {
  type: 'object',
  properties: {
    setting: {
      type: 'string',
      enum: ALL_SETTING_KEYS,
    },
    numericValue: { type: 'number' },
    stringValue: { type: 'string' },
    booleanValue: { type: 'boolean' },
  },
};

const SERVICE_ACTION_SCHEMA = {
  type: 'object',
  properties: {
    connectorId: { type: 'string' },
    categoryVerb: { type: 'string' },
    surfaceType: { type: 'string', enum: ['map', 'ride', 'message', 'video', 'generic'] },
    openInForeground: { type: 'boolean' },
    title: { type: 'string' },
    notificationText: { type: 'string' },
    destination: { type: 'string' },
    mapMode: { type: 'string', enum: ['place', 'directions', 'search'] },
    recipientName: { type: 'string' },
    messageBody: { type: 'string' },
    mediaTitle: { type: 'string' },
    mediaStreamUrl: { type: 'string' },
  },
  required: ['connectorId', 'categoryVerb', 'surfaceType', 'openInForeground', 'title', 'notificationText'],
};

const CATEGORY_MUTATION_SCHEMA = {
  type: 'object',
  properties: {
    operation: { type: 'string', enum: ['add', 'remove', 'rename'] },
    verb: { type: 'string' },
    newVerb: { type: 'string' },
  },
};

const OS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    intentType: {
      type: 'string',
      enum: [
        'ephemeral_setting',
        'direct_service_execution',
        'ambiguous_options',
        'foreground_surface',
        'category_customization',
        'connector_auth',
        'macro_execution',
      ],
    },
    spokenReply: {
      type: 'string',
      description:
        'MUST be empty string "" for ALL direct actions (ephemeral_setting, direct_service_execution with a serviceAction, foreground_surface, category_customization, connector_auth, macro_execution). Only provide a concise clarifying question for ambiguous_options or a direct answer for pure informational Learn questions.',
    },
    settingChange: SETTING_CHANGE_SCHEMA,
    serviceAction: SERVICE_ACTION_SCHEMA,
    ambiguityOptions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          label: { type: 'string' },
          description: { type: 'string' },
          connectorId: { type: 'string' },
          categoryVerb: { type: 'string' },
          surfaceType: { type: 'string', enum: ['map', 'ride', 'message', 'video', 'generic'] },
          openInForeground: { type: 'boolean' },
          destination: { type: 'string' },
          mapMode: { type: 'string', enum: ['place', 'directions', 'search'] },
          mediaTitle: { type: 'string' },
          mediaStreamUrl: { type: 'string' },
        },
        required: ['id', 'label', 'description', 'connectorId', 'categoryVerb', 'surfaceType', 'openInForeground'],
      },
    },
    targetForegroundQuery: { type: 'string' },
    categoryMutation: CATEGORY_MUTATION_SCHEMA,
    targetAuthConnectorId: { type: 'string' },
    macroSteps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          stepType: {
            type: 'string',
            enum: ['ephemeral_setting', 'direct_service_execution', 'category_customization'],
          },
          settingChange: SETTING_CHANGE_SCHEMA,
          serviceAction: SERVICE_ACTION_SCHEMA,
          categoryMutation: CATEGORY_MUTATION_SCHEMA,
        },
        required: ['stepType'],
      },
    },
  },
  required: ['intentType', 'spokenReply'],
};

function parseJsonCleanly(rawText: string): OSInterpretationResult {
  const stripped = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(stripped || '{}') as OSInterpretationResult;
}

function sanitizeExternalUrl(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject malformed URLs
  }
  return null;
}

function extractUrlsFromText(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi) || [];
  const valid: string[] = [];
  for (const m of matches) {
    const cleaned = m.replace(/[.,;:!?)]+$/, '');
    const safe = sanitizeExternalUrl(cleaned);
    if (safe && !valid.includes(safe)) valid.push(safe);
  }
  return valid;
}

function extractYouTubeVideoId(text: string): string | null {
  const urls = extractUrlsFromText(text);
  for (const u of urls) {
    try {
      const parsed = new URL(u);
      const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
      let candidate: string | null = null;
      if (host === 'youtu.be') {
        candidate = parsed.pathname.slice(1).split('/')[0] || null;
      } else if (host === 'youtube.com' || host === 'm.youtube.com') {
        if (parsed.pathname === '/watch') {
          candidate = parsed.searchParams.get('v');
        } else if (parsed.pathname.startsWith('/shorts/') || parsed.pathname.startsWith('/embed/')) {
          candidate = parsed.pathname.split('/')[2] || null;
        }
      }
      if (candidate && /^[A-Za-z0-9_-]{11}$/.test(candidate)) {
        return candidate;
      }
    } catch {
      // Ignore malformed URL
    }
  }
  return null;
}

function extractSearchCitations(steps?: InteractionStepLike[]): GroundedSourceLink[] {
  const byUrl = new Map<string, GroundedSourceLink>();
  for (const step of steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url) {
              const safeUrl = sanitizeExternalUrl(ann.url);
              if (safeUrl && !byUrl.has(safeUrl)) {
                byUrl.set(safeUrl, {
                  title: (ann.title || new URL(safeUrl).hostname).trim(),
                  url: safeUrl,
                });
              }
            }
          }
        }
      }
    }
  }
  return Array.from(byUrl.values()).slice(0, 8);
}

function normalizeReviewSnippets(raw?: unknown[]): string[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const snippets: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      snippets.push(item.trim());
    } else if (item && typeof item === 'object') {
      const obj = item as { text?: unknown; snippet?: unknown; content?: unknown };
      const text = obj.text ?? obj.snippet ?? obj.content;
      if (typeof text === 'string' && text.trim()) {
        snippets.push(text.trim());
      }
    }
  }
  return snippets.length ? snippets.slice(0, 2) : undefined;
}

function extractMapsPlaces(steps?: InteractionStepLike[]): GroundedPlaceResult[] {
  const placesByUrl = new Map<string, GroundedPlaceResult>();
  for (const step of steps ?? []) {
    if (step.type === 'google_maps_result' && Array.isArray(step.result)) {
      for (const res of step.result) {
        for (const place of res.places ?? []) {
          const safeUrl = sanitizeExternalUrl(place.url);
          if (safeUrl) {
            placesByUrl.set(safeUrl, {
              name: (place.name || 'Google Maps Place').trim(),
              url: safeUrl,
              reviewSnippets: normalizeReviewSnippets(place.review_snippets),
            });
          }
        }
      }
    } else if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            const safeUrl = sanitizeExternalUrl(ann.url);
            if (!safeUrl || placesByUrl.has(safeUrl)) continue;
            if (ann.type === 'place_citation') {
              placesByUrl.set(safeUrl, {
                name: (ann.name || ann.title || 'Google Maps Place').trim(),
                url: safeUrl,
                reviewSnippets: normalizeReviewSnippets(ann.review_snippets),
              });
            } else if (ann.type === 'url_citation') {
              placesByUrl.set(safeUrl, {
                name: (ann.title || new URL(safeUrl).hostname).trim(),
                url: safeUrl,
              });
            }
          }
        }
      }
    }
  }
  return Array.from(placesByUrl.values()).slice(0, 8);
}

interface GenerateContentCandidateLike {
  content?: {
    parts?: Array<{
      text?: string;
      executableCode?: { code?: string };
      codeExecutionResult?: { output?: string };
    }>;
  };
  groundingMetadata?: {
    groundingChunks?: Array<{
      web?: { title?: string; uri?: string };
      maps?: {
        title?: string;
        uri?: string;
        placeAnswerSources?: {
          reviewSnippets?: unknown[];
        };
      };
    }>;
  };
}

function extractGenerateContentTextAndWebSources(genResp: {
  text?: string;
  candidates?: unknown[];
}): { text: string; sources: GroundedSourceLink[] } {
  const candidate = genResp.candidates?.[0] as GenerateContentCandidateLike | undefined;
  const textParts: string[] = [];
  for (const part of candidate?.content?.parts ?? []) {
    if (typeof part.text === 'string' && part.text.trim()) {
      textParts.push(part.text.trim());
    }
  }
  const text = textParts.join('\n\n').trim() || (genResp.text || '').trim();

  const byUrl = new Map<string, GroundedSourceLink>();
  for (const chunk of candidate?.groundingMetadata?.groundingChunks ?? []) {
    const safeUrl = sanitizeExternalUrl(chunk.web?.uri);
    if (safeUrl && !byUrl.has(safeUrl)) {
      byUrl.set(safeUrl, {
        title: (chunk.web?.title || new URL(safeUrl).hostname).trim(),
        url: safeUrl,
      });
    }
  }
  return { text, sources: Array.from(byUrl.values()).slice(0, 8) };
}

function extractGenerateContentMapsPlaces(genResp: {
  candidates?: unknown[];
}): GroundedPlaceResult[] {
  const candidate = genResp.candidates?.[0] as GenerateContentCandidateLike | undefined;
  const placesByUrl = new Map<string, GroundedPlaceResult>();

  for (const chunk of candidate?.groundingMetadata?.groundingChunks ?? []) {
    const mapsUrl = sanitizeExternalUrl(chunk.maps?.uri);
    if (mapsUrl && !placesByUrl.has(mapsUrl)) {
      placesByUrl.set(mapsUrl, {
        name: (chunk.maps?.title || 'Google Maps Place').trim(),
        url: mapsUrl,
        reviewSnippets: normalizeReviewSnippets(chunk.maps?.placeAnswerSources?.reviewSnippets),
      });
      continue;
    }
    const webUrl = sanitizeExternalUrl(chunk.web?.uri);
    if (webUrl && !placesByUrl.has(webUrl)) {
      placesByUrl.set(webUrl, {
        name: (chunk.web?.title || new URL(webUrl).hostname).trim(),
        url: webUrl,
      });
    }
  }
  return Array.from(placesByUrl.values()).slice(0, 8);
}

class TtlLruCache<T> {
  private readonly store = new Map<string, { value: T; expiresAt: number }>();

  constructor(
    private readonly maxEntries: number,
    private readonly ttlMs: number
  ) {}

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    // Refresh recency for LRU ordering
    this.store.delete(key);
    this.store.set(key, entry);
    return structuredClone(entry.value);
  }

  set(key: string, value: T): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value: structuredClone(value),
      expiresAt: Date.now() + this.ttlMs,
    });
  }
}

const TEN_MINUTES_MS = 10 * 60 * 1000;
const quantitativeComputeCache = new TtlLruCache<ComputeUtilityResponse>(40, TEN_MINUTES_MS);
const semanticSettingsCache = new TtlLruCache<SemanticSettingMatch[]>(40, TEN_MINUTES_MS);

/**
 * Fetches title & channel metadata for a single public YouTube video via YouTube's public oEmbed endpoint.
 */
async function fetchYouTubeVideoMeta(videoId: string): Promise<YouTubeVideoOption> {
  const fallback: YouTubeVideoOption = {
    videoId,
    title: 'YouTube Video',
    channel: 'YouTube',
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
  };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const resp = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!resp.ok) return fallback;
    const data = (await resp.json()) as { title?: string; author_name?: string };
    return {
      videoId,
      title: (data.title || fallback.title).trim(),
      channel: (data.author_name || fallback.channel).trim(),
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
    };
  } catch {
    return fallback;
  }
}

/**
 * Searches public YouTube results and returns structured video candidates with left-aligned thumbnails.
 */
async function searchYouTubeVideos(query: string, limit = 6): Promise<YouTubeVideoOption[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      }
    );
    clearTimeout(timer);
    if (!resp.ok) return [];
    const html = await resp.text();
    const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!match) return [];

    const json = JSON.parse(match[1]) as {
      contents?: {
        twoColumnSearchResultsRenderer?: {
          primaryContents?: {
            sectionListRenderer?: {
              contents?: Array<{
                itemSectionRenderer?: {
                  contents?: Array<{
                    videoRenderer?: {
                      videoId?: string;
                      title?: { runs?: Array<{ text?: string }> };
                      ownerText?: { runs?: Array<{ text?: string }> };
                      lengthText?: { simpleText?: string };
                      shortViewCountText?: { simpleText?: string };
                      badges?: Array<{ metadataBadgeRenderer?: { label?: string } }>;
                    };
                  }>;
                };
              }>;
            };
          };
        };
      };
    };

    const sections =
      json?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    const seen = new Set<string>();
    const results: YouTubeVideoOption[] = [];

    for (const sec of sections) {
      const items = sec?.itemSectionRenderer?.contents || [];
      for (const item of items) {
        const v = item?.videoRenderer;
        if (!v?.videoId || !/^[A-Za-z0-9_-]{11}$/.test(v.videoId) || seen.has(v.videoId)) continue;
        seen.add(v.videoId);
        const title = (v.title?.runs?.[0]?.text || '').trim();
        if (!title) continue;
        const isLive = Boolean(
          v.badges?.some((b) => /live/i.test(b?.metadataBadgeRenderer?.label || ''))
        );
        results.push({
          videoId: v.videoId,
          title,
          channel: (v.ownerText?.runs?.[0]?.text || 'YouTube').trim(),
          thumbnailUrl: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
          duration: v.lengthText?.simpleText || (isLive ? 'LIVE' : undefined),
          views: v.shortViewCountText?.simpleText || undefined,
        });
        if (results.length >= limit) return results;
      }
    }
    return results;
  } catch {
    clearTimeout(timer);
    return [];
  }
}

function extractYouTubeSearchQuery(utterance: string): string | null {
  const cleaned = utterance.replace(/[.!?]+$/g, '').trim();
  // Explicit YouTube mentions ("Play lofi hip hop on YouTube", "Search YouTube for ...", "YouTube ...")
  if (!/\byoutube\b/i.test(cleaned)) return null;
  const stripped = cleaned
    .replace(/^(?:please\s+)?(?:play|watch|open|find|search(?:\s+for)?|show(?:\s+me)?|look\s+up|put\s+on)\s+/i, '')
    .replace(/\b(?:on|in|from|via)\s+youtube\b/gi, '')
    .replace(/\byoutube\s+(?:videos?\s+(?:of|about|for)|search\s+(?:for)?|for)\b/gi, '')
    .replace(/\byoutube\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped || 'trending';
}

function shouldAutoPlayTopYouTubeResult(rawQuery: string, videos: YouTubeVideoOption[]): boolean {
  if (videos.length === 0) return false;
  if (videos.length === 1) return true;

  const qLower = rawQuery.toLowerCase();
  // Explicit user request to play the first/exact official video
  if (/\b(official|first\s+video|exact)\b/.test(qLower)) return true;

  const stopWords = new Set(['the', 'a', 'an', 'of', 'in', 'on', 'to', 'for', 'and', 'with', 'video', 'videos', 'music', 'song', 'full', 'hd', '4k']);
  const queryTokens = qLower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !stopWords.has(w));

  // Need a specific multi-word title (4+ meaningful words) to consider auto-playing directly over showing options
  if (queryTokens.length < 4) return false;

  const scoreTitle = (v: YouTubeVideoOption) => {
    const hay = `${v.title} ${v.channel}`.toLowerCase();
    const matched = queryTokens.filter((tok) => hay.includes(tok)).length;
    return matched / queryTokens.length;
  };

  const topScore = scoreTitle(videos[0]);
  const secondScore = scoreTitle(videos[1]);
  return topScore >= 0.9 && topScore - secondScore >= 0.25;
}

async function handleYouTubeQuery(
  cleanUtterance: string,
  searchQuery: string,
  decision?: DecisionRoutingResult | null
): Promise<OSInterpretationResult> {
  const videos = await searchYouTubeVideos(searchQuery, 6);
  const routePrefix = decision ? `${FREE_TIER_MODELS.decision}:${decision.route}->` : '';

  if (videos.length === 0) {
    return {
      intentType: 'grounded_response',
      spokenReply: '',
      decisionRoute: `${routePrefix}youtube-search-empty`,
      decisionConfidence: decision?.confidence,
      groundedResponse: {
        kind: 'youtube',
        title: searchQuery,
        summary: `No public YouTube videos were returned for "${searchQuery}". Try a more specific title or open YouTube directly.`,
        sources: [
          {
            title: `Search "${searchQuery}" on YouTube`,
            url: `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`,
          },
        ],
      },
    };
  }

  const directPlay = shouldAutoPlayTopYouTubeResult(searchQuery, videos);
  const top = videos[0];

  return {
    intentType: 'grounded_response',
    spokenReply: '',
    decisionRoute: `${routePrefix}youtube-search-${directPlay ? 'direct' : 'options'}`,
    decisionConfidence: decision?.confidence,
    groundedResponse: {
      kind: 'youtube',
      title: directPlay ? top.title : `YouTube: ${searchQuery}`,
      summary: directPlay
        ? `${top.channel}${top.duration ? ` · ${top.duration}` : ''}`
        : `${videos.length} videos found — tap any video to play directly.`,
      youtubeVideoId: directPlay ? top.videoId : undefined,
      youtubeVideos: videos,
      youtubeDirectPlay: directPlay,
      sources: directPlay
        ? [{ title: `${top.title} on YouTube`, url: `https://www.youtube.com/watch?v=${top.videoId}` }]
        : undefined,
    },
  };
}

/**
 * Runs Google Maps Grounding via fast models.generateContent (500 RPD Free Tier).
 * Strictly omits JSON response_format and never combines googleMaps with googleSearch/urlContext.
 */
async function runMapsGroundedQuery(
  cleanUtterance: string,
  req: OSInterpretRequest,
  decision?: DecisionRoutingResult | null
): Promise<OSInterpretationResult> {
  const betaAi = getV1BetaClient();
  const v1Ai = getV1Client();
  const loc = req.osContext.userLocation;
  const hasValidLocation = Boolean(
    loc &&
      typeof loc.latitude === 'number' &&
      typeof loc.longitude === 'number' &&
      Number.isFinite(loc.latitude) &&
      Number.isFinite(loc.longitude)
  );

  const mapsInput = loc
    ? `${cleanUtterance}`
    : `${cleanUtterance} (Default reference area if no location specified: ${req.osContext.homeAddress})`;

  try {
    const genResp = await withTimeout(
      betaAi.models.generateContent({
        model: FREE_TIER_MODELS.primary,
        contents: mapsInput,
        config: {
          systemInstruction:
            'You are Armonía OS local discovery intelligence. Give a crisp, helpful 2-3 sentence summary of the top matching real-world places using Google Maps grounding. Avoid markdown tables or excessive formatting.',
          tools: [{ googleMaps: {} }],
          ...(hasValidLocation && loc
            ? {
                toolConfig: {
                  retrievalConfig: {
                    latLng: {
                      latitude: loc.latitude,
                      longitude: loc.longitude,
                    },
                  },
                },
              }
            : {}),
        },
      }),
      8500,
      'Gemini Google Maps Grounding'
    );

    const { text: extractedText } = extractGenerateContentTextAndWebSources(genResp);
    const places = extractGenerateContentMapsPlaces(genResp);
    const summary = extractedText || 'Here are the closest places found via Google Maps.';

    return {
      intentType: 'grounded_response',
      spokenReply: '',
      decisionRoute: decision
        ? `${FREE_TIER_MODELS.decision}:maps_discovery->${FREE_TIER_MODELS.primary}+google_maps`
        : `${FREE_TIER_MODELS.primary}+google_maps`,
      decisionConfidence: decision?.confidence,
      groundedResponse: {
        kind: 'maps',
        title: cleanUtterance,
        summary,
        places,
      },
    };
  } catch (mapsErr) {
    console.warn('[geminiService] Google Maps grounding unavailable; falling back to Gemini 3.5 Flash-Lite:', mapsErr);
    const status = extractHttpStatus(mapsErr);
    const fallbackNotice =
      status === 429
        ? 'Live Google Maps quota temporarily throttled — answered directly via Gemini 3.5 Flash-Lite.'
        : 'Live Google Maps grounding timed out; answered directly via Gemini 3.5 Flash-Lite.';
    const fallbackInteraction = await createInteractionWithTimeout(
      v1Ai,
      {
        model: FREE_TIER_MODELS.primary,
        system_instruction:
          'You are Armonía OS local discovery intelligence. Give a helpful 2-3 sentence response naming likely real-world areas or types of places to check. Avoid markdown tables.',
        input: mapsInput,
        store: false,
      },
      8000
    );
    const summary = (fallbackInteraction.output_text || '').trim() || 'Unable to look up nearby places right now.';
    return {
      intentType: 'grounded_response',
      spokenReply: '',
      decisionRoute: decision
        ? `${FREE_TIER_MODELS.decision}:maps_discovery->${FREE_TIER_MODELS.primary}:maps-fallback`
        : `${FREE_TIER_MODELS.primary}:maps-fallback`,
      decisionConfidence: decision?.confidence,
      interactionId: fallbackInteraction.id,
      groundedResponse: {
        kind: 'maps',
        title: cleanUtterance,
        summary,
        places: [],
        fallbackNotice,
      },
    };
  }
}

/**
 * Runs Google Search Grounding, URL Context, or YouTube URL playback/summarization via Gemini Interactions API (Free Tier).
 */
async function runWebOrUrlGroundedQuery(
  cleanUtterance: string,
  urls: string[],
  youtubeVideoId: string | null,
  decision?: DecisionRoutingResult | null
): Promise<OSInterpretationResult> {
  const betaAi = getV1BetaClient();
  const ai = getV1Client();

  // Case A: Direct YouTube URL — play immediately unless user explicitly asks to summarize/explain/analyze
  if (youtubeVideoId) {
    const wantsAnalysis = /\b(summariz\w*|explain\w*|analyz\w*|what\s+is|about|key\s+points|takeaways|transcript|notes)\b/i.test(
      cleanUtterance
    );
    const meta = await fetchYouTubeVideoMeta(youtubeVideoId);
    const watchUrl = `https://www.youtube.com/watch?v=${youtubeVideoId}`;

    if (!wantsAnalysis) {
      return {
        intentType: 'grounded_response',
        spokenReply: '',
        decisionRoute: 'youtube-url-direct',
        groundedResponse: {
          kind: 'youtube',
          title: meta.title,
          summary: meta.channel,
          youtubeVideoId,
          youtubeDirectPlay: true,
          sources: [{ title: `${meta.title} on YouTube`, url: watchUrl }],
        },
      };
    }

    // User asked to summarize/analyze a YouTube URL -> use url_context only (never block on google_search)
    try {
      const interaction = await createInteractionWithTimeout(
        betaAi,
        {
          model: FREE_TIER_MODELS.escalation,
          system_instruction:
            'You are Armonía OS video intelligence. Summarize this public YouTube video clearly in 2-4 concise plain sentences. No fluff.',
          input: cleanUtterance,
          tools: [{ type: 'url_context' }],
          store: false,
        },
        5500
      );
      const sources = extractSearchCitations(interaction.steps);
      if (!sources.some((s) => s.url === watchUrl)) {
        sources.unshift({ title: `${meta.title} (${meta.channel})`, url: watchUrl });
      }
      return {
        intentType: 'grounded_response',
        spokenReply: '',
        decisionRoute: `${FREE_TIER_MODELS.escalation}+youtube+url_context`,
        interactionId: interaction.id,
        groundedResponse: {
          kind: 'youtube',
          title: meta.title,
          summary: (interaction.output_text || '').trim() || `${meta.channel} · Ready to watch below.`,
          youtubeVideoId,
          youtubeDirectPlay: true,
          sources,
        },
      };
    } catch {
      return {
        intentType: 'grounded_response',
        spokenReply: '',
        decisionRoute: 'youtube-url-direct-fallback',
        groundedResponse: {
          kind: 'youtube',
          title: meta.title,
          summary: `${meta.channel} · Video loaded directly below.`,
          youtubeVideoId,
          youtubeDirectPlay: true,
          fallbackNotice: 'Live video summary was temporarily unavailable; playing video directly.',
          sources: [{ title: `${meta.title} on YouTube`, url: watchUrl }],
        },
      };
    }
  }

  // Case B: Public Webpage URL Context
  if (urls.length > 0) {
    try {
      const interaction = await createInteractionWithTimeout(
        betaAi,
        {
          model: FREE_TIER_MODELS.escalation,
          system_instruction:
            'You are Armonía OS web reader. Summarize the requested webpage clearly in 2-4 concise plain sentences grounded in the page content. No preamble.',
          input: cleanUtterance,
          tools: [{ type: 'url_context' }],
          store: false,
        },
        5500
      );
      const sources = extractSearchCitations(interaction.steps);
      for (const rawUrl of urls) {
        if (!sources.some((s) => s.url === rawUrl)) {
          sources.unshift({ title: new URL(rawUrl).hostname, url: rawUrl });
        }
      }
      return {
        intentType: 'grounded_response',
        spokenReply: '',
        decisionRoute: `${FREE_TIER_MODELS.escalation}+url_context`,
        interactionId: interaction.id,
        groundedResponse: {
          kind: 'url_context',
          title: cleanUtterance,
          summary: (interaction.output_text || '').trim() || 'Webpage summary ready.',
          sources,
        },
      };
    } catch {
      return {
        intentType: 'grounded_response',
        spokenReply: '',
        decisionRoute: 'url_context-fallback',
        groundedResponse: {
          kind: 'url_context',
          title: cleanUtterance,
          summary: 'Could not fetch live page content automatically (the site may restrict automated readers). Open the source link directly below.',
          fallbackNotice: 'Direct link preserved below.',
          sources: urls.map((u) => ({ title: new URL(u).hostname, url: u })),
        },
      };
    }
  }

  // Case C: Live Google Search Grounding via fast models.generateContent with seamless Gemini Flash-Lite fallback
  try {
    const genResp = await withTimeout(
      betaAi.models.generateContent({
        model: FREE_TIER_MODELS.primary,
        contents: cleanUtterance,
        config: {
          systemInstruction:
            'You are Armonía OS knowledge intelligence. Answer clearly and concisely in 2-4 plain sentences grounded in live web sources. No fluff, no preamble.',
          tools: [{ googleSearch: {} }],
        },
      }),
      8500,
      'Gemini Google Search Grounding'
    );

    const { text: extractedText, sources } = extractGenerateContentTextAndWebSources(genResp);
    const summary = extractedText || 'Grounded answer ready.';

    return {
      intentType: 'grounded_response',
      spokenReply: summary.split(/(?<=[.!?])\s+/).slice(0, 2).join(' '),
      decisionRoute: decision
        ? `${FREE_TIER_MODELS.decision}:${decision.route}->${FREE_TIER_MODELS.primary}+google_search`
        : `${FREE_TIER_MODELS.primary}+google_search`,
      decisionConfidence: decision?.confidence,
      groundedResponse: {
        kind: 'search',
        title: cleanUtterance,
        summary,
        sources,
      },
    };
  } catch (searchErr) {
    console.warn('[geminiService] Google Search grounding unavailable; using direct Gemini knowledge card:', searchErr);
    const status = extractHttpStatus(searchErr);
    const fallbackNotice =
      status === 429
        ? 'Live Google Search quota temporarily throttled — answered directly via Gemini 3.5 Flash-Lite.'
        : 'Live web search timed out; answered directly via Gemini 3.5 Flash-Lite.';
    const fallbackInteraction = await createInteractionWithTimeout(
      ai,
      {
        model: FREE_TIER_MODELS.primary,
        system_instruction:
          'You are Armonía OS knowledge intelligence. Provide a clear, accurate 2-4 sentence answer in plain language. No markdown tables or preamble.',
        input: cleanUtterance,
        store: false,
      },
      8000
    );
    const summary = (fallbackInteraction.output_text || '').trim() || 'Unable to answer right now.';
    return {
      intentType: 'grounded_response',
      spokenReply: summary.split(/(?<=[.!?])\s+/).slice(0, 2).join(' '),
      decisionRoute: decision
        ? `${FREE_TIER_MODELS.decision}:${decision.route}->${FREE_TIER_MODELS.primary}:knowledge-fallback`
        : `${FREE_TIER_MODELS.primary}:knowledge-fallback`,
      decisionConfidence: decision?.confidence,
      interactionId: fallbackInteraction.id,
      groundedResponse: {
        kind: 'search',
        title: cleanUtterance,
        summary,
        fallbackNotice,
        sources: [
          {
            title: `Search "${cleanUtterance}" on Google`,
            url: `https://www.google.com/search?q=${encodeURIComponent(cleanUtterance)}`,
          },
        ],
      },
    };
  }
}

export async function interpretOSCommand(req: OSInterpretRequest): Promise<OSInterpretationResult> {
  const cleanUtterance = req.utterance.replace(/^\s*(armon[ií]a[,:\s]*)/i, '').trim() || req.utterance.trim();

  // Direct URL Context / YouTube URL playback & analysis whenever a public https URL is present
  const detectedUrls = extractUrlsFromText(cleanUtterance);
  if (detectedUrls.length > 0) {
    const ytId = extractYouTubeVideoId(cleanUtterance);
    return await runWebOrUrlGroundedQuery(cleanUtterance, detectedUrls, ytId, null);
  }

  // Stage 1: Real Gemini Decision 2 pre-routing (v1beta Decisions API, zero output tokens)
  let decision: DecisionRoutingResult | null = null;
  try {
    decision = await classifyWithDecision2(cleanUtterance, req);
  } catch (decisionErr) {
    console.warn('[geminiService] Decisions API unavailable for pre-routing; proceeding to Interactions API:', decisionErr);
  }

  // Instant fast-path for OS navigation commands ("exit", "show me running actions", "background", "close all", "categories", "show kernel telemetry", "show my memory vault", "open workspace", "cancel background daemon")
  const directOSNav = tryExtractOSNavigationCommand(cleanUtterance, decision);
  if (directOSNav) {
    return directOSNav;
  }

  // Instant fast-path for Asynchronous Cloud Kernel Research Daemons
  const directDaemon = tryExtractBackgroundDaemonCommand(cleanUtterance, decision);
  if (directDaemon) {
    return directDaemon;
  }

  // Instant fast-path for Gemini Live Voice & Bilingual Interpreter
  const directLive = tryExtractLiveInterpreterCommand(cleanUtterance, decision);
  if (directLive) {
    return directLive;
  }

  // Instant fast-path for Personal Memory Vault (save fact or recall/use memory)
  const directMemory = tryExtractMemoryVaultCommand(cleanUtterance, decision);
  if (directMemory) {
    return directMemory;
  }

  // Instant fast-path for explicit Google Maps driving/directions/open-map commands
  const directMapsNav = tryExtractDirectMapsNavigation(cleanUtterance, req, decision);
  if (directMapsNav) {
    return directMapsNav;
  }

  // Instant fast-path for camera, photo, selfie, video recording, live image translation, and visual lens commands
  const directCamera = tryExtractCameraCommand(cleanUtterance, decision);
  if (directCamera) {
    return directCamera;
  }

  // Explicit YouTube voice/text search ("Play lofi hip hop on YouTube", "Search YouTube for ...")
  const explicitYouTubeQuery = extractYouTubeSearchQuery(cleanUtterance);
  if (explicitYouTubeQuery) {
    return await handleYouTubeQuery(cleanUtterance, explicitYouTubeQuery, decision);
  }

  // If Decision 2 confidently matched a direct setting/foreground/category command with explicit parameters,
  // execute immediately without spending LLM output tokens.
  if (decision) {
    const fastHandled = tryExtractAfterDecision(cleanUtterance, req, decision);
    if (fastHandled) {
      return fastHandled;
    }

    if (decision.route === 'memory_vault' && decision.confidence >= 0.65) {
      return {
        intentType: 'memory_vault',
        spokenReply: '',
        decisionRoute: `${FREE_TIER_MODELS.decision}:memory_vault->query`,
        decisionConfidence: decision.confidence,
        memoryAction: {
          operation: 'query',
          query: cleanUtterance,
        },
      };
    }

    // Natural OS navigation fallback when Decision 2 routes phrasing like "I'm done with this" or "what tasks are open?"
    if (decision.route === 'os_navigation' && decision.confidence >= 0.72) {
      const lowerNav = cleanUtterance.toLowerCase();
      let navDirective: OSNavigationDirective = { action: 'exit_current' };
      if (/\b(running|active|open|recent|switcher|tasks?|actions?)\b/.test(lowerNav) && !/\b(clear|close|end|stop|kill|terminate)\b/.test(lowerNav)) {
        navDirective = { action: 'show_running_actions' };
      } else if (/\b(all|everything|every)\b/.test(lowerNav) && /\b(close|end|stop|clear|kill|terminate|exit)\b/.test(lowerNav)) {
        navDirective = { action: 'clear_all_tasks' };
      } else if (/\b(background|minimize|hide)\b/.test(lowerNav)) {
        navDirective = { action: 'minimize_to_background' };
      } else if (/\b(home\s+screen|launcher|desktop)\b/.test(lowerNav)) {
        navDirective = { action: 'go_home' };
      } else if (/\b(back|previous)\b/.test(lowerNav)) {
        navDirective = { action: 'go_back' };
      } else if (/\b(categor|verb|menu)\b/.test(lowerNav)) {
        navDirective = { action: 'open_categories' };
      } else if (/\b(keyboard|type)\b/.test(lowerNav)) {
        navDirective = { action: 'open_keyboard' };
      } else if (/\b(switch|next|resume)\b/.test(lowerNav)) {
        navDirective = { action: 'switch_task', targetQuery: cleanUtterance };
      }
      return {
        intentType: 'os_navigation',
        spokenReply: '',
        decisionRoute: `${FREE_TIER_MODELS.decision}:os_navigation->${navDirective.action}`,
        decisionConfidence: decision.confidence,
        osNavigation: navDirective,
      };
    }

    // Camera / Vision fallback when Decision 2 routes natural visual queries ("what plant is in front of me?")
    if (decision.route === 'camera_vision' && decision.confidence >= 0.72) {
      const targetLanguage = extractTargetLanguage(cleanUtterance);
      return {
        intentType: 'camera_action',
        spokenReply: '',
        decisionRoute: `${FREE_TIER_MODELS.decision}:camera_vision`,
        decisionConfidence: decision.confidence,
        cameraAction: {
          mode: /\btranslat/i.test(cleanUtterance) ? 'translate' : 'lens',
          facingMode: /\b(selfie|front\s+camera)\b/i.test(cleanUtterance) ? 'user' : 'environment',
          initialPrompt: cleanUtterance,
          ...(targetLanguage ? { targetLanguage } : {}),
        },
      };
    }

    // YouTube media discovery routed by Decision 2 (when user asks for a real-world video/channel not in local demo catalog)
    if (
      decision.route === 'youtube_media' &&
      decision.confidence >= 0.7 &&
      !/\b(blue\s+forest|big\s+buck\s+bunny|cosmos\s+odyssey|sintel)\b/i.test(cleanUtterance)
    ) {
      const cleanedTopic = cleanUtterance
        .replace(/^(?:please\s+)?(?:play|watch|open|find|search(?:\s+for)?|show(?:\s+me)?)\s+/i, '')
        .replace(/\b(?:on|in|from)\s+youtube\b/gi, '')
        .trim();
      return await handleYouTubeQuery(cleanUtterance, cleanedTopic || cleanUtterance, decision);
    }

    // Google Maps Grounding route for local discovery & real-world venue search
    if (decision.route === 'maps_discovery' && decision.confidence >= 0.65) {
      try {
        return await runMapsGroundedQuery(cleanUtterance, req, decision);
      } catch (mapsErr) {
        console.warn('[geminiService] Google Maps grounding unavailable; opening live Google Maps Embed search:', mapsErr);
        const cleanedQuery = cleanUtterance
          .replace(/^(?:find|search(?:\s+for)?|show(?:\s+me)?|locate|where\s+(?:is|are))\s+/i, '')
          .replace(/\b(nearby|near\s+me|around\s+here)\b/gi, '')
          .trim() || cleanUtterance;
        const areaSuffix = req.osContext.userLocation
          ? `${req.osContext.userLocation.latitude},${req.osContext.userLocation.longitude}`
          : req.osContext.homeAddress;
        return {
          intentType: 'direct_service_execution',
          spokenReply: '',
          decisionRoute: `${FREE_TIER_MODELS.decision}:maps_discovery->google-maps-embed-search`,
          decisionConfidence: decision.confidence,
          serviceAction: {
            connectorId: 'google-maps',
            categoryVerb: 'Move',
            surfaceType: 'map',
            openInForeground: true,
            title: cleanedQuery,
            notificationText: `Searching Google Maps for ${cleanedQuery}`,
            destination: `${cleanedQuery} near ${areaSuffix}`,
            mapMode: 'search',
          },
        };
      }
    }

    // Dual-Mode Google Workspace Fabric route (Calendar, Gmail, Tasks, Drive)
    if (decision.route === 'workspace_fabric' && decision.confidence >= 0.65) {
      return {
        intentType: 'workspace_action',
        spokenReply: '',
        decisionRoute: `${FREE_TIER_MODELS.decision}:workspace_fabric`,
        decisionConfidence: decision.confidence,
        workspaceAction: {
          utterance: cleanUtterance,
          openOverlay: true,
        },
      };
    }

    // Asynchronous Cloud Kernel Daemon route
    if (decision.route === 'background_daemon' && decision.confidence >= 0.7) {
      const topic = cleanUtterance
        .replace(
          /^(?:please\s+)?(?:run|start|launch|spawn)\s+(?:a\s+)?(?:background\s+)?(?:research\s+)?daemon\s+(?:on|about|for)?\s*/i,
          ''
        )
        .replace(/\bin\s+(?:the\s+)?background\b/gi, '')
        .trim();
      return {
        intentType: 'daemon_start',
        spokenReply: '',
        decisionRoute: `${FREE_TIER_MODELS.decision}:background_daemon`,
        decisionConfidence: decision.confidence,
        daemonDirective: {
          prompt: cleanUtterance,
          title: (topic || cleanUtterance).slice(0, 68),
        },
      };
    }

    // Invisible OS Quantitative Utility route (Python code_execution + google_search)
    if (decision.route === 'compute_utility' && decision.confidence >= 0.72) {
      const computeResult = await runQuantitativeUtility({
        prompt: cleanUtterance,
        contacts: req.osContext.contacts,
      });
      return {
        intentType: 'compute_utility',
        spokenReply: computeResult.answer.split(/(?<=[.!?])\s+/).slice(0, 2).join(' '),
        decisionRoute: `${FREE_TIER_MODELS.decision}:compute_utility->${computeResult.model}`,
        decisionConfidence: decision.confidence,
        computeResult,
      };
    }

    // Google Search Grounding route for live web facts, weather, news, and Learn queries
    if (decision.route === 'web_grounding' && decision.confidence >= 0.65) {
      return await runWebOrUrlGroundedQuery(cleanUtterance, [], null, decision);
    }
  }

  // Stage 2: Stateful Gemini Interactions API (v1) on gemini-3.5-flash-lite or gemini-helium
  const ai = getV1Client();

  const systemInstruction = `You are the kernel intelligence of Armonía OS, a minimalist verb-driven mobile operating system with zero app icons.
Behavioral laws:
1. SILENT DIRECT EXECUTION: Armonía OS is intuitive and transparent. For ANY direct action (ephemeral_setting, direct_service_execution with a serviceAction, foreground_surface, category_customization, connector_auth, macro_execution), you MUST return spokenReply: "" so the OS executes silently with zero spoken or written confirmation. ONLY return a concise spokenReply when intentType="ambiguous_options" (asking a brief clarifying question alongside the alternatives) OR when the user explicitly asks an informational knowledge question (e.g., under Learn) with no device or service action to perform.
2. COMPREHENSIVE OS SETTINGS CATALOG (intentType="ephemeral_setting", spokenReply: ""):
   - Sound & Focus: "volume" (numericValue 0-100), "mute" (booleanValue), "dnd" (booleanValue), "voice_replies" (booleanValue), "haptics" (booleanValue), "eyes_free_mode" (booleanValue, humanitarian accessibility narrator mode).
   - Display & Canvas: "brightness" (numericValue 20-100), "background_color" (6-digit hex in stringValue like "#0d2238" for dark themes or "#f4f3ef" for light/daylight themes) or "wallpaper_prompt" (mood keywords in stringValue), "night_shift" (booleanValue, warm blue-light filter), "text_scale" (stringValue: "compact"|"standard"|"large"), "high_contrast" (booleanValue), "grayscale" (booleanValue), "reduce_motion" (booleanValue).
   - Battery & Power: "check_battery" (shows live battery state of charge HUD), "show_battery_on_home" (booleanValue true to show / false to hide battery percentage on home screen), "battery_saver" (booleanValue), "keep_screen_awake" (booleanValue).
   - Home & Clock: "clock_format" (stringValue: "24h"|"12h"), "show_seconds" (booleanValue), "show_date" (booleanValue), "show_status_indicators" (booleanValue).
   - Connectivity: "wifi" (booleanValue), "bluetooth" (booleanValue), "airplane_mode" (booleanValue), "mobile_data" (booleanValue), "location_services" (booleanValue).
   - Voice & Input: "speech_pause_ms" (numericValue 1500-4000 ms), "speech_language" (stringValue: "en-US"|"es-ES"|"fr-FR"|"de-DE"|"pt-BR"|"it-IT"), "keyboard_numbers_row" (booleanValue).
   - Utilities & System: "flashlight" (booleanValue), "open_settings_catalog" (when user asks to see, open, or list available settings), "reset_settings" (restore factory defaults).
   Map natural expressions intelligently (e.g. "I'm boarding a plane" -> airplane_mode true; "my eyes hurt at night" -> night_shift true; "what's my battery?" -> check_battery; "show my charge on the home screen" -> show_battery_on_home true; "enable accessibility narrator" -> eyes_free_mode true).
3. BACKGROUND BY DEFAULT & FOREGROUND MAPS: Messaging ("tell my girlfriend I'm coming in 30 minutes") and ride-hailing run in the background (openInForeground: false, spokenReply: "") and surface as notifications, EXCEPT:
   - Explicit driving, directions, or map navigation ("Drive home", "Navigate to ...", "Directions to ..."): use connectorId="google-maps", surfaceType="map", mapMode="directions", openInForeground: true, and spokenReply: "".
   - Watching a film/video ("watch Blue Forest Tales", "watch Big Buck Bunny", "watch Cosmos Odyssey"): pick the user's preferred connected streaming connector ("cinestream"), match the closest item in mediaCatalog (using its exact streamUrl), and set openInForeground: true with spokenReply: "".
   - Explicit foreground requests ("show my ride", "show my map", "show my video"): use intentType="foreground_surface" with targetForegroundQuery set to "ride", "map", or "video" and spokenReply: "".
4. CONTACT AFFINITY: Resolve relationships ("my girlfriend" -> Sofia) from contacts and dispatch silently via preferredConnectorId ("pulsechat") with spokenReply: "".
5. AMBIGUITY & MULTI-TURN FOLLOW-UPS: When a goal is ambiguous or spans distinct modalities ("I want to go home"), return intentType="ambiguous_options" with a brief clarifying question in spokenReply (e.g. "How would you like to head home?") offering Google Maps (openInForeground: true, mapMode: "directions"), RouteFlow Live (openInForeground: true, mapMode: "directions"), and VeloRide (openInForeground: false so rides run in background). When the user follows up on a prior turn with a direct choice (e.g. "Actually make it a ride instead"), resolve it directly using conversation history and dispatch silently (spokenReply: "").
6. UNCONNECTED SERVICES: If invoking a connector with connected=false (e.g. "focusnotes"), return intentType="connector_auth" with targetAuthConnectorId="focusnotes" and spokenReply: "".
7. CUSTOM VERBS: Adding, renaming, or removing verb categories uses intentType="category_customization" with spokenReply: "".
8. COMPOUND INTENT MACRO CHAINS (intentType="macro_execution", spokenReply: ""): When the user requests 2 to 5 distinct actions in a single utterance (for example: "Heading home: dim screen to 40%, turn on Night Shift, text Sofia I'll be there in 25 minutes, and drive home" or "Heading home: dim screen, Night Shift on, and text Sofia my ETA"), return intentType="macro_execution", spokenReply: "", and an ordered macroSteps array (2 to 5 items). Each macroStep must set stepType ("ephemeral_setting", "direct_service_execution", or "category_customization") and populate settingChange, serviceAction, or categoryMutation accordingly. Keep messaging/ride steps openInForeground=false, and set openInForeground=true only if a driving/map or video step is included.`;

  const compactContext = JSON.stringify({
    volume: req.osContext.volume,
    brightness: req.osContext.brightness,
    backgroundColor: req.osContext.backgroundColor,
    dnd: req.osContext.dnd,
    settings: req.osContext.settings,
    battery: req.osContext.battery,
    homeAddress: req.osContext.homeAddress,
    verbs: req.osContext.categories.map((c) => c.verb),
    connectors: req.osContext.connectors.map(({ id, name, verbId, connected, isPreferred }) => ({
      id,
      name,
      verbId,
      connected,
      isPreferred,
    })),
    contacts: req.osContext.contacts,
    activeTasks: req.osContext.activeTasks,
    mediaCatalog: req.osContext.mediaCatalog.map(({ id, title, aliases, streamUrl }) => ({
      id,
      title,
      aliases,
      streamUrl,
    })),
  });

  const decisionHint = decision
    ? `\nDecision Pre-Router Hint: route=${decision.route} (confidence=${decision.confidence.toFixed(2)})`
    : '';

  const buildRequest = (modelId: string, includePreviousId: boolean): Record<string, unknown> => ({
    model: modelId,
    system_instruction: systemInstruction,
    input: `OS Context:\n${compactContext}${decisionHint}\n\nUser Command: "${cleanUtterance}"`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: OS_RESPONSE_SCHEMA,
    },
    ...(modelId === 'gemini-helium' ? { generation_config: { thinking_level: 'minimal' } } : {}),
    ...(includePreviousId && req.previousInteractionId
      ? { previous_interaction_id: req.previousInteractionId }
      : {}),
    store: true,
  });

  // Always prefer fast gemini-3.5-flash-lite first to prevent slow-model timeouts;
  // only escalate to gemini-helium when Decision 2 strongly flags complex reasoning AND flash-lite is fallback.
  const preferredModel = FREE_TIER_MODELS.primary;
  const fallbackModel = FREE_TIER_MODELS.escalation;

  const invokeModel = async (modelId: string): Promise<InteractionResponseLike> => {
    try {
      return await withRetryBackoff(() =>
        createInteractionWithTimeout(ai, buildRequest(modelId, Boolean(req.previousInteractionId)), 12000)
      );
    } catch (err) {
      // If a stale/expired previous_interaction_id causes a 400/404, retry cleanly without chaining.
      const status = extractHttpStatus(err);
      if (req.previousInteractionId && (status === 400 || status === 404)) {
        return await withRetryBackoff(() => createInteractionWithTimeout(ai, buildRequest(modelId, false), 12000));
      }
      throw err;
    }
  };

  let interaction: InteractionResponseLike;
  let usedModel: string = preferredModel;
  try {
    interaction = await invokeModel(preferredModel);
  } catch (primaryErr) {
    console.warn(`[geminiService] Model ${preferredModel} failed, falling back to ${fallbackModel}:`, primaryErr);
    usedModel = fallbackModel;
    interaction = await invokeModel(fallbackModel);
  }

  const parsed = parseJsonCleanly(interaction.output_text || '{}');
  parsed.interactionId = interaction.id;
  parsed.decisionRoute = decision
    ? `${FREE_TIER_MODELS.decision}:${decision.route}->${usedModel}`
    : usedModel;
  if (decision) {
    parsed.decisionConfidence = decision.confidence;
  }

  // Free-Tier Procedural Ambient Canvas for wallpaper/mood requests (zero paid image models)
  if (parsed.intentType === 'ephemeral_setting' && parsed.settingChange) {
    if (parsed.settingChange.setting === 'wallpaper_prompt') {
      const resolved = resolveProceduralAmbientCanvas(parsed.settingChange.stringValue || cleanUtterance);
      parsed.settingChange = {
        setting: 'background_color',
        stringValue: resolved.hex,
      };
      parsed.ambientGradient = resolved.gradient;
    } else if (
      parsed.settingChange.setting === 'background_color' &&
      parsed.settingChange.stringValue &&
      !HEX_COLOR_REGEX.test(parsed.settingChange.stringValue)
    ) {
      const resolved = resolveProceduralAmbientCanvas(parsed.settingChange.stringValue);
      parsed.settingChange.stringValue = resolved.hex;
      parsed.ambientGradient = resolved.gradient;
    }
  }

  return parsed;
}

const TARGET_LANG_PATTERNS: Array<[RegExp, string]> = [
  [/\b(?:to|in|into)\s+(?:english|ingl[eé]s)\b/i, 'English'],
  [/\b(?:to|in|into)\s+(?:spanish|espa[nñ]ol)\b/i, 'Spanish'],
  [/\b(?:to|in|into)\s+(?:french|fran[cç]ais)\b/i, 'French'],
  [/\b(?:to|in|into)\s+(?:german|deutsch)\b/i, 'German'],
  [/\b(?:to|in|into)\s+(?:portuguese|portugu[eê]s)\b/i, 'Portuguese'],
  [/\b(?:to|in|into)\s+(?:italian|italiano)\b/i, 'Italian'],
  [/\b(?:to|in|into)\s+(?:japanese|nihongo)\b/i, 'Japanese'],
];

function extractTargetLanguage(text: string): string | undefined {
  for (const [re, lang] of TARGET_LANG_PATTERNS) {
    if (re.test(text)) return lang;
  }
  return undefined;
}

function tryExtractOSNavigationCommand(
  cleanUtterance: string,
  decision: DecisionRoutingResult | null
): OSInterpretationResult | null {
  const stripped = cleanUtterance.replace(/[.!?]+$/g, '').trim();
  const lower = stripped.toLowerCase();

  // Never hijack device setting toggles (e.g. "exit airplane mode", "stop battery saver", "turn off flashlight")
  if (
    /\b(airplane|flight\s+mode|battery\s+saver|power\s+saving|night\s+shift|dnd|do\s+not\s+disturb|flashlight|torch|wi-?fi|bluetooth|grayscale|high\s+contrast|reduce\s+motion|wake\s+lock|keep\s+screen\s+awake)\b/.test(
      lower
    )
  ) {
    return null;
  }

  const wrap = (osNavigation: OSNavigationDirective): OSInterpretationResult => ({
    intentType: 'os_navigation',
    spokenReply: '',
    decisionRoute: decision
      ? `${FREE_TIER_MODELS.decision}:${decision.route}->os-nav-${osNavigation.action}`
      : `os-nav-${osNavigation.action}`,
    decisionConfidence: decision?.confidence,
    osNavigation,
  });

  // 1. Show running actions / background tasks / task switcher
  if (
    /^(?:please\s+)?(?:(?:show(?:\s+me)?|open|view|list|see|check|what(?:'s|\s+is|\s+are))\s+(?:(?:my|the|all|currently)\s+)?)?(?:running\s+actions?|running\s+tasks?|active\s+tasks?|active\s+actions?|background\s+tasks?|background\s+actions?|open\s+tasks?|open\s+apps?|open\s+actions?|recent\s+tasks?|recents|task\s+switcher|app\s+switcher)\b/.test(
      lower
    ) ||
    /^(?:what(?:'s|\s+is|\s+are)\s+(?:currently\s+)?running(?:\s+right\s+now)?|show\s+what(?:'s|\s+is)\s+running)\b/.test(
      lower
    )
  ) {
    return wrap({ action: 'show_running_actions' });
  }

  // 2. Clear / close / terminate all running actions
  if (
    /^(?:please\s+)?(?:close|end|stop|terminate|kill|clear|exit|dismiss)\s+(?:all|every|everything)(?:\s+(?:running\s+|active\s+|background\s+)?(?:actions?|tasks?|services?|apps?))?$/.test(
      lower
    ) ||
    /^(?:please\s+)?(?:stop|close|end|clear)\s+everything$/.test(lower)
  ) {
    return wrap({ action: 'clear_all_tasks' });
  }

  // 3. Exit / terminate current view or specific running task ("exit", "close map", "stop navigation", "end service")
  const exitTargetMatch = lower.match(
    /^(?:please\s+)?(?:exit|quit|terminate|end|stop|close|cancel|leave|dismiss)(?:\s+(?:the|this|my|current))?\s*(map|maps|navigation|navigating|route|routing|directions|ride|veloride|video|movie|film|stream|playback|camera|settings(?:\s+catalog)?|catalog|categories|results?|youtube|service|task|action|app|view|screen|overlay|window)?$/
  );
  if (exitTargetMatch) {
    const rawTarget = (exitTargetMatch[1] || '').trim();
    const isGenericCurrent =
      !rawTarget ||
      /^(service|task|action|app|view|screen|overlay|window)$/.test(rawTarget);
    return wrap({
      action: 'exit_current',
      ...(isGenericCurrent ? {} : { targetQuery: rawTarget }),
    });
  }

  // 4. Minimize / send to background (keeps running)
  if (
    /^(?:please\s+)?(?:background|minimize|hide(?:\s+this)?|run\s+in(?:\s+the)?\s+background|put(?:\s+this)?\s+in(?:\s+the)?\s+background|send(?:\s+this)?\s+to(?:\s+the)?\s+background|keep\s+(?:this\s+)?in(?:\s+the)?\s+background)$/.test(
      lower
    )
  ) {
    return wrap({ action: 'minimize_to_background' });
  }

  // 5. Return to OS Home Screen (explicitly distinct from "drive home" / "I want to go home")
  if (
    /^(?:please\s+)?(?:(?:go\s+to|return\s+to|back\s+to|show|open)\s+(?:the\s+)?home\s+screen|home\s+screen|desktop|launcher)$/.test(
      lower
    )
  ) {
    return wrap({ action: 'go_home' });
  }

  // 6. Step back cleanly
  if (/^(?:please\s+)?(?:go\s+back|back|previous\s+screen)$/.test(lower)) {
    return wrap({ action: 'go_back' });
  }

  // 7. Open Categories / Verbs menu
  if (
    /^(?:please\s+)?(?:(?:show(?:\s+me)?|open|go\s+to)\s+(?:(?:the|my)\s+)?)?(?:categories|verbs|main\s+menu|actions\s+menu|all\s+categories)$/.test(
      lower
    ) ||
    /^(?:what\s+can\s+i\s+do|show\s+me\s+options)$/.test(lower)
  ) {
    return wrap({ action: 'open_categories' });
  }

  // 8. Open Keyboard directly
  if (
    /^(?:please\s+)?(?:(?:open|show|use)\s+(?:the\s+)?keyboard|type\s+(?:a\s+)?(?:command|intent)|switch\s+to\s+keyboard)$/.test(
      lower
    )
  ) {
    return wrap({ action: 'open_keyboard' });
  }

  // 9. Open Personal Memory Vault
  if (
    /^(?:please\s+)?(?:(?:show(?:\s+me)?|open|view|list)\s+(?:(?:my|the)\s+)?)?(?:memory\s+vault|personal\s+memory(?:\s+vault)?|saved\s+memories|my\s+memories)$/.test(
      lower
    )
  ) {
    return wrap({ action: 'open_memory_vault' });
  }

  // 10. Open Kernel Telemetry Overlay
  if (
    /^(?:please\s+)?(?:(?:show(?:\s+me)?|open|view)\s+(?:(?:the|my)\s+)?)?(?:kernel\s+telemetry|judge\s+telemetry|telemetry|kernel\s+metrics|model\s+telemetry)$/.test(
      lower
    )
  ) {
    return wrap({ action: 'open_telemetry' });
  }

  // 10B. Open Dual-Mode Google Workspace Fabric Overlay
  if (
    /^(?:please\s+)?(?:(?:show(?:\s+me)?|open|view)\s+(?:(?:the|my)\s+)?)?(?:google\s+)?(?:workspace|workspace\s+fabric|agenda|calendar|inbox|mail|my\s+tasks|to-?do\s+list|briefs|drive\s+briefs)$/.test(
      lower
    )
  ) {
    return wrap({ action: 'open_workspace' });
  }

  // 10C. Cancel Active Cloud Kernel Daemon ("cancel background daemon", "stop research daemon")
  if (
    /\b(cancel|stop|abort|kill|terminate|end)\b/.test(lower) &&
    /\b(daemon|background\s+research|cloud\s+daemon|research\s+job)\b/.test(lower)
  ) {
    return wrap({ action: 'cancel_daemon' });
  }

  // 10D. Launch See-and-Speak Live Visual Co-Pilot (Camera Lens or Screen Co-Worker)
  const isScreenCoPilot =
    /\b(share\s+(?:my\s+)?screen|screen\s+co-?worker|screen\s+co-?pilot|look\s+at\s+my\s+screen|see\s+my\s+screen|coach\s+me\s+(?:on|through)\s+(?:my\s+)?screen)\b/.test(
      lower
    );
  const isCameraCoPilot =
    /\b((?:start|open|launch|enable)\s+(?:(?:the|my)\s+)?(?:live\s+)?(?:visual|camera)\s+co-?pilot|live\s+co-?pilot|visual\s+co-?pilot|see\s+what\s+i\s+see|coach\s+me\s+through\s+(?:my\s+)?camera|hands-?free\s+(?:visual|camera)\s+(?:coach|guide|co-?pilot)|look\s+through\s+my\s+camera)\b/.test(
      lower
    );
  if (isScreenCoPilot || isCameraCoPilot) {
    return {
      intentType: 'os_navigation',
      spokenReply: isScreenCoPilot
        ? 'Opening Live Visual Co-Pilot in Screen Co-Worker mode.'
        : 'Opening Live Visual Co-Pilot on Camera Lens.',
      decisionRoute: 'os_navigation',
      decisionConfidence: decision?.confidence ?? 0.99,
      osNavigation: {
        action: 'open_live_copilot',
        preferredSource: isScreenCoPilot ? 'screen' : 'camera',
      },
    };
  }

  // 11. Switch between active running tasks ("switch to map", "next task", "resume video")
  const switchMatch = lower.match(
    /^(?:please\s+)?(?:switch\s+to|go\s+to|resume|return\s+to|back\s+to)\s+(?:the\s+|my\s+)?(map|maps|navigation|ride|veloride|video|movie|stream|message|messages)$/
  );
  if (switchMatch) {
    return wrap({ action: 'switch_task', targetQuery: switchMatch[1] });
  }
  if (/^(?:please\s+)?(?:next\s+task|previous\s+task|switch\s+task|switch\s+app|next\s+action)$/.test(lower)) {
    return wrap({ action: 'switch_task', targetQuery: lower });
  }

  return null;
}

function tryExtractLiveInterpreterCommand(
  cleanUtterance: string,
  decision: DecisionRoutingResult | null
): OSInterpretationResult | null {
  const stripped = cleanUtterance.replace(/[.!?]+$/g, '').trim();
  const lower = stripped.toLowerCase();

  if (
    /\b(live\s+(?:voice\s+)?interpreter|bilingual\s+interpreter|gemini\s+live(?:\s+voice)?|voice\s+interpreter|start\s+interpreter)\b/.test(
      lower
    ) ||
    /\binterpret\s+[a-z]+\s+(?:and|to|into)\s+[a-z]+/.test(lower)
  ) {
    const pairMatch = stripped.match(/interpret\s+([A-Za-z]+)\s+(?:and|to|into)\s+([A-Za-z]+)/i);
    return {
      intentType: 'live_interpreter',
      spokenReply: '',
      decisionRoute: decision
        ? `${FREE_TIER_MODELS.decision}:${decision.route}->live-interpreter`
        : 'live-interpreter',
      decisionConfidence: decision?.confidence,
      liveInterpreter: {
        sourceLanguage: pairMatch?.[1] || 'English',
        targetLanguage: pairMatch?.[2] || 'Spanish',
      },
    };
  }
  return null;
}

function tryExtractMemoryVaultCommand(
  cleanUtterance: string,
  decision: DecisionRoutingResult | null
): OSInterpretationResult | null {
  const stripped = cleanUtterance.replace(/[.!?]+$/g, '').trim();
  const lower = stripped.toLowerCase();
  if (isCompoundMacroUtterance(lower)) return null;

  // Explicit save-to-memory intent
  const saveMatch = stripped.match(
    /^(?:please\s+)?(?:remember(?:\s+that)?|save\s+(?:this\s+)?to\s+(?:my\s+)?memory(?:\s+vault)?(?:\s*:|\s+that)?|store\s+in\s+(?:my\s+)?memory(?:\s*:|\s+that)?|add\s+to\s+(?:my\s+)?memory(?:\s*:|\s+that)?)\s+(.+)$/i
  );
  if (saveMatch) {
    const rawBody = saveMatch[1].trim();
    if (rawBody.length >= 2) {
      const colonIdx = rawBody.indexOf(':');
      const title =
        colonIdx > 1 && colonIdx <= 42
          ? rawBody.slice(0, colonIdx).trim()
          : rawBody.split(/\s+/).slice(0, 5).join(' ').replace(/[,.;:-]+$/, '');
      const content = colonIdx > 1 && colonIdx <= 42 ? rawBody.slice(colonIdx + 1).trim() || rawBody : rawBody;
      return {
        intentType: 'memory_vault',
        spokenReply: '',
        decisionRoute: decision
          ? `${FREE_TIER_MODELS.decision}:memory_vault->save`
          : 'memory_vault->save',
        decisionConfidence: decision?.confidence,
        memoryAction: {
          operation: 'save',
          title: title || 'Saved Memory',
          content,
        },
      };
    }
  }

  // Explicit recall / use saved memory patterns
  if (
    /\b(from\s+my\s+memory|in\s+my\s+memory|memory\s+vault)\b/.test(lower) ||
    /\b(what(?:'s|\s+is)\s+(?:the\s+|my\s+)?(?:wi-?fi\s+(?:password|code|network)|door\s+code|entry\s+(?:code|keypad)|flight\s+(?:gate|seat|number|boarding)|boarding\s+(?:gate|time|pass))|what\s+gate\s+is\s+my\s+flight)\b/.test(
      lower
    )
  ) {
    return {
      intentType: 'memory_vault',
      spokenReply: '',
      decisionRoute: decision
        ? `${FREE_TIER_MODELS.decision}:memory_vault->query`
        : 'memory_vault->query',
      decisionConfidence: decision?.confidence,
      memoryAction: {
        operation: 'query',
        query: stripped,
      },
    };
  }

  return null;
}

function tryExtractCameraCommand(
  cleanUtterance: string,
  decision: DecisionRoutingResult | null
): OSInterpretationResult | null {
  const stripped = cleanUtterance.replace(/[.!?]+$/g, '').trim();
  const lower = stripped.toLowerCase();

  // Never hijack YouTube or movie commands
  if (/\b(youtube|blue\s+forest|cosmos\s+odyssey|sintel|movie|film|stream)\b/.test(lower)) {
    return null;
  }

  const wantsSelfie = /\b(selfie|front\s+camera|front\s+lens|face\s+camera)\b/.test(lower);
  const wantsMain = /\b(main\s+camera|rear\s+camera|back\s+camera)\b/.test(lower);
  const facingMode: CameraFacingMode = wantsSelfie ? 'user' : 'environment';
  const targetLanguage = extractTargetLanguage(stripped);

  const isExplicitCamera =
    /\b(camera|selfie|photo|picture|snapshot|take\s+a\s+pic|record(?:\s+a)?\s+video|take(?:\s+a)?\s+video|shoot(?:\s+a)?\s+video|live\s+translat\w*|camera\s+translat\w*|translate\s+(?:this|text|sign|menu|image|photo|with\s+camera)|scan\s+(?:this|document|receipt|menu|text|qr|code|card)|read\s+(?:this\s+)?(?:sign|text|menu|label|document)|identify\s+this|what\s+is\s+(?:this|in\s+front\s+of\s+me)|look\s+at\s+this)\b/.test(
      lower
    );

  if (!isExplicitCamera) return null;

  let mode: CameraLaunchMode = 'photo';
  let autoCapture = false;
  let initialPrompt: string | undefined;

  if (/\b(live\s+translat\w*|camera\s+translat\w*|translate\s+(?:this|text|sign|menu|image|photo|with\s+camera))\b/.test(lower)) {
    mode = 'translate';
  } else if (/\b(record(?:\s+a)?\s+video|take(?:\s+a)?\s+video|shoot(?:\s+a)?\s+video|video\s+camera|start\s+recording)\b/.test(lower)) {
    mode = 'video';
    autoCapture = /\b(record|start|shoot)\b/.test(lower);
  } else if (/\b(scan\s+(?:this|document|receipt|menu|text|qr|code|card)|read\s+(?:this\s+)?(?:sign|text|menu|label|document)|identify\s+this|what\s+is\s+(?:this|in\s+front\s+of\s+me)|look\s+at\s+this)\b/.test(lower)) {
    mode = 'lens';
    initialPrompt = stripped;
  } else {
    mode = 'photo';
    autoCapture =
      /\b(take\s+(?:a\s+)?(?:photo|picture|pic|selfie)|snap\s+(?:a\s+)?(?:photo|picture|selfie)|capture\s+(?:a\s+)?(?:photo|picture))\b/.test(
        lower
      ) && !wantsMain;
  }

  return {
    intentType: 'camera_action',
    spokenReply: '',
    decisionRoute: decision
      ? `${FREE_TIER_MODELS.decision}:${decision.route}->camera-${mode}`
      : `camera-${mode}`,
    decisionConfidence: decision?.confidence,
    cameraAction: {
      mode,
      facingMode,
      autoCapture,
      ...(initialPrompt ? { initialPrompt } : {}),
      ...(targetLanguage ? { targetLanguage } : {}),
    },
  };
}

const VISION_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    answer: { type: 'string' },
    detectedLanguage: { type: 'string' },
    extractedText: { type: 'string' },
    translatedText: { type: 'string' },
    translations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          original: { type: 'string' },
          translated: { type: 'string' },
        },
        required: ['original', 'translated'],
      },
    },
    detectedLinks: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: ['title', 'answer'],
};

/**
 * Multimodal Camera & Vision Intelligence powered 100% by Free-Tier Gemini 3.5 Flash-Lite (v1 Interactions API).
 * Supports scene Q&A, live text translation, OCR text extraction, object identification, and document/receipt scanning
 * across single photos or multi-keyframe video captures.
 */
export async function analyzeCameraVision(req: VisionAnalysisRequest): Promise<VisionAnalysisResponse> {
  const ai = getV1Client();
  const targetLanguage = (req.targetLanguage || 'English').trim();
  const isMultiFrame = req.frames.length > 1;

  const modeInstructions: Record<VisionAnalysisRequest['mode'], string> = {
    translate: `Detect ALL visible text in the image${isMultiFrame ? 's' : ''}, identify the source language in detectedLanguage, copy the original text in extractedText, translate it accurately and naturally into ${targetLanguage} in translatedText, and list concise original->translated pairs in translations (up to 8 blocks). In answer, give a crisp 1-2 sentence translation summary. If no legible text appears, explain briefly in answer and leave translations empty.`,
    ocr: `Extract ALL legible text accurately preserving line breaks in extractedText. In answer, briefly state what the text is (1 sentence). Include any URLs found in detectedLinks.`,
    scan: `Analyze this document, receipt, menu, flyer, business card, or QR/link screen. Summarize key structured details (dates, totals, names, contact info, or action items) cleanly in answer, preserve raw visible text in extractedText, and list any URLs in detectedLinks.`,
    identify: `Identify the primary subject(s), object, plant, landmark, food, or product shown in the scene. Put a short name in title and give 2-4 crisp, genuinely helpful sentences in answer.`,
    describe: `Describe what is happening in this ${isMultiFrame ? 'video sequence (ordered keyframes from start to end)' : 'captured scene'} clearly and concisely in 2-4 plain sentences.`,
    ask: `Answer the user's question about this ${isMultiFrame ? 'recorded video (ordered keyframes from start to end)' : 'captured scene'} directly, accurately, and concisely in 2-4 plain sentences.${
      req.previousAnswer ? ` Previous context: ${req.previousAnswer.slice(0, 300)}` : ''
    }`,
  };

  const userQuestionText =
    req.mode === 'ask' && req.question?.trim()
      ? `User question: "${req.question.trim()}"`
      : req.mode === 'translate'
        ? `Translate all visible text in this frame into ${targetLanguage}.`
        : `Perform ${req.mode} analysis on the captured ${isMultiFrame ? 'video keyframes' : 'photo'}.`;

  const inputBlocks: Array<Record<string, unknown>> = req.frames.map((frame) => ({
    type: 'image',
    mime_type: frame.mimeType,
    data: frame.imageBase64,
  }));
  inputBlocks.push({ type: 'text', text: userQuestionText });

  const interaction = await withRetryBackoff(() =>
    createInteractionWithTimeout(
      ai,
      {
        model: FREE_TIER_MODELS.primary,
        system_instruction: `You are Armonía OS Vision Intelligence. Be accurate, concise, and practical. Never fabricate unseen text or details. ${modeInstructions[req.mode]}`,
        input: inputBlocks,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: VISION_RESPONSE_SCHEMA,
        },
        store: false,
      },
      14000
    )
  );

  const raw = (interaction.output_text || '{}')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed = JSON.parse(raw || '{}') as Partial<VisionAnalysisResponse>;
  const safeLinks = Array.isArray(parsed.detectedLinks)
    ? parsed.detectedLinks
        .map((u) => sanitizeExternalUrl(String(u)))
        .filter((u): u is string => Boolean(u))
        .slice(0, 6)
    : undefined;

  return {
    mode: req.mode,
    title: (parsed.title || (req.mode === 'translate' ? `Translated to ${targetLanguage}` : 'Vision Result')).trim(),
    answer: (parsed.answer || parsed.translatedText || parsed.extractedText || 'Analysis complete.').trim(),
    detectedLanguage: parsed.detectedLanguage?.trim() || undefined,
    targetLanguage: req.mode === 'translate' ? targetLanguage : undefined,
    extractedText: parsed.extractedText?.trim() || undefined,
    translatedText: parsed.translatedText?.trim() || undefined,
    translations: Array.isArray(parsed.translations)
      ? parsed.translations
          .filter((t) => t && typeof t.original === 'string' && typeof t.translated === 'string')
          .slice(0, 8)
      : undefined,
    detectedLinks: safeLinks?.length ? safeLinks : undefined,
    model: FREE_TIER_MODELS.primary,
  };
}

/**
 * Server-side speech-to-text using gemini-transcribe-1 on the dedicated v1beta audio client.
 * Uses clean audio-only input with transcription_config custom_vocabulary and falls back to plain audio-only input if rejected.
 */
export async function transcribeAudioBase64(audioBase64: string, mimeType = 'audio/webm'): Promise<string> {
  const audioAi = getAudioClient();
  const audioInput = [
    {
      type: 'audio',
      data: audioBase64,
      mime_type: mimeType,
    },
  ];

  try {
    const interaction = await withRetryBackoff(() =>
      createInteractionWithTimeout(
        audioAi,
        {
          model: FREE_TIER_MODELS.transcribe,
          input: audioInput,
          generation_config: {
            transcription_config: {
              custom_vocabulary: ['Armonía', 'VeloRide', 'RouteFlow', 'PulseChat', 'FocusNotes', 'CineStream'],
            },
          },
          store: false,
        },
        12000
      )
    );
    return (interaction.output_text || '').trim();
  } catch (err) {
    console.warn('[geminiService] Transcribe 1 with transcription_config failed; retrying with plain audio-only input:', err);
    const fallbackInteraction = await withRetryBackoff(() =>
      createInteractionWithTimeout(
        audioAi,
        {
          model: FREE_TIER_MODELS.transcribe,
          input: audioInput,
          store: false,
        },
        12000
      )
    );
    return (fallbackInteraction.output_text || '').trim();
  }
}

/**
 * Server-side brief voice synthesis using gemini-3.8-flash-lite-tts on the dedicated v1beta audio client.
 * Returns a complete base64 WAV clip (audio/wav, 24kHz mono 16-bit) ready for direct browser playback.
 */
export async function synthesizeBriefSpeech(text: string): Promise<{ audioBase64?: string; mimeType?: string }> {
  const cleaned = text.trim();
  if (!cleaned) return {};

  const audioAi = getAudioClient();
  const interaction = await withRetryBackoff(() =>
    createInteractionWithTimeout(
      audioAi,
      {
        model: FREE_TIER_MODELS.tts,
        input: [
          {
            type: 'text',
            text: cleaned,
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Calm, crisp, minimalist voice assistant',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
              voice: 'Zephyr',
            },
          ],
        },
        store: false,
      },
      9000
    )
  );

  if (interaction.output_audio?.data) {
    return {
      audioBase64: interaction.output_audio.data,
      mimeType: interaction.output_audio.mime_type || 'audio/wav',
    };
  }
  return {};
}

// Lazy in-memory cache of Gemini Embedding 2 vectors for the 29 OS Settings Catalog entries
let cachedCatalogEmbeddings: Array<{ key: OSSettingKey; values: number[] }> | null = null;

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

/**
 * Semantic Settings Catalog Search powered by Gemini Embedding 2 (gemini-embedding-2, Free Tier).
 * Computes catalog vectors once in a single batched embedContent call and ranks natural-language queries by cosine similarity.
 */
export async function semanticSearchSettings(query: string): Promise<SemanticSettingMatch[]> {
  const cleaned = query.trim();
  if (!cleaned) return [];

  const cacheKey = cleaned.toLowerCase().replace(/\s+/g, ' ');
  const cachedMatches = semanticSettingsCache.get(cacheKey);
  if (cachedMatches) {
    return cachedMatches;
  }

  const ai = getV1Client();

  if (!cachedCatalogEmbeddings) {
    const catalogTexts = OS_SETTINGS_CATALOG.map(
      (entry) => `${entry.label}: ${entry.description}. Voice examples: ${entry.exampleCommands.join('; ')}`
    );
    const batchRes = await withRetryBackoff(() =>
      withTimeout(
        ai.models.embedContent({
          model: FREE_TIER_MODELS.embedding,
          contents: catalogTexts.map((text) => ({ parts: [{ text }] })),
          config: { taskType: 'RETRIEVAL_DOCUMENT' },
        }),
        9000,
        'Gemini Embedding 2 Catalog'
      )
    );
    const vectors = batchRes.embeddings ?? [];
    if (vectors.length === OS_SETTINGS_CATALOG.length) {
      cachedCatalogEmbeddings = OS_SETTINGS_CATALOG.map((entry, idx) => ({
        key: entry.key,
        values: vectors[idx]?.values ?? [],
      }));
    } else {
      return [];
    }
  }

  const queryRes = await withRetryBackoff(() =>
    withTimeout(
      ai.models.embedContent({
        model: FREE_TIER_MODELS.embedding,
        contents: cleaned,
        config: { taskType: 'RETRIEVAL_QUERY' },
      }),
      7000,
      'Gemini Embedding 2 Query'
    )
  );
  const queryVec = queryRes.embeddings?.[0]?.values ?? [];
  if (queryVec.length === 0) return [];

  const ranked = cachedCatalogEmbeddings
    .map((item) => ({
      settingKey: item.key,
      score: Number(cosineSimilarity(queryVec, item.values).toFixed(4)),
    }))
    .sort((a, b) => b.score - a.score);

  const aboveThreshold = ranked.filter((item) => item.score >= 0.45).slice(0, 6);
  const matches = aboveThreshold.length > 0 ? aboveThreshold : ranked.slice(0, 4);
  if (matches.length > 0) {
    semanticSettingsCache.set(cacheKey, matches);
  }
  return matches;
}

const MEMORY_QUERY_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    matchedItemIds: {
      type: 'array',
      items: { type: 'string' },
    },
    suggestedServiceAction: SERVICE_ACTION_SCHEMA,
  },
  required: ['answer', 'matchedItemIds'],
};

function lexicalRankMemoryItems(query: string, items: MemoryVaultItem[]): MemoryVaultItem[] {
  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  const scored = items.map((item) => {
    const hay = `${item.title} ${item.content}`.toLowerCase();
    let hits = 0;
    for (const tok of tokens) {
      if (hay.includes(tok)) hits++;
    }
    return { item, score: hits };
  });
  scored.sort((a, b) => b.score - a.score || b.item.createdAt - a.item.createdAt);
  return scored.slice(0, 4).map((s) => s.item);
}

/**
 * Personal Memory Vault Semantic Recall & Synthesis.
 * Ranks saved memories with Gemini Embedding 2 (or fast lexical fallback when <= 3 items),
 * then synthesizes a grounded 1-2 sentence answer (+ optional message dispatch action) via Gemini 3.5 Flash-Lite.
 */
export async function queryMemoryVault(req: MemoryQueryRequest): Promise<MemoryQueryResponse> {
  const query = req.query.trim();
  const items = Array.isArray(req.items) ? req.items.slice(0, 50) : [];
  if (items.length === 0) {
    return {
      answer: 'Your Personal Memory Vault is currently empty. Save a note by voice or from the camera.',
      matchedItemIds: [],
      model: FREE_TIER_MODELS.primary,
    };
  }

  const ai = getV1Client();
  let topItems: MemoryVaultItem[] = items;

  if (items.length <= 3) {
    topItems = lexicalRankMemoryItems(query, items);
  } else {
    try {
      const docTexts = items.map((it) => `${it.title}: ${it.content}`);
      const [docRes, queryRes] = await Promise.all([
        withRetryBackoff(() =>
          withTimeout(
            ai.models.embedContent({
              model: FREE_TIER_MODELS.embedding,
              contents: docTexts.map((text) => ({ parts: [{ text }] })),
              config: { taskType: 'RETRIEVAL_DOCUMENT' },
            }),
            8000,
            'Gemini Embedding 2 Memory Docs'
          )
        ),
        withRetryBackoff(() =>
          withTimeout(
            ai.models.embedContent({
              model: FREE_TIER_MODELS.embedding,
              contents: query,
              config: { taskType: 'RETRIEVAL_QUERY' },
            }),
            6000,
            'Gemini Embedding 2 Memory Query'
          )
        ),
      ]);
      const queryVec = queryRes.embeddings?.[0]?.values ?? [];
      const docVecs = docRes.embeddings ?? [];
      if (queryVec.length > 0 && docVecs.length === items.length) {
        topItems = items
          .map((item, idx) => ({
            item,
            score: cosineSimilarity(queryVec, docVecs[idx]?.values ?? []),
          }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 4)
          .map((r) => r.item);
      } else {
        topItems = lexicalRankMemoryItems(query, items);
      }
    } catch {
      topItems = lexicalRankMemoryItems(query, items);
    }
  }

  const contactsBlock = Array.isArray(req.contacts) && req.contacts.length > 0
    ? JSON.stringify(req.contacts.map(({ name, relation, preferredConnectorId, handle }) => ({ name, relation, preferredConnectorId, handle })))
    : '[]';

  const interaction = await withRetryBackoff(() =>
    createInteractionWithTimeout(
      ai,
      {
        model: FREE_TIER_MODELS.primary,
        system_instruction:
          'You are Armonía OS Personal Memory Vault intelligence. Answer the user query in 1-2 crisp, accurate plain sentences grounded ONLY in the provided memory items. Put the matching item IDs in matchedItemIds. If the user explicitly asks to text, message, or send the recalled detail to a contact (using the provided contacts list), populate suggestedServiceAction with surfaceType="message", categoryVerb="Connect", openInForeground=false, connectorId from the contact preferredConnectorId (or "directsms"), recipientName, messageBody containing the recalled fact, title, and notificationText. Otherwise omit suggestedServiceAction.',
        input: `Saved Memories:\n${JSON.stringify(
          topItems.map(({ id, title, content, source }) => ({ id, title, content, source }))
        )}\nContacts:\n${contactsBlock}\n\nUser Query: "${query}"`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: MEMORY_QUERY_SCHEMA,
        },
        generation_config: { thinking_level: 'minimal' },
        store: false,
      },
      10000
    )
  );

  const raw = (interaction.output_text || '{}')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsed = JSON.parse(raw || '{}') as Partial<MemoryQueryResponse>;

  return {
    answer: (parsed.answer || 'No matching details found in your Memory Vault.').trim(),
    matchedItemIds: Array.isArray(parsed.matchedItemIds)
      ? parsed.matchedItemIds.map(String)
      : topItems.slice(0, 1).map((i) => i.id),
    ...(parsed.suggestedServiceAction ? { suggestedServiceAction: parsed.suggestedServiceAction } : {}),
    model: items.length > 3 ? `${FREE_TIER_MODELS.embedding}+${FREE_TIER_MODELS.primary}` : FREE_TIER_MODELS.primary,
  };
}

/**
 * Mints a single-use, short-lived server-side Ephemeral Token on v1beta for direct browser WebSocket
 * connection to Gemini Live (gemini-live-1). Never exposes GEMINI_API_KEY to the browser.
 */
export async function mintLiveEphemeralToken(): Promise<{ token: string; model: string }> {
  const v1betaClient = getAudioClient();
  const authTokensApi = (
    v1betaClient as unknown as {
      authTokens?: {
        create: (opts: Record<string, unknown>) => Promise<{ name?: string }>;
      };
    }
  ).authTokens;

  if (!authTokensApi || typeof authTokensApi.create !== 'function') {
    throw new Error('Gemini Live ephemeral token API is unavailable in this SDK version.');
  }

  const token = await withTimeout(
    authTokensApi.create({
      config: {
        uses: 1,
        expireTime: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(Date.now() + 60 * 1000).toISOString(),
        liveConnectConstraints: {
          model: FREE_TIER_MODELS.live,
          config: {
            sessionResumption: {},
            responseModalities: ['AUDIO'],
          },
        },
      },
    }),
    8000,
    'Gemini Live Ephemeral Token'
  );

  if (!token?.name) {
    throw new Error('Failed to mint Gemini Live ephemeral token.');
  }

  return {
    token: token.name,
    model: FREE_TIER_MODELS.live,
  };
}

/**
 * Mints a single-use, short-lived server-side v1beta Ephemeral Token for See-and-Speak
 * Live Visual Co-Pilot (1-FPS JPEG camera/screen stream + 16 kHz duplex voice on gemini-live-1,
 * alongside the registered gemini-live-duplex-1 capability metadata). Never exposes GEMINI_API_KEY.
 */
export async function mintLiveCoPilotSession(
  preferredMode: LiveCoPilotMode = 'multimodal_live'
): Promise<LiveCoPilotTokenResponse> {
  const v1betaClient = getAudioClient();
  const authTokensApi = (
    v1betaClient as unknown as {
      authTokens?: {
        create: (opts: Record<string, unknown>) => Promise<{ name?: string }>;
      };
    }
  ).authTokens;

  if (!authTokensApi || typeof authTokensApi.create !== 'function') {
    throw new Error('Gemini Live Co-Pilot ephemeral token API is unavailable in this SDK version.');
  }

  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(Date.now() + 90 * 1000).toISOString();

  const token = await withTimeout(
    authTokensApi.create({
      config: {
        uses: 1,
        expireTime: expiresAt,
        newSessionExpireTime,
        liveConnectConstraints: {
          model: FREE_TIER_MODELS.live,
          config: {
            sessionResumption: {},
            responseModalities: ['AUDIO'],
          },
        },
      },
    }),
    8000,
    'Gemini Live Visual Co-Pilot Ephemeral Token'
  );

  if (!token?.name) {
    throw new Error('Failed to mint Gemini Live Co-Pilot ephemeral token.');
  }

  return {
    token: token.name,
    expiresAt,
    activeStreamModel: FREE_TIER_MODELS.live,
    duplexModel: FREE_TIER_MODELS.liveDuplex,
    preferredMode,
    systemInstructionPresets: {
      camera:
        'You are Armonía OS Live Visual Co-Pilot viewing a 1-FPS live camera stream while speaking with the user. Give calm, direct, step-by-step hands-free coaching in 1-2 short spoken sentences. Point out exact physical landmarks, labels, wiring, buttons, ingredients, or homework steps you actually see. Stop immediately when interrupted.',
      screen:
        'You are Armonía OS Screen Co-Worker viewing a 1-FPS live desktop screen share while speaking with the user. Give concise, actionable spoken guidance in 1-2 short sentences about the UI, document, chart, or code visible on screen. Reference exact buttons, lines, or values you observe without rambling.',
      accessibility:
        'You are Armonía OS low-vision Live Visual Co-Pilot viewing a 1-FPS live camera stream. Briefly describe obstacles, doorways, steps, signage, labels, and spatial orientation in 1-2 calm, precise spoken sentences so the user can navigate safely hands-free.',
    },
  };
}

interface ProactiveDecisionResponseLike {
  answers?: {
    should_suggest?: DecisionNoulAnswer;
    routine_choice?: DecisionChoiceAnswer;
  };
}

/**
 * Zero-output-token situational routine evaluator powered by gemini-decision-2 (v1beta Decisions API).
 * Runs two parallel rubric questions (`should_suggest` noul + `routine_choice` choice) to decide
 * whether to display a whisper-quiet 1-line proactive routine on the home screen.
 */
export async function evaluateProactiveRoutine(
  req: ProactiveRoutineRequest
): Promise<ProactiveRoutineResponse> {
  const decisionsAi = getDecisionsClient();
  const decisionsApi = (decisionsAi as unknown as {
    decisions: { create: (payload: Record<string, unknown>) => Promise<ProactiveDecisionResponseLike> };
  }).decisions;

  const summaryText = `Device context: battery=${req.batteryLevel}%, charging=${req.charging}, localHour=${req.localHour}, nightShift=${req.nightShift}, batterySaver=${req.batterySaver}, activeTaskCount=${req.activeTaskCount}.`;

  const result = await withRetryBackoff(() =>
    withTimeout(
      decisionsApi.create({
        model: FREE_TIER_MODELS.decision,
        input: [{ type: 'text', text: summaryText }],
        questions: {
          should_suggest: {
            type: 'noul',
            instructions:
              'Should Armonía OS quietly surface a 1-line proactive routine whisper right now based on clear situational value without annoying the user?',
            criteria: {
              true_description:
                'Battery is <= 25% and not charging (and batterySaver is off), OR it is evening/night (localHour >= 20 or <= 5) with nightShift off, OR activeTaskCount > 0 when returning home.',
              false_description:
                'Battery is healthy, settings already match time of day, and no urgent situational routine applies.',
            },
          },
          routine_choice: {
            type: 'choice',
            instructions: 'Which proactive situational routine is most relevant for this device context?',
            criteria: {
              low_battery_commute:
                'Battery is low (<= 25%) and not charging, with batterySaver currently off.',
              evening_eye_comfort:
                'It is late evening or night (hour >= 20 or <= 5) and Night Shift is currently off.',
              resume_active_ride:
                'There is at least one active background task running that the user can inspect or resume.',
            },
          },
        },
      }),
      3500,
      'Gemini Decisions Proactive Routine'
    )
  );

  const suggestAnswer = result.answers?.should_suggest;
  const choiceAnswer = result.answers?.routine_choice;
  const score = suggestAnswer?.type === 'noul' ? suggestAnswer.noul : 0;
  const suggestConfidence = suggestAnswer?.type === 'noul' ? suggestAnswer.confidence : 0;
  const confidence = Number(Math.max(score, suggestConfidence).toFixed(4));

  const chosen = choiceAnswer?.type === 'choice' ? (choiceAnswer.choice as ProactiveRoutineId) : undefined;

  const routineSpecs: Record<
    ProactiveRoutineId,
    { eligible: boolean; label: string; macroSteps: MacroStep[] }
  > = {
    low_battery_commute: {
      eligible: !req.charging && req.batteryLevel <= 25 && !req.batterySaver,
      label: 'Low battery · dim screen & Battery Saver',
      macroSteps: [
        { stepType: 'ephemeral_setting', settingChange: { setting: 'brightness', numericValue: 45 } },
        { stepType: 'ephemeral_setting', settingChange: { setting: 'battery_saver', booleanValue: true } },
      ],
    },
    evening_eye_comfort: {
      eligible: (req.localHour >= 20 || req.localHour <= 5) && !req.nightShift,
      label: 'Evening comfort · Night Shift & softer display',
      macroSteps: [
        { stepType: 'ephemeral_setting', settingChange: { setting: 'night_shift', booleanValue: true } },
        { stepType: 'ephemeral_setting', settingChange: { setting: 'brightness', numericValue: 65 } },
      ],
    },
    resume_active_ride: {
      eligible: req.activeTaskCount > 0,
      label: 'Active task running · open task switcher',
      macroSteps: [],
    },
  };

  const spec = chosen && routineSpecs[chosen] ? routineSpecs[chosen] : undefined;
  const shouldSuggest = Boolean(
    spec?.eligible &&
      suggestAnswer?.type === 'noul' &&
      suggestAnswer.noul >= 0.82 &&
      suggestAnswer.confidence >= 0.78
  );

  return {
    shouldSuggest,
    score,
    confidence,
    ...(shouldSuggest && chosen && spec
      ? {
          routineId: chosen,
          label: spec.label,
          macroSteps: spec.macroSteps,
        }
      : {}),
    model: FREE_TIER_MODELS.decision,
  };
}

function extractCodeExecutionArtifacts(steps?: InteractionStepLike[]): {
  executedPython?: string;
  executionOutput?: string;
  combinedModelText: string;
} {
  const codeChunks: string[] = [];
  const stdoutChunks: string[] = [];
  const modelTextChunks: string[] = [];

  for (const step of steps ?? []) {
    if (step.type === 'code_execution_call') {
      const code = step.arguments?.code ?? step.code;
      if (typeof code === 'string' && code.trim()) {
        codeChunks.push(code.trim());
      }
    } else if (step.type === 'code_execution_result') {
      if (typeof step.result === 'string' && step.result.trim()) {
        stdoutChunks.push(step.result.trim());
      } else if (Array.isArray(step.result)) {
        for (const item of step.result) {
          if (item && typeof item.text === 'string' && item.text.trim()) {
            stdoutChunks.push(item.text.trim());
          }
        }
      }
    } else if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
          modelTextChunks.push(block.text.trim());
        }
      }
    }
  }

  return {
    executedPython: codeChunks.length ? codeChunks.join('\n\n') : undefined,
    executionOutput: stdoutChunks.length ? stdoutChunks.join('\n').slice(0, 3000) : undefined,
    combinedModelText: modelTextChunks.join('\n\n').trim(),
  };
}

function extractTrailingJsonObject(text: string): Record<string, unknown> | null {
  const fencedMatches = Array.from(text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi));
  for (let i = fencedMatches.length - 1; i >= 0; i--) {
    const candidate = fencedMatches[i]?.[1]?.trim();
    if (!candidate) continue;
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try earlier block
    }
  }

  const lastClose = text.lastIndexOf('}');
  if (lastClose === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let idx = lastClose; idx >= 0; idx--) {
    const ch = text[idx];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '}') {
      depth += 1;
    } else if (ch === '{') {
      depth -= 1;
      if (depth === 0) {
        const snippet = text.slice(idx, lastClose + 1);
        try {
          const parsed = JSON.parse(snippet) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed as Record<string, unknown>;
          }
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function sanitizeComputeServiceAction(
  raw: unknown,
  contacts?: ContactAffinity[]
): ServiceExecutionDirective | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const recipientName =
    typeof obj.recipientName === 'string' && obj.recipientName.trim()
      ? obj.recipientName.trim().slice(0, 60)
      : undefined;
  const messageBody =
    typeof obj.messageBody === 'string' && obj.messageBody.trim()
      ? obj.messageBody.trim().slice(0, 260)
      : undefined;
  const title =
    typeof obj.title === 'string' && obj.title.trim()
      ? obj.title.trim().slice(0, 80)
      : recipientName
        ? `Message ${recipientName}`
        : undefined;

  if (!title) return undefined;

  const matchedContact = recipientName
    ? contacts?.find(
        (c) =>
          c.name.toLowerCase().includes(recipientName.toLowerCase()) ||
          c.relation.toLowerCase().includes(recipientName.toLowerCase())
      )
    : undefined;

  const connectorId =
    typeof obj.connectorId === 'string' && obj.connectorId.trim()
      ? obj.connectorId.trim().slice(0, 40)
      : matchedContact?.preferredConnectorId || 'whatsapp';

  const surfaceTypeRaw = typeof obj.surfaceType === 'string' ? obj.surfaceType : 'message';
  const surfaceType: ServiceExecutionDirective['surfaceType'] =
    surfaceTypeRaw === 'map' ||
    surfaceTypeRaw === 'ride' ||
    surfaceTypeRaw === 'video' ||
    surfaceTypeRaw === 'generic'
      ? surfaceTypeRaw
      : 'message';

  const categoryVerb =
    typeof obj.categoryVerb === 'string' && obj.categoryVerb.trim()
      ? obj.categoryVerb.trim().slice(0, 24)
      : 'Connect';

  const notificationText =
    typeof obj.notificationText === 'string' && obj.notificationText.trim()
      ? obj.notificationText.trim().slice(0, 140)
      : recipientName
        ? `Sent to ${matchedContact?.name || recipientName}`
        : title;

  return {
    connectorId,
    categoryVerb,
    surfaceType,
    openInForeground: Boolean(obj.openInForeground),
    title,
    notificationText,
    ...(matchedContact?.name || recipientName
      ? { recipientName: matchedContact?.name || recipientName }
      : {}),
    ...(messageBody ? { messageBody } : {}),
  };
}

function buildComputeResponseFromOutput(
  rawText: string,
  fallbackPrompt: string,
  modelLabel: string,
  artifacts: { executedPython?: string; executionOutput?: string },
  sources: GroundedSourceLink[],
  contacts?: ContactAffinity[]
): ComputeUtilityResponse {
  const parsed = extractTrailingJsonObject(rawText);

  const fallbackTitle =
    fallbackPrompt.length > 64 ? `${fallbackPrompt.slice(0, 61).trim()}...` : fallbackPrompt;

  const strippedProse = rawText
    .replace(/```(?:json)?[\s\S]*?```/gi, '')
    .trim();

  const title =
    parsed && typeof parsed.title === 'string' && parsed.title.trim()
      ? parsed.title.trim().slice(0, 100)
      : fallbackTitle || 'Quantitative Result';

  const answer =
    parsed && typeof parsed.answer === 'string' && parsed.answer.trim()
      ? parsed.answer.trim().slice(0, 900)
      : strippedProse.slice(0, 900) ||
        artifacts.executionOutput?.split('\n').slice(0, 3).join(' ') ||
        'Calculation completed.';

  let lineItems: ComputeLineItem[] | undefined;
  if (parsed && Array.isArray(parsed.lineItems)) {
    const cleaned = parsed.lineItems
      .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
      .map((it) => ({
        label: typeof it.label === 'string' ? it.label.trim().slice(0, 80) : '',
        amount:
          typeof it.amount === 'string'
            ? it.amount.trim().slice(0, 40)
            : typeof it.amount === 'number' && Number.isFinite(it.amount)
              ? String(it.amount)
              : '',
        ...(typeof it.assignee === 'string' && it.assignee.trim()
          ? { assignee: it.assignee.trim().slice(0, 40) }
          : {}),
      }))
      .filter((it) => it.label && it.amount)
      .slice(0, 16);
    if (cleaned.length > 0) {
      lineItems = cleaned;
    }
  }

  let plotSeries: ComputePlotPoint[] | undefined;
  if (parsed && Array.isArray(parsed.plotSeries)) {
    const cleanedPlot = parsed.plotSeries
      .filter((pt): pt is Record<string, unknown> => Boolean(pt && typeof pt === 'object'))
      .map((pt) => ({
        label: typeof pt.label === 'string' ? pt.label.trim().slice(0, 36) : '',
        value: typeof pt.value === 'number' ? pt.value : Number(pt.value),
      }))
      .filter((pt) => pt.label && Number.isFinite(pt.value))
      .slice(0, 8);
    if (cleanedPlot.length >= 2) {
      plotSeries = cleanedPlot;
    }
  }

  const plotTitle =
    plotSeries && parsed && typeof parsed.plotTitle === 'string' && parsed.plotTitle.trim()
      ? parsed.plotTitle.trim().slice(0, 80)
      : undefined;
  const plotUnit =
    plotSeries && parsed && typeof parsed.plotUnit === 'string' && parsed.plotUnit.trim()
      ? parsed.plotUnit.trim().slice(0, 24)
      : undefined;

  const suggestedServiceAction = sanitizeComputeServiceAction(
    parsed?.suggestedServiceAction,
    contacts
  );

  return {
    title,
    answer,
    ...(artifacts.executedPython ? { executedPython: artifacts.executedPython } : {}),
    ...(artifacts.executionOutput ? { executionOutput: artifacts.executionOutput } : {}),
    ...(lineItems ? { lineItems } : {}),
    ...(plotTitle ? { plotTitle } : {}),
    ...(plotUnit ? { plotUnit } : {}),
    ...(plotSeries ? { plotSeries } : {}),
    ...(suggestedServiceAction ? { suggestedServiceAction } : {}),
    ...(sources.length ? { sources } : {}),
    model: modelLabel,
  };
}

/**
 * Invisible OS Quantitative Utility powered by Gemini Interactions API
 * built-in Python `code_execution` + `google_search` (100% Free Tier).
 * Supports text-only math/FX/splits/plotting and multimodal receipt/document frames.
 */
export async function runQuantitativeUtility(params: {
  prompt: string;
  frames?: VisionFrameInput[];
  contacts?: ContactAffinity[];
}): Promise<ComputeUtilityResponse> {
  const cleanPrompt = params.prompt.trim().slice(0, 800);
  const frames = (params.frames ?? []).slice(0, 3);
  const contactsFingerprint = (params.contacts ?? [])
    .slice(0, 8)
    .map((c) => `${c.name}:${c.preferredConnectorId}`)
    .sort()
    .join('|');
  const cacheKey =
    frames.length === 0
      ? `${cleanPrompt.toLowerCase().replace(/\s+/g, ' ')}::${contactsFingerprint}`
      : null;

  if (cacheKey) {
    const cachedResult = quantitativeComputeCache.get(cacheKey);
    if (cachedResult) {
      return cachedResult;
    }
  }

  const contactsHint = params.contacts?.length
    ? `\nKnown user contacts (only propose suggestedServiceAction if messaging/sharing a split or result to a contact naturally applies): ${params.contacts
        .slice(0, 8)
        .map((c) => `${c.name} (${c.relation}, via ${c.preferredConnectorId})`)
        .join('; ')}.`
    : '';

  const systemInstruction = `You are the Armonía OS Invisible Quantitative Utility.
ALWAYS execute Python via the code_execution tool to compute and verify exact numbers, tax/tip/split totals, unit or currency conversions, loan/compound schedules, timezone overlaps, or chart series. Use google_search if live exchange rates or real-world figures are needed.
When images (such as receipts, invoices, menus, or financial tables) are attached, carefully read every line item and number from the image, then verify sums, tax, tip, and splits in Python.
Print concise verified numbers in Python stdout.

At the very end of your response, output ONE fenced \`\`\`json ... \`\`\` block matching this schema:
{
  "title": "Short 2-6 word heading",
  "answer": "Crisp 1-2 sentence verified quantitative summary with exact formatted numbers.",
  "lineItems": [{ "label": "Item or row label", "amount": "$12.50", "assignee": "Optional person" }],
  "plotTitle": "Optional chart title when comparing/plotting/projecting series",
  "plotUnit": "Optional unit symbol such as $, %, hrs, km",
  "plotSeries": [{ "label": "Short label", "value": 42.5 }],
  "suggestedServiceAction": {
    "connectorId": "whatsapp",
    "categoryVerb": "Connect",
    "surfaceType": "message",
    "openInForeground": false,
    "title": "Short 1-tap button label (e.g. Message Sofia $42.72 share)",
    "notificationText": "Sent split total to Sofia",
    "recipientName": "Sofia",
    "messageBody": "Hey! Your share of dinner is $42.72."
  }
}
Rules:
- Omit lineItems if there is no itemized breakdown.
- Include plotSeries (2 to 8 numeric points) whenever the user asks to plot, chart, graph, compare, project, or visualize values, or when comparing >= 3 itemized categories/years.
- Omit suggestedServiceAction unless sharing/messaging a result to a person makes clear sense (e.g. a bill split or explicit contact mention).
- Keep numbers exact to Python output.`;

  const promptText = `${cleanPrompt}${contactsHint}`;
  const interactionInput: unknown =
    frames.length > 0
      ? [
          { type: 'text', text: promptText },
          ...frames.map((frame) => ({
            type: 'image',
            data: frame.imageBase64,
            mime_type: frame.mimeType,
          })),
        ]
      : promptText;

  const needsLiveSearch =
    /\b(live\s+rate|exchange\s+rate|fx|forex|currency|convert\s+.*(?:usd|eur|gbp|jpy|cad|aud|mxn|brl|chf|cny|inr|dollars?|euros?|pounds?|yen|pesos?)|(?:usd|eur|gbp|jpy|cad|aud|mxn|brl)\s+to\s+(?:usd|eur|gbp|jpy|cad|aud|mxn|brl)|stock\s+price|share\s+price|ticker|crypto|bitcoin|btc|eth|ethereum|solana|inflation|cpi|interest\s+rate|today'?s|current\s+(?:price|rate|value|market))\b/i.test(
      cleanPrompt
    );

  const betaAi = getV1BetaClient();

  // Single fast 5500 ms models.generateContent attempt with Python codeExecution (+ googleSearch only when live web rates/facts requested)
  try {
    const contents =
      frames.length > 0
        ? [
            {
              role: 'user',
              parts: [
                { text: promptText },
                ...frames.map((frame) => ({
                  inlineData: {
                    data: frame.imageBase64,
                    mimeType: frame.mimeType,
                  },
                })),
              ],
            },
          ]
        : promptText;

    const genResp = await withTimeout(
      betaAi.models.generateContent({
        model: FREE_TIER_MODELS.primary,
        contents,
        config: {
          systemInstruction,
          tools: needsLiveSearch
            ? [{ codeExecution: {} }, { googleSearch: {} }]
            : [{ codeExecution: {} }],
        },
      }),
      5500,
      'Gemini Quantitative Code Execution'
    );

    const candidate = genResp.candidates?.[0] as GenerateContentCandidateLike | undefined;

    const parts = candidate?.content?.parts ?? [];
    const codeBlocks: string[] = [];
    const outputBlocks: string[] = [];
    const textBlocks: string[] = [];

    for (const part of parts) {
      if (part.executableCode?.code?.trim()) {
        codeBlocks.push(part.executableCode.code.trim());
      }
      if (part.codeExecutionResult?.output?.trim()) {
        outputBlocks.push(part.codeExecutionResult.output.trim());
      }
      if (typeof part.text === 'string' && part.text.trim()) {
        textBlocks.push(part.text.trim());
      }
    }

    const sources: GroundedSourceLink[] = [];
    const seenUrls = new Set<string>();
    for (const chunk of candidate?.groundingMetadata?.groundingChunks ?? []) {
      const url = chunk.web?.uri;
      if (url && /^https?:\/\//i.test(url) && !seenUrls.has(url)) {
        seenUrls.add(url);
        sources.push({
          title: (chunk.web?.title || url).trim(),
          url,
        });
      }
    }

    const artifacts = {
      executedPython: codeBlocks.length ? codeBlocks.join('\n\n') : undefined,
      executionOutput: outputBlocks.length ? outputBlocks.join('\n').trim() : undefined,
      combinedModelText: textBlocks.join('\n\n').trim(),
    };
    const rawOutput = artifacts.combinedModelText || (genResp.text || '').trim();

    if (rawOutput || artifacts.executionOutput) {
      const response = buildComputeResponseFromOutput(
        rawOutput,
        cleanPrompt,
        artifacts.executedPython
          ? `${FREE_TIER_MODELS.primary}+code_execution`
          : FREE_TIER_MODELS.primary,
        artifacts,
        sources,
        params.contacts
      );
      if (cacheKey) {
        quantitativeComputeCache.set(cacheKey, response);
      }
      return response;
    }
  } catch (err) {
    console.warn(`[geminiService] Fast codeExecution attempt on ${FREE_TIER_MODELS.primary} fell back:`, err);
  }

  // Immediate fast ungrounded Flash-Lite synthesis fallback (6500 ms cap)
  const v1Ai = getV1Client();
  const fallbackInteraction = await createInteractionWithTimeout(
    v1Ai,
    {
      model: FREE_TIER_MODELS.primary,
      system_instruction: systemInstruction,
      input: interactionInput,
      store: false,
    },
    6500
  );
  const fallbackText = (fallbackInteraction.output_text || '').trim();
  const fallbackResponse = buildComputeResponseFromOutput(
    fallbackText,
    cleanPrompt,
    `${FREE_TIER_MODELS.primary}:direct-fallback`,
    {},
    [],
    params.contacts
  );
  if (cacheKey) {
    quantitativeComputeCache.set(cacheKey, fallbackResponse);
  }
  return fallbackResponse;
}

function tryExtractBackgroundDaemonCommand(
  cleanUtterance: string,
  decision: DecisionRoutingResult | null
): OSInterpretationResult | null {
  const lower = cleanUtterance.toLowerCase();
  const matchesExplicit =
    /\b(?:run|start|launch|spawn)\s+(?:a\s+)?(?:background\s+)?(?:research\s+)?daemon\b/.test(lower) ||
    /\b(?:research|investigate|monitor(?:\s+and\s+compare)?|compare|analyze|track)\b.*\bin\s+(?:the\s+)?background\b/.test(
      lower
    ) ||
    /\bin\s+(?:the\s+)?background\b.*\b(?:research|investigate|monitor|compare|analyze)\b/.test(lower);

  if (!matchesExplicit) return null;

  const cleanedTopic = cleanUtterance
    .replace(
      /^(?:please\s+)?(?:run|start|launch|spawn)\s+(?:a\s+)?(?:background\s+)?(?:research\s+)?daemon\s+(?:on|about|for)?\s*/i,
      ''
    )
    .replace(/\bin\s+(?:the\s+)?background\b/gi, '')
    .trim();

  return {
    intentType: 'daemon_start',
    spokenReply: '',
    decisionRoute: decision
      ? `${FREE_TIER_MODELS.decision}:${decision.route}->cloud-daemon`
      : 'cloud-daemon-direct',
    decisionConfidence: decision?.confidence,
    daemonDirective: {
      prompt: cleanUtterance,
      title: (cleanedTopic || cleanUtterance).slice(0, 68),
    },
  };
}

function normalizeDaemonStatus(raw?: string): DaemonStatus {
  const lower = (raw || '').toLowerCase();
  if (lower === 'completed' || lower === 'complete' || lower === 'succeeded') return 'completed';
  if (lower === 'failed' || lower === 'error') return 'failed';
  if (lower === 'cancelled' || lower === 'canceled') return 'cancelled';
  return 'in_progress';
}

function extractCombinedInteractionText(interaction: InteractionResponseLike): string {
  const stepTexts: string[] = [];
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
          stepTexts.push(block.text.trim());
        }
      }
    }
  }
  const combined = stepTexts.join('\n\n').trim();
  if (combined) return combined;
  return (interaction.output_text || '').trim();
}

function extractInteractionErrorMessage(interaction: InteractionResponseLike): string | undefined {
  if (!Array.isArray(interaction.errors) || interaction.errors.length === 0) return undefined;
  const first = interaction.errors[0];
  if (typeof first === 'string') return first;
  if (first && typeof first === 'object' && typeof first.message === 'string') {
    return first.message;
  }
  return 'Background daemon encountered an error.';
}

interface DaemonJobRecord {
  id: string;
  status: DaemonStatus;
  createdAt: number;
  summary?: string;
  sources?: GroundedSourceLink[];
  error?: string;
  upstreamInteractionId?: string;
}

const DAEMON_JOB_TTL_MS = 60 * 60 * 1000;
const daemonJobStore = new Map<string, DaemonJobRecord>();

function pruneDaemonJobStore(): void {
  const cutoff = Date.now() - DAEMON_JOB_TTL_MS;
  for (const [key, entry] of daemonJobStore.entries()) {
    if (entry.createdAt < cutoff) {
      daemonJobStore.delete(key);
    }
  }
}

/**
 * Starts a truly non-blocking (<30 ms) asynchronous Cloud Kernel Daemon backed by an in-memory
 * server job store and a background Gemini Interactions API (`background: true`) / fast grounded
 * Flash-Lite worker.
 */
export async function startCloudDaemon(prompt: string): Promise<DaemonStartResponse> {
  pruneDaemonJobStore();

  const cleanPrompt = prompt.trim().slice(0, 800);
  const daemonInput = `Perform a thorough, structured, factual research briefing with key findings and comparisons for:\n${cleanPrompt}\n\nKeep the synthesis crisp, clear, and readable in plain paragraphs with concrete facts.`;

  const jobId = `daemon-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const record: DaemonJobRecord = {
    id: jobId,
    status: 'in_progress',
    createdAt: Date.now(),
  };
  daemonJobStore.set(jobId, record);

  const isCancelled = () => daemonJobStore.get(jobId)?.status === 'cancelled';

  const commitCompletion = (summary: string, sources?: GroundedSourceLink[]) => {
    const current = daemonJobStore.get(jobId);
    if (!current || current.status === 'cancelled') return;
    daemonJobStore.set(jobId, {
      ...current,
      status: 'completed',
      summary: summary.trim() || 'Research briefing ready.',
      ...(sources && sources.length > 0 ? { sources } : {}),
    });
  };

  const commitFailure = (errMsg: string) => {
    const current = daemonJobStore.get(jobId);
    if (!current || current.status === 'cancelled') return;
    daemonJobStore.set(jobId, {
      ...current,
      status: 'failed',
      error: errMsg,
    });
  };

  // Fire-and-forget async worker (never blocks HTTP response)
  void (async () => {
    // 1. Attempt Gemini Interactions API background: true execution first
    try {
      const betaAi = getV1BetaClient();
      const interaction = await createInteractionWithTimeout(
        betaAi,
        {
          model: FREE_TIER_MODELS.escalation,
          input: daemonInput,
          tools: [{ type: 'google_search' }, { type: 'url_context' }],
          background: true,
          store: true,
        },
        8000
      );

      if (isCancelled()) return;

      const status = normalizeDaemonStatus(interaction.status);
      const immediateSummary = extractCombinedInteractionText(interaction);
      const immediateSources = extractSearchCitations(interaction.steps);

      if (status === 'completed' && immediateSummary) {
        commitCompletion(immediateSummary, immediateSources);
        return;
      }

      if (interaction.id && status === 'in_progress') {
        const cur = daemonJobStore.get(jobId);
        if (cur && cur.status !== 'cancelled') {
          cur.upstreamInteractionId = interaction.id;
        }
        const interactionsApi = (betaAi as unknown as {
          interactions: { get: (interactionId: string) => Promise<InteractionResponseLike> };
        }).interactions;

        for (let attempt = 0; attempt < 8; attempt++) {
          await new Promise((r) => setTimeout(r, 2500));
          if (isCancelled()) return;
          try {
            const polled = await withTimeout(
              interactionsApi.get(interaction.id),
              6000,
              'Gemini Interactions Background Poll'
            );
            if (isCancelled()) return;
            const polledStatus = normalizeDaemonStatus(polled.status);
            const polledSummary = extractCombinedInteractionText(polled);
            const polledSources = extractSearchCitations(polled.steps);
            if (polledStatus === 'completed' && polledSummary) {
              commitCompletion(polledSummary, polledSources);
              return;
            }
            if (polledStatus === 'failed' || polledStatus === 'cancelled') {
              break;
            }
          } catch {
            break;
          }
        }
      }
    } catch (bgErr) {
      console.warn('[geminiService] Background daemon upstream attempt fell back to fast synthesis:', bgErr);
    }

    if (isCancelled()) return;

    // 2. Fast grounded search synthesis via models.generateContent (12000 ms cap)
    try {
      const betaAi = getV1BetaClient();
      const genResp = await withTimeout(
        betaAi.models.generateContent({
          model: FREE_TIER_MODELS.primary,
          contents: daemonInput,
          config: {
            tools: [{ googleSearch: {} }],
          },
        }),
        12000,
        'Gemini Daemon Google Search Grounding'
      );
      if (isCancelled()) return;
      const { text: summary, sources } = extractGenerateContentTextAndWebSources(genResp);
      if (summary) {
        commitCompletion(summary, sources);
        return;
      }
    } catch {
      // Proceed to ungrounded Flash-Lite synthesis
    }

    if (isCancelled()) return;

    // 3. Ungrounded Flash-Lite synthesis fallback (22000 ms cap for multi-paragraph research briefings)
    try {
      const v1Ai = getV1Client();
      const direct = await createInteractionWithTimeout(
        v1Ai,
        {
          model: FREE_TIER_MODELS.primary,
          input: daemonInput,
          store: false,
        },
        22000
      );
      if (isCancelled()) return;
      commitCompletion(extractCombinedInteractionText(direct) || 'Research briefing ready.');
    } catch (finalErr: unknown) {
      const msg = finalErr instanceof Error ? finalErr.message : 'Background daemon failed to complete.';
      commitFailure(msg);
    }
  })();

  return {
    interactionId: jobId,
    status: 'in_progress',
    model: `${FREE_TIER_MODELS.escalation}+background`,
  };
}

/**
 * Polls an asynchronous Cloud Kernel Daemon job from the server job store (or upstream Interactions API
 * for non-synthetic upstream IDs). Never sends synthetic `daemon-*` IDs to `interactions.get(id)`.
 */
export async function pollCloudDaemon(id: string): Promise<DaemonPollResponse> {
  pruneDaemonJobStore();

  if (daemonJobStore.has(id) || id.startsWith('daemon-')) {
    const job = daemonJobStore.get(id);
    if (!job) {
      return {
        id,
        status: 'failed',
        error: 'Background daemon job expired or is no longer active.',
      };
    }
    return {
      id: job.id,
      status: job.status,
      ...(job.summary ? { summary: job.summary } : {}),
      ...(job.sources && job.sources.length > 0 ? { sources: job.sources } : {}),
      ...(job.error ? { error: job.error } : {}),
    };
  }

  const clientsToTry = [getV1BetaClient(), getV1Client()];
  let lastError: unknown;

  for (const client of clientsToTry) {
    try {
      const interactionsApi = (client as unknown as {
        interactions: { get: (interactionId: string) => Promise<InteractionResponseLike> };
      }).interactions;
      const interaction = await withTimeout(
        interactionsApi.get(id),
        9000,
        'Gemini Interactions Get'
      );
      const status = normalizeDaemonStatus(interaction.status);
      const errorMsg = extractInteractionErrorMessage(interaction);
      const summary = extractCombinedInteractionText(interaction);
      const sources = extractSearchCitations(interaction.steps);

      return {
        id: interaction.id || id,
        status: errorMsg && status !== 'completed' ? 'failed' : status,
        ...(summary ? { summary } : {}),
        ...(sources.length ? { sources } : {}),
        ...(errorMsg ? { error: errorMsg } : {}),
      };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Unable to poll background daemon.');
}

/**
 * Cancels an active Cloud Kernel Daemon in the local job store (and best-effort cancels any linked
 * upstream Interactions API execution without blocking).
 */
export async function cancelCloudDaemon(id: string): Promise<{ id: string; status: 'cancelled' }> {
  if (daemonJobStore.has(id) || id.startsWith('daemon-')) {
    const job = daemonJobStore.get(id);
    if (job) {
      const upstreamId = job.upstreamInteractionId;
      daemonJobStore.set(id, { ...job, status: 'cancelled' });
      if (upstreamId) {
        void (async () => {
          try {
            const interactionsApi = (getV1BetaClient() as unknown as {
              interactions: { cancel: (interactionId: string) => Promise<InteractionResponseLike> };
            }).interactions;
            await withTimeout(interactionsApi.cancel(upstreamId), 5000, 'Gemini Interactions Cancel');
          } catch {
            // Best-effort upstream cancellation
          }
        })();
      }
    }
    return { id, status: 'cancelled' };
  }

  const clientsToTry = [getV1BetaClient(), getV1Client()];
  for (const client of clientsToTry) {
    try {
      const interactionsApi = (client as unknown as {
        interactions: { cancel: (interactionId: string) => Promise<InteractionResponseLike> };
      }).interactions;
      await withTimeout(interactionsApi.cancel(id), 7500, 'Gemini Interactions Cancel');
      return { id, status: 'cancelled' };
    } catch {
      // Try secondary client or return clean cancelled acknowledgment
    }
  }
  return { id, status: 'cancelled' };
}
