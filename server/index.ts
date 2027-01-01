import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { interpretOSCommand, synthesizeBriefSpeech, transcribeAudioBase64 } from './geminiService.js';
import type { OSInterpretRequest } from '../shared/types.js';

const app = express();
const PORT = Number(process.env.PORT) || 8080;

app.use(cors());
app.use(express.json({ limit: '8mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    os: 'Armonía OS',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY || process.env.API_KEY),
    paidWallpaperEnabled: process.env.ENABLE_PAID_WALLPAPER_GEN === 'true',
    models: {
      primary: process.env.GEMINI_PRIMARY_MODEL || 'gemini-helium',
      decision: process.env.GEMINI_DECISION_MODEL || 'gemini-decision-2',
      transcribe: process.env.GEMINI_TRANSCRIBE_MODEL || 'gemini-transcribe-1',
      tts: process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts',
    },
  });
});

app.post('/api/os/interpret', async (req, res) => {
  try {
    const body = req.body as OSInterpretRequest;
    if (!body?.utterance || typeof body.utterance !== 'string') {
      res.status(400).json({ error: 'Missing utterance string.' });
      return;
    }
    const result = await interpretOSCommand(body);
    res.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected Gemini API error';
    console.error('[/api/os/interpret] Error:', message);
    res.status(500).json({ error: message });
  }
});

app.post('/api/os/transcribe', async (req, res) => {
  try {
    const { audioBase64, mimeType } = req.body as { audioBase64?: string; mimeType?: string };
    if (!audioBase64) {
      res.status(400).json({ error: 'Missing audioBase64 payload.' });
      return;
    }
    const transcript = await transcribeAudioBase64(audioBase64, mimeType);
    res.json({ transcript });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Transcription failed';
    res.status(500).json({ error: message });
  }
});

app.post('/api/os/tts', async (req, res) => {
  try {
    const { text } = req.body as { text?: string };
    if (!text) {
      res.json({});
      return;
    }
    const speech = await synthesizeBriefSpeech(text);
    res.json(speech);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'TTS failed';
    res.status(500).json({ error: message });
  }
});

// Serve compiled Vite SPA in production (Cloud Run / Firebase App Hosting)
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

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Armonía OS Kernel Server listening on http://0.0.0.0:${PORT}`);
});
