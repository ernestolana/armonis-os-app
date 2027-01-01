import { GoogleGenAI } from '@google/genai';
import type { OSInterpretRequest, OSInterpretationResult } from '../shared/types.js';

const DEPRECATED_MODEL_RE = /^(gemini-(1\.5|2\.0|2\.5|4-argon)|gemini-transcribe-1)/i;

function resolveSafeModel(envValue: string | undefined, fallback: string): string {
  const trimmed = envValue?.trim();
  if (!trimmed || DEPRECATED_MODEL_RE.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

// 100% Free-Tier current Gemini API models (no deprecated or paid-only models)
export const FREE_TIER_MODELS = {
  decision: resolveSafeModel(process.env.GEMINI_DECISION_MODEL, 'gemini-decision-2'),
  primary: resolveSafeModel(process.env.GEMINI_PRIMARY_MODEL, 'gemini-3.5-flash-lite'),
  escalation: resolveSafeModel(process.env.GEMINI_FALLBACK_MODEL, 'gemini-helium'),
  transcribe: resolveSafeModel(process.env.GEMINI_TRANSCRIBE_MODEL, 'gemini-3.5-transcribe'),
  tts: resolveSafeModel(process.env.GEMINI_TTS_MODEL, 'gemini-3.8-flash-lite-tts'),
} as const;

const COMMON_HTTP_OPTIONS = {
  headers: {
    'User-Agent': 'aistudio-build',
  },
};

let cachedV1Client: GoogleGenAI | null = null;
let cachedDecisionsClient: GoogleGenAI | null = null;
let cachedAudioClient: GoogleGenAI | null = null;

function requireApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing on the server. Set it in .env or Cloud Run / App Hosting secrets.');
  }
  return apiKey;
}

/**
 * Shared v1 client for Gemini Interactions API text/structured reasoning models
 * (gemini-3.5-flash-lite and gemini-helium).
 */
function getV1Client(): GoogleGenAI {
  if (!cachedV1Client) {
    cachedV1Client = new GoogleGenAI({
      apiKey: requireApiKey(),
      httpOptions: COMMON_HTTP_OPTIONS,
    });
  }
  return cachedV1Client;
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
 * Dedicated v1beta client for Gemini Audio Transcription (gemini-3.5-transcribe)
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

interface InteractionResponseLike {
  id?: string;
  output_text?: string;
  output_audio?: { data?: string; mime_type?: string };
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

interface DecisionRoutingResult {
  route: 'ephemeral_setting' | 'foreground_summon' | 'category_customization' | 'service_action';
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

async function createInteractionWithTimeout(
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
  { keywords: ['obsidian', 'default', 'pitch', 'charcoal', 'black', 'dark'], hex: '#0b0e18' },
  {
    keywords: ['aurora', 'northern lights', 'nebula', 'cosmos', 'space', 'galaxy'],
    hex: '#0b1628',
    gradient: 'radial-gradient(circle at 20% 20%, #14495a 0%, #0d1f3a 45%, #0b0e18 100%)',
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
                'Adjusting device settings such as volume, mute, brightness, Do Not Disturb, background color, or ambient canvas mood.',
              foreground_summon:
                'Explicitly asking to show, open, view, or bring forward a currently running background task such as a ride, map, or video.',
              service_action:
                'Invoking a service, sending a message, navigating, hailing a ride, watching media, taking notes, follow-up refinement, or asking a question.',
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
                'Direct OS setting adjustment, single-service dispatch, straightforward verb customization, or simple foreground summon.',
            },
          },
        },
      }),
      4500,
      'Gemini Decisions API'
    )
  );

  const routeAnswer = result.answers?.route;
  const heliumAnswer = result.answers?.needs_helium;
  if (routeAnswer?.type !== 'choice') {
    return null;
  }

  const validRoute =
    routeAnswer.choice === 'ephemeral_setting' ||
    routeAnswer.choice === 'foreground_summon' ||
    routeAnswer.choice === 'category_customization' ||
    routeAnswer.choice === 'service_action'
      ? routeAnswer.choice
      : 'service_action';

  return {
    route: validRoute,
    confidence: routeAnswer.confidence,
    needsHelium: heliumAnswer?.type === 'noul' ? heliumAnswer.noul >= 0.72 : false,
  };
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

  if (decision.route === 'ephemeral_setting') {
    // Volume / Mute
    if (/\b(volume|mute|unmute)\b/.test(lower)) {
      if (lower.includes('unmute')) {
        return {
          intentType: 'ephemeral_setting',
          spokenReply: '',
          decisionRoute: `${FREE_TIER_MODELS.decision}:ephemeral_setting`,
          decisionConfidence: decision.confidence,
          settingChange: { setting: 'volume', numericValue: Math.max(40, req.osContext.volume || 60) },
        };
      }
      if (lower.includes('mute')) {
        return {
          intentType: 'ephemeral_setting',
          spokenReply: '',
          decisionRoute: `${FREE_TIER_MODELS.decision}:ephemeral_setting`,
          decisionConfidence: decision.confidence,
          settingChange: { setting: 'volume', numericValue: 0 },
        };
      }
      const match = lower.match(/(\d{1,3})/);
      if (match) {
        return {
          intentType: 'ephemeral_setting',
          spokenReply: '',
          decisionRoute: `${FREE_TIER_MODELS.decision}:ephemeral_setting`,
          decisionConfidence: decision.confidence,
          settingChange: { setting: 'volume', numericValue: Math.min(100, Math.max(0, Number(match[1]))) },
        };
      }
    }

    // Brightness
    if (/\b(brightness|brighter|dim)\b/.test(lower)) {
      const match = lower.match(/(\d{1,3})/);
      const val = match
        ? Math.min(100, Math.max(20, Number(match[1])))
        : lower.includes('dim')
          ? Math.max(25, req.osContext.brightness - 25)
          : Math.min(100, req.osContext.brightness + 20);
      return {
        intentType: 'ephemeral_setting',
        spokenReply: '',
        decisionRoute: `${FREE_TIER_MODELS.decision}:ephemeral_setting`,
        decisionConfidence: decision.confidence,
        settingChange: { setting: 'brightness', numericValue: val },
      };
    }

    // Background color or ambient mood (100% Free-Tier procedural canvas)
    if (/\b(background|canvas|theme|wallpaper|mood|ambient)\b/.test(lower)) {
      const hexLiteral = lower.match(/#[0-9a-f]{6}\b/i);
      if (hexLiteral) {
        return {
          intentType: 'ephemeral_setting',
          spokenReply: '',
          decisionRoute: `${FREE_TIER_MODELS.decision}:ephemeral_setting`,
          decisionConfidence: decision.confidence,
          settingChange: { setting: 'background_color', stringValue: hexLiteral[0] },
        };
      }
      for (const entry of NAMED_COLOR_PALETTE) {
        if (entry.keywords.some((kw) => lower.includes(kw))) {
          return {
            intentType: 'ephemeral_setting',
            spokenReply: '',
            decisionRoute: `${FREE_TIER_MODELS.decision}:ephemeral_setting`,
            decisionConfidence: decision.confidence,
            settingChange: { setting: 'background_color', stringValue: entry.hex },
            ambientGradient: entry.gradient,
          };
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
      ],
    },
    spokenReply: {
      type: 'string',
      description:
        'MUST be empty string "" for ALL direct actions (ephemeral_setting, direct_service_execution with a serviceAction, foreground_surface, category_customization, connector_auth). Only provide a concise clarifying question for ambiguous_options or a direct answer for pure informational Learn questions.',
    },
    settingChange: {
      type: 'object',
      properties: {
        setting: {
          type: 'string',
          enum: ['volume', 'brightness', 'background_color', 'wallpaper_prompt', 'dnd'],
        },
        numericValue: { type: 'number' },
        stringValue: { type: 'string' },
      },
    },
    serviceAction: {
      type: 'object',
      properties: {
        connectorId: { type: 'string' },
        categoryVerb: { type: 'string' },
        surfaceType: { type: 'string', enum: ['map', 'ride', 'message', 'video', 'generic'] },
        openInForeground: { type: 'boolean' },
        title: { type: 'string' },
        notificationText: { type: 'string' },
        destination: { type: 'string' },
        recipientName: { type: 'string' },
        messageBody: { type: 'string' },
        mediaTitle: { type: 'string' },
        mediaStreamUrl: { type: 'string' },
      },
    },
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
          mediaTitle: { type: 'string' },
          mediaStreamUrl: { type: 'string' },
        },
        required: ['id', 'label', 'description', 'connectorId', 'categoryVerb', 'surfaceType', 'openInForeground'],
      },
    },
    targetForegroundQuery: { type: 'string' },
    categoryMutation: {
      type: 'object',
      properties: {
        operation: { type: 'string', enum: ['add', 'remove', 'rename'] },
        verb: { type: 'string' },
        newVerb: { type: 'string' },
      },
    },
    targetAuthConnectorId: { type: 'string' },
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

export async function interpretOSCommand(req: OSInterpretRequest): Promise<OSInterpretationResult> {
  const cleanUtterance = req.utterance.replace(/^\s*(armon[ií]a[,:\s]*)/i, '').trim() || req.utterance.trim();

  // Stage 1: Real Gemini Decision 2 pre-routing (v1beta Decisions API, zero output tokens)
  let decision: DecisionRoutingResult | null = null;
  try {
    decision = await classifyWithDecision2(cleanUtterance, req);
  } catch (decisionErr) {
    console.warn('[geminiService] Decisions API unavailable for pre-routing; proceeding to Interactions API:', decisionErr);
  }

  // If Decision 2 confidently matched a direct setting/foreground/category command with explicit parameters,
  // execute immediately without spending LLM output tokens.
  if (decision) {
    const fastHandled = tryExtractAfterDecision(cleanUtterance, req, decision);
    if (fastHandled) {
      return fastHandled;
    }
  }

  // Stage 2: Stateful Gemini Interactions API (v1) on gemini-3.5-flash-lite or gemini-helium
  const ai = getV1Client();

  const systemInstruction = `You are the kernel intelligence of Armonía OS, a minimalist verb-driven mobile operating system with zero app icons and zero settings menus.
Behavioral laws:
1. SILENT DIRECT EXECUTION: Armonía OS is intuitive and transparent. For ANY direct action (ephemeral_setting, direct_service_execution with a serviceAction, foreground_surface, category_customization, connector_auth), you MUST return spokenReply: "" so the OS executes silently with zero spoken or written confirmation. ONLY return a concise spokenReply when intentType="ambiguous_options" (asking a brief clarifying question alongside the alternatives) OR when the user explicitly asks an informational knowledge question (e.g., under Learn) with no device or service action to perform.
2. EPHEMERAL SETTINGS: Any volume, brightness, Do Not Disturb, or background color/ambient mood change uses intentType="ephemeral_setting" with spokenReply: "" (put rich dark 6-digit hex colors like "#0d2238" in settingChange.stringValue, or mood keywords in wallpaper_prompt).
3. BACKGROUND BY DEFAULT: Messaging ("tell my girlfriend I'm coming in 30 minutes"), ride-hailing, and navigation run in the background (openInForeground: false, spokenReply: "") and surface only as notifications, EXCEPT:
   - Watching a film/video ("watch Blue Forest Tales", "watch Big Buck Bunny", "watch Cosmos Odyssey"): pick the user's preferred connected streaming connector ("cinestream"), match the closest item in mediaCatalog (using its exact streamUrl), and set openInForeground: true with spokenReply: "".
   - Explicit foreground requests ("show my ride", "show my map", "show my video"): use intentType="foreground_surface" with targetForegroundQuery set to "ride", "map", or "video" and spokenReply: "".
4. CONTACT AFFINITY: Resolve relationships ("my girlfriend" -> Sofia) from contacts and dispatch silently via preferredConnectorId ("pulsechat") with spokenReply: "".
5. AMBIGUITY & MULTI-TURN FOLLOW-UPS: When a goal is ambiguous or spans distinct modalities ("I want to go home"), return intentType="ambiguous_options" with a brief clarifying question in spokenReply (e.g. "How would you like to head home?") offering Google Maps, RouteFlow Live, and VeloRide (with openInForeground: false so the chosen service runs in the background). When the user follows up on a prior turn with a direct choice (e.g. "Actually make it a ride instead"), resolve it directly using conversation history and dispatch silently (spokenReply: "").
6. UNCONNECTED SERVICES: If invoking a connector with connected=false (e.g. "focusnotes"), return intentType="connector_auth" with targetAuthConnectorId="focusnotes" and spokenReply: "".
7. CUSTOM VERBS: Adding, renaming, or removing verb categories uses intentType="category_customization" with spokenReply: "".`;

  const compactContext = JSON.stringify({
    volume: req.osContext.volume,
    brightness: req.osContext.brightness,
    backgroundColor: req.osContext.backgroundColor,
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

  const preferredModel = decision?.needsHelium ? FREE_TIER_MODELS.escalation : FREE_TIER_MODELS.primary;
  const fallbackModel =
    preferredModel === FREE_TIER_MODELS.primary ? FREE_TIER_MODELS.escalation : FREE_TIER_MODELS.primary;

  const invokeModel = async (modelId: string): Promise<InteractionResponseLike> => {
    try {
      return await withRetryBackoff(() =>
        createInteractionWithTimeout(ai, buildRequest(modelId, Boolean(req.previousInteractionId)))
      );
    } catch (err) {
      // If a stale/expired previous_interaction_id causes a 400/404, retry cleanly without chaining.
      const status = extractHttpStatus(err);
      if (req.previousInteractionId && (status === 400 || status === 404)) {
        return await withRetryBackoff(() => createInteractionWithTimeout(ai, buildRequest(modelId, false)));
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

/**
 * Server-side speech-to-text using gemini-3.5-transcribe on the dedicated v1beta audio client.
 */
export async function transcribeAudioBase64(audioBase64: string, mimeType = 'audio/webm'): Promise<string> {
  const audioAi = getAudioClient();
  const interaction = await withRetryBackoff(() =>
    createInteractionWithTimeout(
      audioAi,
      {
        model: FREE_TIER_MODELS.transcribe,
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: mimeType,
          },
          {
            type: 'text',
            text: 'Transcribe the spoken user command accurately in English. Preserve Armonía if spoken. Output only the transcript.',
          },
        ],
        store: false,
      },
      12000
    )
  );
  return (interaction.output_text || '').trim();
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
