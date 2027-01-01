import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FREE_TIER_MODELS,
  extractHttpStatus,
  interpretOSCommand,
  semanticSearchSettings,
  synthesizeBriefSpeech,
  transcribeAudioBase64,
} from './geminiService.js';
import type { OSInterpretRequest } from '../shared/types.js';

const app = express();
const isProduction = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || (isProduction ? 8080 : 3000);

const MAX_UTTERANCE_CHARS = 1000;
const MAX_TTS_CHARS = 400;
const MAX_AUDIO_BASE64_CHARS = 6_000_000;
const INTERACTION_ID_REGEX = /^[A-Za-z0-9._-]{1,160}$/;
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
]);

app.use(cors());
app.use(express.json({ limit: '8mb' }));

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
    },
    groundingTools: ['google_search', 'google_maps', 'url_context'],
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

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, allowedHosts: true },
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
