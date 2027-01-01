import { GoogleGenAI } from '@google/genai';
import type { OSInterpretRequest, OSInterpretationResult } from '../shared/types.js';

// Default to sub-second gemini-3.5-flash-lite on Free Tier so Starter Tier single-instance apps never stall,
// with automatic fallback to gemini-helium.
const FAST_ORCHESTRATOR_MODEL = process.env.GEMINI_PRIMARY_MODEL || 'gemini-3.5-flash-lite';
const SECONDARY_MODEL = process.env.GEMINI_FALLBACK_MODEL || 'gemini-helium';
const TRANSCRIBE_MODEL = process.env.GEMINI_TRANSCRIBE_MODEL || 'gemini-transcribe-1';
const TTS_MODEL = process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts';
const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-nano-banana-3';
const ENABLE_PAID_WALLPAPER_GEN = process.env.ENABLE_PAID_WALLPAPER_GEN === 'true';

interface InteractionResponseLike {
  id?: string;
  output_text?: string;
  output_image?: { data?: string; mime_type?: string };
  output_audio?: { data?: string; mime_type?: string };
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing on the server. Set it in .env or AI Studio Secrets.');
  }
  return new GoogleGenAI({ apiKey });
}

async function createInteractionWithTimeout(
  ai: GoogleGenAI,
  params: Record<string, unknown>,
  timeoutMs = 8500
): Promise<InteractionResponseLike> {
  const interactionsApi = (ai as unknown as {
    interactions: { create: (req: Record<string, unknown>) => Promise<InteractionResponseLike> };
  }).interactions;

  return Promise.race([
    interactionsApi.create(params),
    new Promise<InteractionResponseLike>((_, reject) =>
      setTimeout(() => reject(new Error('Gemini request timed out after ' + timeoutMs + 'ms')), timeoutMs)
    ),
  ]);
}

/**
 * Strict HTTP 429 / 503-only single retry with jitter.
 * Never retries undefined-status validation errors or timeouts.
 */
async function withFastRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err: unknown) {
      attempt++;
      const errObj = err as { status?: number; statusCode?: number; code?: number };
      const status = errObj?.status ?? errObj?.statusCode ?? errObj?.code;
      const isTransientQuotaOrOverload = status === 429 || status === 503;
      if (attempt > maxRetries || !isTransientQuotaOrOverload) {
        throw err;
      }
      const delayMs = 320 + Math.floor(Math.random() * 180);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

const NAMED_COLOR_PALETTE: Array<{ keywords: string[]; hex: string }> = [
  { keywords: ['obsidian', 'default', 'pitch', 'charcoal', 'black', 'dark'], hex: '#0b0e18' },
  { keywords: ['ocean', 'navy', 'twilight', 'midnight blue', 'deep blue', 'blue'], hex: '#0d2238' },
  { keywords: ['emerald', 'forest', 'pine', 'jade', 'green', 'teal'], hex: '#0d2621' },
  { keywords: ['ember', 'terracotta', 'crimson', 'burgundy', 'warm', 'red', 'rust'], hex: '#2e1616' },
  { keywords: ['violet', 'indigo', 'plum', 'amethyst', 'purple'], hex: '#1a142e' },
  { keywords: ['amber', 'gold', 'sand', 'dusk', 'sunset', 'ochre'], hex: '#261f12' },
  { keywords: ['slate', 'graphite', 'ash', 'grey', 'gray'], hex: '#181e29' },
];

/**
 * Deterministic <2ms kernel fast-path for unambiguous local OS settings, foreground summons,
 * and simple verb additions so device controls respond instantaneously without burning LLM quota.
 */
function tryDeterministicKernelFastPath(
  cleanUtterance: string,
  req: OSInterpretRequest
): OSInterpretationResult | null {
  const lower = cleanUtterance.toLowerCase().trim();

  // 1. Volume adjustments ("volume to 50%", "set volume 30", "mute", "unmute")
  if (/\b(volume|mute|unmute)\b/.test(lower)) {
    if (lower.includes('unmute')) {
      return {
        intentType: 'ephemeral_setting',
        spokenReply: '',
        decisionRoute: 'KERNEL_FAST_SETTING',
        settingChange: { setting: 'volume', numericValue: Math.max(40, req.osContext.volume || 60) },
      };
    }
    if (lower.includes('mute')) {
      return {
        intentType: 'ephemeral_setting',
        spokenReply: '',
        decisionRoute: 'KERNEL_FAST_SETTING',
        settingChange: { setting: 'volume', numericValue: 0 },
      };
    }
    const match = lower.match(/(\d{1,3})/);
    if (match) {
      return {
        intentType: 'ephemeral_setting',
        spokenReply: '',
        decisionRoute: 'KERNEL_FAST_SETTING',
        settingChange: { setting: 'volume', numericValue: Math.min(100, Math.max(0, Number(match[1]))) },
      };
    }
  }

  // 2. Brightness adjustments ("brightness to 75%", "dim screen")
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
      decisionRoute: 'KERNEL_FAST_SETTING',
      settingChange: { setting: 'brightness', numericValue: val },
    };
  }

  // 3. Background color mutations (when Paid Nano Banana 3 wallpaper generation is not requested)
  if (/\b(background|canvas|theme)\b/.test(lower) && !lower.includes('image') && !lower.includes('photo')) {
    const hexLiteral = lower.match(/#[0-9a-f]{6}\b/i);
    if (hexLiteral) {
      return {
        intentType: 'ephemeral_setting',
        spokenReply: '',
        decisionRoute: 'KERNEL_FAST_SETTING',
        settingChange: { setting: 'background_color', stringValue: hexLiteral[0] },
      };
    }
    for (const entry of NAMED_COLOR_PALETTE) {
      if (entry.keywords.some((kw) => lower.includes(kw))) {
        return {
          intentType: 'ephemeral_setting',
          spokenReply: '',
          decisionRoute: 'KERNEL_FAST_SETTING',
          settingChange: { setting: 'background_color', stringValue: entry.hex },
        };
      }
    }
  }

  // 4. Explicit foreground summons ("show my ride", "show my uber", "show my map", "show my waze")
  if (/^(show|open|view|bring up)\s+(my\s+|the\s+)?(ride|uber|veloride|car|driver|map|waze|route|navigation|movie|video)\b/.test(lower)) {
    const q = lower.includes('ride') || lower.includes('uber') || lower.includes('veloride') || lower.includes('car') || lower.includes('driver')
      ? 'ride'
      : lower.includes('map') || lower.includes('waze') || lower.includes('route') || lower.includes('navigation')
        ? 'map'
        : 'video';
    return {
      intentType: 'foreground_surface',
      spokenReply: '',
      decisionRoute: 'KERNEL_FAST_FOREGROUND',
      targetForegroundQuery: q,
    };
  }

  // 5. Simple custom verb additions ("add category Meditate", "add verb Reflect")
  const addCatMatch = cleanUtterance.match(/^(?:add|create)\s+(?:category|verb)\s+([A-Za-z][A-Za-z\s]{1,20})$/i);
  if (addCatMatch) {
    const rawVerb = addCatMatch[1].trim();
    const formatted = rawVerb.charAt(0).toUpperCase() + rawVerb.slice(1);
    return {
      intentType: 'category_customization',
      spokenReply: `${formatted} added.`,
      decisionRoute: 'KERNEL_FAST_CATEGORY',
      categoryMutation: { operation: 'add', verb: formatted },
    };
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
        'Ultra-brief spoken confirmation (0 to 7 words). Use empty string "" when the immediate visual or media action speaks for itself.',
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

  // Check zero-latency kernel fast-path first
  const fastResult = tryDeterministicKernelFastPath(cleanUtterance, req);
  if (fastResult) {
    return fastResult;
  }

  const ai = getClient();

  const systemInstruction = `You are the kernel intelligence of Armonía OS, a minimalist verb-driven mobile operating system with zero app icons and zero settings menus.
Behavioral laws:
1. BREVITY: Return spokenReply: "" for settings adjustments and immediate full-screen movie playback. Otherwise keep spokenReply under 8 words.
2. EPHEMERAL SETTINGS: Any volume, brightness, Do Not Disturb, or background color/wallpaper change uses intentType="ephemeral_setting" (put rich dark hex colors like "#0d2238" in settingChange.stringValue).
3. BACKGROUND BY DEFAULT: Messaging ("tell my girlfriend I'm coming in 30 minutes"), ride-hailing, and navigation run in the background (openInForeground: false) and surface only as notifications, EXCEPT:
   - Watching a movie/video ("watch The Smurfs movie"): pick the user's preferred connected streaming connector ("cinestream"), match the closest item in mediaCatalog (using its exact streamUrl), and set openInForeground: true with spokenReply: "".
   - Explicit foreground requests ("show my ride", "show my Uber", "show my map"): use intentType="foreground_surface" with targetForegroundQuery set to "ride", "map", or "video".
4. CONTACT AFFINITY: Resolve relationships ("my girlfriend" -> Sofia) from contacts and dispatch silently via preferredConnectorId ("pulsechat").
5. AMBIGUITY: When a goal spans distinct modalities ("I want to go home"), return intentType="ambiguous_options" offering Google Maps, RouteFlow Live, and VeloRide (with openInForeground: false so the chosen service runs in the background).
6. UNCONNECTED SERVICES: If invoking a connector with connected=false (e.g. "focusnotes"), return intentType="connector_auth" with targetAuthConnectorId="focusnotes".
7. CUSTOM VERBS: Adding, renaming, or removing verb categories uses intentType="category_customization".`;

  const compactContext = JSON.stringify({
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

  const buildRequest = (modelId: string): Record<string, unknown> => ({
    model: modelId,
    system_instruction: systemInstruction,
    input: `OS Context:\n${compactContext}\n\nUser Command: "${cleanUtterance}"`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: OS_RESPONSE_SCHEMA,
    },
    ...(modelId === 'gemini-helium' ? { generation_config: { thinking_level: 'minimal' } } : {}),
    store: false,
  });

  let interaction: InteractionResponseLike;
  let usedModel = FAST_ORCHESTRATOR_MODEL;
  try {
    interaction = await withFastRetry(() => createInteractionWithTimeout(ai, buildRequest(FAST_ORCHESTRATOR_MODEL)));
  } catch (primaryErr) {
    console.warn(`[geminiService] Primary model ${FAST_ORCHESTRATOR_MODEL} failed, falling back to ${SECONDARY_MODEL}:`, primaryErr);
    usedModel = SECONDARY_MODEL;
    interaction = await withFastRetry(() => createInteractionWithTimeout(ai, buildRequest(SECONDARY_MODEL)));
  }

  const parsed = parseJsonCleanly(interaction.output_text || '{}');
  parsed.interactionId = interaction.id;
  parsed.decisionRoute = usedModel;

  // Optional Paid-Tier AI Wallpaper generation via Nano Banana 3
  if (
    ENABLE_PAID_WALLPAPER_GEN &&
    parsed.intentType === 'ephemeral_setting' &&
    parsed.settingChange?.setting === 'wallpaper_prompt' &&
    parsed.settingChange.stringValue
  ) {
    try {
      const imgInteraction = await withFastRetry(() =>
        createInteractionWithTimeout(
          ai,
          {
            model: IMAGE_MODEL,
            input: `Minimalist atmospheric mobile OS wallpaper, subtle calm gradients, no text: ${parsed.settingChange?.stringValue}`,
            response_format: { type: 'image', aspect_ratio: '9:16' },
            store: false,
          },
          12000
        )
      );
      if (imgInteraction.output_image?.data) {
        parsed.generatedWallpaperDataUrl = `data:${imgInteraction.output_image.mime_type || 'image/png'};base64,${imgInteraction.output_image.data}`;
      }
    } catch (imgErr) {
      console.warn('Paid wallpaper generation unavailable; using ambient hex fallback.', imgErr);
    }
  }

  return parsed;
}

export async function transcribeAudioBase64(audioBase64: string, mimeType = 'audio/webm'): Promise<string> {
  const ai = getClient();
  const interaction = await withFastRetry(() =>
    createInteractionWithTimeout(ai, {
      model: TRANSCRIBE_MODEL,
      input: [
        { type: 'text', text: 'Transcribe the spoken user command accurately in English. Preserve Armonía if spoken.' },
        { type: 'audio', data: audioBase64, mime_type: mimeType },
      ],
      store: false,
    })
  );
  return (interaction.output_text || '').trim();
}

export async function synthesizeBriefSpeech(text: string): Promise<{ audioBase64?: string; mimeType?: string }> {
  if (!text.trim()) return {};
  const ai = getClient();
  try {
    const interaction = await createInteractionWithTimeout(
      ai,
      {
        model: TTS_MODEL,
        input: `Speak calmly and concisely as Armonía OS: "${text}"`,
        store: false,
      },
      5000
    );
    if (interaction.output_audio?.data) {
      return { audioBase64: interaction.output_audio.data, mimeType: interaction.output_audio.mime_type || 'audio/wav' };
    }
  } catch {
    // Client Web Speech handles primary synthesis
  }
  return {};
}
