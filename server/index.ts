import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FREE_TIER_MODELS,
  analyzeCameraVision,
  cancelCloudDaemon,
  evaluateProactiveRoutine,
  extractHttpStatus,
  interpretOSCommand,
  mintLiveCoPilotSession,
  mintLiveEphemeralToken,
  pollCloudDaemon,
  queryMemoryVault,
  runQuantitativeUtility,
  semanticSearchSettings,
  startCloudDaemon,
  synthesizeBriefSpeech,
  transcribeAudioBase64,
} from './geminiService.js';
import { orchestrateWorkspaceIntent } from './workspaceService.js';
import type {
  ContactAffinity,
  LiveCoPilotMode,
  MemoryVaultItem,
  OSInterpretRequest,
  VisionAnalysisMode,
  VisionFrameInput,
  WorkspaceStateSnapshot,
} from '../shared/types.js';

const app = express();
const isProduction = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || (isProduction ? 8080 : 3000);

const MAX_UTTERANCE_CHARS = 1000;
const MAX_TTS_CHARS = 400;
const MAX_AUDIO_BASE64_CHARS = 6_000_000;
const MAX_IMAGE_BASE64_CHARS = 5_000_000;
const INTERACTION_ID_REGEX = /^[A-Za-z0-9._-]{1,160}$/;
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
]);
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_VISION_MODES = new Set<VisionAnalysisMode>([
  'ask',
  'describe',
  'translate',
  'ocr',
  'identify',
  'scan',
]);

app.use(cors());
app.use(express.json({ limit: '16mb' }));

function resolveErrorStatus(err: unknown): number {
  const status = extractHttpStatus(err);
  if (status === 429 || status === 503 || status === 400) {
    return status;
  }
  return 500;
}

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    os: 'Armonía OS',
    tier: 'free',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY || process.env.API_KEY),
    models: {
      decision: FREE_TIER_MODELS.decision,
      primary: FREE_TIER_MODELS.primary,
      escalation: FREE_TIER_MODELS.escalation,
      transcribe: FREE_TIER_MODELS.transcribe,
      tts: FREE_TIER_MODELS.tts,
      embedding: FREE_TIER_MODELS.embedding,
      live: FREE_TIER_MODELS.live,
      liveDuplex: FREE_TIER_MODELS.liveDuplex,
    },
    groundingTools: ['google_search', 'google_maps', 'url_context', 'code_execution'],
    mapsPlatformEmbed: Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY),
  });
});

app.post('/api/os/interpret', async (req, res) => {
  try {
    const body = req.body as Partial<OSInterpretRequest> | undefined;
    if (!body?.utterance || typeof body.utterance !== 'string') {
      res.status(400).json({ error: 'Missing utterance string.' });
      return;
    }

    const trimmedUtterance = body.utterance.trim();
    if (!trimmedUtterance || trimmedUtterance.length > MAX_UTTERANCE_CHARS) {
      res.status(400).json({ error: `Utterance must be between 1 and ${MAX_UTTERANCE_CHARS} characters.` });
      return;
    }

    if (
      !body.osContext ||
      typeof body.osContext !== 'object' ||
      !Array.isArray(body.osContext.categories) ||
      !Array.isArray(body.osContext.connectors) ||
      !Array.isArray(body.osContext.contacts) ||
      !Array.isArray(body.osContext.activeTasks) ||
      !Array.isArray(body.osContext.mediaCatalog)
    ) {
      res.status(400).json({ error: 'Invalid or incomplete osContext payload.' });
      return;
    }

    const safePreviousId =
      typeof body.previousInteractionId === 'string' && INTERACTION_ID_REGEX.test(body.previousInteractionId)
        ? body.previousInteractionId
        : undefined;

    const result = await interpretOSCommand({
      utterance: trimmedUtterance,
      previousInteractionId: safePreviousId,
      osContext: body.osContext,
    });
    res.json(result);
  } catch (err: unknown) {
    const status = resolveErrorStatus(err);
    const message = err instanceof Error ? err.message : 'Unexpected Gemini API error';
    console.error('[/api/os/interpret] Error:', message);
    res.status(status).json({
      error: status === 429 ? 'Gemini free-tier rate limit reached. Please retry in a moment.' : message,
    });
  }
});

app.post('/api/os/transcribe', async (req, res) => {
  try {
    const { audioBase64, mimeType } = (req.body || {}) as { audioBase64?: unknown; mimeType?: unknown };
    if (typeof audioBase64 !== 'string' || audioBase64.length === 0) {
      res.status(400).json({ error: 'Missing audioBase64 payload.' });
      return;
    }
    if (audioBase64.length > MAX_AUDIO_BASE64_CHARS) {
      res.status(400).json({ error: 'Audio recording exceeds maximum supported size.' });
      return;
    }

    const rawMime = typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : 'audio/webm';
    const safeMime = ALLOWED_AUDIO_MIMES.has(rawMime) ? rawMime : 'audio/webm';

    const transcript = await transcribeAudioBase64(audioBase64, safeMime);
    res.json({ transcript });
  } catch (err: unknown) {
    const status = resolveErrorStatus(err);
    const message = err instanceof Error ? err.message : 'Transcription failed';
    console.error('[/api/os/transcribe] Error:', message);
    res.status(status).json({ error: message });
  }
});

app.post('/api/os/tts', async (req, res) => {
  try {
    const { text } = (req.body || {}) as { text?: unknown };
    if (typeof text !== 'string' || !text.trim()) {
      res.json({});
      return;
    }
    if (text.length > MAX_TTS_CHARS) {
      res.status(400).json({ error: `TTS text exceeds ${MAX_TTS_CHARS} characters.` });
      return;
    }
    const speech = await synthesizeBriefSpeech(text);
    res.json(speech);
  } catch (err: unknown) {
    const status = resolveErrorStatus(err);
    const message = err instanceof Error ? err.message : 'TTS failed';
    console.error('[/api/os/tts] Error:', message);
    res.status(status).json({ error: message });
  }
});

app.post('/api/os/semantic-search', async (req, res) => {
  try {
    const { query } = (req.body || {}) as { query?: unknown };
    if (typeof query !== 'string' || !query.trim() || query.trim().length > 200) {
      res.status(400).json({ error: 'Query must be between 1 and 200 characters.' });
      return;
    }
    const matches = await semanticSearchSettings(query.trim());
    res.json({ matches, model: FREE_TIER_MODELS.embedding });
  } catch (err: unknown) {
    const status = resolveErrorStatus(err);
    const message = err instanceof Error ? err.message : 'Semantic search failed';
    console.error('[/api/os/semantic-search] Error:', message);
    res.status(status).json({ error: message });
  }
});

app.post('/api/os/vision', async (req, res) => {
  try {
    const body = (req.body || {}) as {
      mode?: unknown;
      frames?: unknown;
      question?: unknown;
      targetLanguage?: unknown;
      previousAnswer?: unknown;
    };

    const mode = typeof body.mode === 'string' && ALLOWED_VISION_MODES.has(body.mode as VisionAnalysisMode)
      ? (body.mode as VisionAnalysisMode)
      : 'describe';

    if (!Array.isArray(body.frames) || body.frames.length === 0 || body.frames.length > 4) {
      res.status(400).json({ error: 'Provide between 1 and 4 image frames.' });
      return;
    }

    const sanitizedFrames: VisionFrameInput[] = [];
    for (const rawFrame of body.frames) {
      const f = rawFrame as { imageBase64?: unknown; mimeType?: unknown };
      if (typeof f?.imageBase64 !== 'string' || f.imageBase64.length < 32 || f.imageBase64.length > MAX_IMAGE_BASE64_CHARS) {
        res.status(400).json({ error: 'Invalid or oversized image frame.' });
        return;
      }
      const rawMime = typeof f.mimeType === 'string' ? f.mimeType.split(';')[0].trim().toLowerCase() : 'image/jpeg';
      const safeMime = ALLOWED_IMAGE_MIMES.has(rawMime) ? rawMime : 'image/jpeg';
      sanitizedFrames.push({ imageBase64: f.imageBase64, mimeType: safeMime });
    }

    const question =
      typeof body.question === 'string' ? body.question.trim().slice(0, 500) : undefined;
    const targetLanguage =
      typeof body.targetLanguage === 'string' ? body.targetLanguage.trim().slice(0, 40) : undefined;
    const previousAnswer =
      typeof body.previousAnswer === 'string' ? body.previousAnswer.trim().slice(0, 400) : undefined;

    const analysis = await analyzeCameraVision({
      mode,
      frames: sanitizedFrames,
      question,
      targetLanguage,
      previousAnswer,
    });
    res.json(analysis);
  } catch (err: unknown) {
    const status = resolveErrorStatus(err);
    const message = err instanceof Error ? err.message : 'Vision analysis failed';
    console.error('[/api/os/vision] Error:', message);
    res.status(status).json({
      error: status === 429 ? 'Gemini vision rate limit reached. Please retry in a moment.' : message,
    });
  }
});

app.post('/api/os/memory/query', async (req, res) => {
  try {
    const body = (req.body || {}) as {
      query?: unknown;
      items?: unknown;
      contacts?: unknown;
    };
    if (typeof body.query !== 'string' || !body.query.trim() || body.query.trim().length > 400) {
      res.status(400).json({ error: 'Query must be between 1 and 400 characters.' });
      return;
    }
    if (!Array.isArray(body.items)) {
      res.status(400).json({ error: 'Missing items array.' });
      return;
    }
    const sanitizedItems: MemoryVaultItem[] = body.items
      .slice(0, 50)
      .filter((raw): raw is MemoryVaultItem => {
        if (!raw || typeof raw !== 'object') return false;
        const it = raw as Partial<MemoryVaultItem>;
        return typeof it.id === 'string' && typeof it.title === 'string' && typeof it.content === 'string';
      })
      .map((it) => ({
        id: it.id.slice(0, 64),
        title: it.title.trim().slice(0, 140),
        content: it.content.trim().slice(0, 1200),
        source: it.source === 'camera' || it.source === 'voice' ? it.source : 'preset',
        createdAt: typeof it.createdAt === 'number' ? it.createdAt : Date.now(),
      }));

    const sanitizedContacts: ContactAffinity[] | undefined = Array.isArray(body.contacts)
      ? (body.contacts.slice(0, 20) as ContactAffinity[])
      : undefined;

    const result = await queryMemoryVault({
      query: body.query.trim(),
      items: sanitizedItems,
      contacts: sanitizedContacts,
    });
    res.json(result);
  } catch (err: unknown) {
    const status = resolveErrorStatus(err);
    const message = err instanceof Error ? err.message : 'Memory query failed';
    console.error('[/api/os/memory/query] Error:', message);
    res.status(status).json({ error: message });
  }
});

app.post('/api/os/live-token', async (_req, res) => {
  try {
    const result = await mintLiveEphemeralToken();
    res.json(result);
  } catch (err: unknown) {
    const status = resolveErrorStatus(err);
    const message = err instanceof Error ? err.message : 'Unable to mint Gemini Live ephemeral token';
    console.error('[/api/os/live-token] Error:', message);
    res.status(status).json({ error: message });
  }
});

app.post('/api/os/live-copilot-token', async (req, res) => {
  try {
    const body = (req.body || {}) as { preferredMode?: unknown };
    const preferredMode: LiveCoPilotMode =
      body.preferredMode === 'duplex' ? 'duplex' : 'multimodal_live';
    const result = await mintLiveCoPilotSession(preferredMode);
    res.json(result);
  } catch (err: unknown) {
    const status = resolveErrorStatus(err);
    const message =
      err instanceof Error ? err.message : 'Unable to mint Gemini Live Co-Pilot ephemeral token';
    console.error('[/api/os/live-copilot-token] Error:', message);
    res.status(status).json({ error: message });
  }
});

app.post('/api/os/proactive-routine', async (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const batteryLevel =
      typeof body.batteryLevel === 'number' && Number.isFinite(body.batteryLevel)
        ? Math.min(100, Math.max(0, Math.round(body.batteryLevel)))
        : 80;
    const charging = Boolean(body.charging);
    const localHour =
      typeof body.localHour === 'number' && Number.isFinite(body.localHour)
        ? Math.min(23, Math.max(0, Math.floor(body.localHour)))
        : new Date().getHours();
    const nightShift = Boolean(body.nightShift);
    const batterySaver = Boolean(body.batterySaver);
    const activeTaskCount =
      typeof body.activeTaskCount === 'number' && Number.isFinite(body.activeTaskCount)
        ? Math.max(0, Math.floor(body.activeTaskCount))
        : 0;

    const result = await evaluateProactiveRoutine({
      batteryLevel,
      charging,
      localHour,
      nightShift,
      batterySaver,
      activeTaskCount,
    });
    res.json(result);
  } catch (err: unknown) {
    const status = resolveErrorStatus(err);
    const message = err instanceof Error ? err.message : 'Proactive routine evaluation failed';
    console.error('[/api/os/proactive-routine] Error:', message);
    res.status(status).json({ error: message });
  }
});

app.post('/api/os/compute', async (req, res) => {
  try {
    const body = (req.body || {}) as {
      prompt?: unknown;
      frames?: unknown;
      contacts?: unknown;
    };

    if (typeof body.prompt !== 'string' || !body.prompt.trim() || body.prompt.trim().length > 800) {
      res.status(400).json({ error: 'Prompt must be between 1 and 800 characters.' });
      return;
    }

    const sanitizedFrames: VisionFrameInput[] = [];
    if (body.frames !== undefined) {
      if (!Array.isArray(body.frames) || body.frames.length > 3) {
        res.status(400).json({ error: 'Provide up to 3 image frames.' });
        return;
      }
      for (const rawFrame of body.frames) {
        const f = rawFrame as { imageBase64?: unknown; mimeType?: unknown };
        if (
          typeof f?.imageBase64 !== 'string' ||
          f.imageBase64.length < 32 ||
          f.imageBase64.length > MAX_IMAGE_BASE64_CHARS
        ) {
          res.status(400).json({ error: 'Invalid or oversized image frame.' });
          return;
        }
        const rawMime =
          typeof f.mimeType === 'string' ? f.mimeType.split(';')[0].trim().toLowerCase() : 'image/jpeg';
        const safeMime = ALLOWED_IMAGE_MIMES.has(rawMime) ? rawMime : 'image/jpeg';
        sanitizedFrames.push({ imageBase64: f.imageBase64, mimeType: safeMime });
      }
    }

    const sanitizedContacts: ContactAffinity[] | undefined = Array.isArray(body.contacts)
      ? (body.contacts.slice(0, 20) as ContactAffinity[])
      : undefined;

    const result = await runQuantitativeUtility({
      prompt: body.prompt.trim(),
      frames: sanitizedFrames.length > 0 ? sanitizedFrames : undefined,
      contacts: sanitizedContacts,
    });
    res.json(result);
  } catch (err: unknown) {
    const status = resolveErrorStatus(err);
    const message = err instanceof Error ? err.message : 'Quantitative calculation failed';
    console.error('[/api/os/compute] Error:', message);
    res.status(status).json({
      error: status === 429 ? 'Gemini free-tier rate limit reached. Please retry in a moment.' : message,
    });
  }
});

app.post('/api/os/workspace', async (req, res) => {
  try {
    const body = (req.body || {}) as {
      utterance?: unknown;
      snapshot?: unknown;
      googleAccessToken?: unknown;
    };

    if (typeof body.utterance !== 'string' || !body.utterance.trim() || body.utterance.trim().length > 800) {
      res.status(400).json({ error: 'Utterance must be between 1 and 800 characters.' });
      return;
    }

    const authHeader = req.headers.authorization;
    const bearerFromHeader =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : undefined;
    const requestScopedToken =
      typeof body.googleAccessToken === 'string' && body.googleAccessToken.trim()
        ? body.googleAccessToken.trim()
        : bearerFromHeader;

    const result = await orchestrateWorkspaceIntent({
      utterance: body.utterance.trim(),
      snapshot: body.snapshot as WorkspaceStateSnapshot | undefined,
      googleAccessToken: requestScopedToken,
    });
    res.json(result);
  } catch (err: unknown) {
    const status = resolveErrorStatus(err);
    const message = err instanceof Error ? err.message : 'Workspace orchestration failed';
    console.error('[/api/os/workspace] Error:', message);
    res.status(status).json({ error: message });
  }
});

app.post('/api/os/daemon/start', async (req, res) => {
  try {
    const body = (req.body || {}) as { prompt?: unknown };
    if (typeof body.prompt !== 'string' || !body.prompt.trim() || body.prompt.trim().length > 800) {
      res.status(400).json({ error: 'Prompt must be between 1 and 800 characters.' });
      return;
    }
    const result = await startCloudDaemon(body.prompt.trim());
    res.json(result);
  } catch (err: unknown) {
    const status = resolveErrorStatus(err);
    const message = err instanceof Error ? err.message : 'Failed to start cloud daemon';
    console.error('[/api/os/daemon/start] Error:', message);
    res.status(status).json({ error: message });
  }
});

app.get('/api/os/daemon/:id', async (req, res) => {
  try {
    const id = req.params.id;
    if (!id || !INTERACTION_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid daemon interaction ID.' });
      return;
    }
    const result = await pollCloudDaemon(id);
    res.json(result);
  } catch (err: unknown) {
    const status = resolveErrorStatus(err);
    const message = err instanceof Error ? err.message : 'Failed to poll cloud daemon';
    console.error('[/api/os/daemon/:id] Error:', message);
    res.status(status).json({ error: message });
  }
});

app.post('/api/os/daemon/:id/cancel', async (req, res) => {
  try {
    const id = req.params.id;
    if (!id || !INTERACTION_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid daemon interaction ID.' });
      return;
    }
    const result = await cancelCloudDaemon(id);
    res.json(result);
  } catch (err: unknown) {
    const status = resolveErrorStatus(err);
    const message = err instanceof Error ? err.message : 'Failed to cancel cloud daemon';
    console.error('[/api/os/daemon/:id/cancel] Error:', message);
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Serve compiled Vite SPA in production (Cloud Run / Firebase App Hosting on port 8080)
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    const clientDist = path.resolve(__dirname, '../../dist');
    const indexHtmlPath = path.join(clientDist, 'index.html');

    if (fs.existsSync(clientDist)) {
      app.use(express.static(clientDist));
    }

    app.get('*', (_req, res) => {
      if (fs.existsSync(indexHtmlPath)) {
        res.sendFile(indexHtmlPath);
      } else {
        res.status(200).send('Armonía OS Kernel API running. Build client with npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Armonía OS Kernel Server listening on http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'})`);
  });
}

void startServer();
