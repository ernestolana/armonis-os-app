import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Mic, MicOff, Volume2, X } from 'lucide-react';
import type { KernelTelemetryEntry } from '../../shared/types';

interface LiveInterpreterOverlayProps {
  backgroundColor: string;
  initialSourceLang?: string;
  initialTargetLang?: string;
  onRecordTelemetry?: (entry: Omit<KernelTelemetryEntry, 'timestamp'>) => void;
  onClose: () => void;
}

interface TranscriptLine {
  id: string;
  role: 'you' | 'interpreter' | 'system';
  text: string;
}

const LANGUAGE_PAIRS: Array<[string, string]> = [
  ['English', 'Spanish'],
  ['English', 'French'],
  ['English', 'Portuguese'],
  ['English', 'Japanese'],
  ['Spanish', 'German'],
];

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToInt16Array(base64: string): Int16Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

function downsampleTo16kInt16(float32: Float32Array, inputSampleRate: number): Int16Array {
  const targetRate = 16000;
  if (inputSampleRate === targetRate) {
    const out = new Int16Array(float32.length);
    for (let i = 0; i < float32.length; i++) {
      const s = Math.max(-1, Math.min(1, float32[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = inputSampleRate / targetRate;
  const newLength = Math.max(1, Math.round(float32.length / ratio));
  const out = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < out.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < float32.length; i++) {
      accum += float32[i];
      count++;
    }
    const sample = count > 0 ? Math.max(-1, Math.min(1, accum / count)) : 0;
    out[offsetResult] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return out;
}

export const LiveInterpreterOverlay: React.FC<LiveInterpreterOverlayProps> = ({
  backgroundColor,
  initialSourceLang = 'English',
  initialTargetLang = 'Spanish',
  onRecordTelemetry,
  onClose,
}) => {
  const [sourceLang, setSourceLang] = useState(initialSourceLang);
  const [targetLang, setTargetLang] = useState(initialTargetLang);
  const [transportMode, setTransportMode] = useState<'connecting' | 'live' | 'fallback'>('connecting');
  const [isMicActive, setIsMicActive] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isProcessingFallback, setIsProcessingFallback] = useState(false);
  const [statusLabel, setStatusLabel] = useState('Minting ephemeral Live token...');
  const [quotaNotice, setQuotaNotice] = useState<string | null>(null);
  const [lines, setLines] = useState<TranscriptLine[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const captureStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const micActiveRef = useRef(false);
  const setupCompleteRef = useRef(false);

  // Fallback MediaRecorder refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const fallbackAudioRef = useRef<HTMLAudioElement | null>(null);

  const appendLine = useCallback((role: TranscriptLine['role'], text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setLines((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role && role !== 'system') {
        const merged = [...prev];
        merged[merged.length - 1] = { ...last, text: `${last.text} ${clean}`.trim() };
        return merged.slice(-24);
      }
      return [...prev.slice(-23), { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, role, text: clean }];
    });
  }, []);

  const stopPlaybackQueue = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Already stopped
      }
    }
    activeSourcesRef.current.clear();
    if (playbackCtxRef.current) {
      nextStartTimeRef.current = playbackCtxRef.current.currentTime;
    }
    setIsSpeaking(false);
  }, []);

  const schedulePcm24kPlayback = useCallback((base64Pcm: string) => {
    try {
      if (!playbackCtxRef.current) {
        playbackCtxRef.current = new AudioContext({ sampleRate: 24000 });
      }
      const ctx = playbackCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const int16 = base64ToInt16Array(base64Pcm);
      if (int16.length === 0) return;

      const float32 = new Float32Array(int16.length);
      for (let i = 0; i < int16.length; i++) {
        float32[i] = int16[i] / 0x8000;
      }

      const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
      audioBuffer.copyToChannel(float32, 0);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);

      const now = ctx.currentTime;
      const startTime = Math.max(now + 0.015, nextStartTimeRef.current);
      nextStartTimeRef.current = startTime + audioBuffer.duration;

      activeSourcesRef.current.add(source);
      setIsSpeaking(true);
      source.onended = () => {
        activeSourcesRef.current.delete(source);
        if (activeSourcesRef.current.size === 0) {
          setIsSpeaking(false);
        }
      };
      source.start(startTime);
    } catch {
      // Ignore malformed chunk
    }
  }, []);

  const teardownLiveMic = useCallback(() => {
    micActiveRef.current = false;
    setIsMicActive(false);
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }
    if (captureCtxRef.current) {
      void captureCtxRef.current.close().catch(() => {});
      captureCtxRef.current = null;
    }
    if (captureStreamRef.current) {
      captureStreamRef.current.getTracks().forEach((t) => t.stop());
      captureStreamRef.current = null;
    }
  }, []);

  const switchToFallback = useCallback((reason: string, isQuotaCap = false) => {
    teardownLiveMic();
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    setTransportMode('fallback');
    setStatusLabel('Turn-by-Turn Transcribe + TTS Interpreter');
    if (isQuotaCap) {
      setQuotaNotice('Live stream daily quota reached — switched seamlessly to turn-by-turn transcribe & TTS.');
    } else {
      appendLine('system', `${reason} Switched seamlessly to Turn-by-Turn Free-Tier Interpreter.`);
    }
  }, [appendLine, teardownLiveMic]);

  // Connect to Gemini Live via server-minted v1beta Ephemeral Token
  const connectLiveSession = useCallback(async (src: string, tgt: string) => {
    setTransportMode('connecting');
    setQuotaNotice(null);
    setStatusLabel('Minting ephemeral Live token...');
    setupCompleteRef.current = false;
    const started = performance.now();

    try {
      const tokenRes = await fetch('/api/os/live-token', { method: 'POST' });
      const tokenData = (await tokenRes.json().catch(() => ({}))) as {
        token?: string;
        model?: string;
        error?: string;
      };
      if (tokenRes.status === 429) {
        switchToFallback('Free-Tier Live session cap reached (20/day).', true);
        return;
      }
      if (!tokenRes.ok || !tokenData.token) {
        throw new Error(tokenData.error || 'Ephemeral Live token unavailable.');
      }

      onRecordTelemetry?.({
        utterance: `Live Interpreter (${src} <-> ${tgt})`,
        endpoint: '/api/os/live-token',
        decisionRoute: `${tokenData.model || 'gemini-live-1'}:ephemeral-token`,
        latencyMs: Math.round(performance.now() - started),
        zeroOutputTokenSaved: false,
        offlineHandled: false,
      });

      const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(
        tokenData.token
      )}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      const connectTimeout = window.setTimeout(() => {
        if (!setupCompleteRef.current && ws.readyState !== WebSocket.CLOSED) {
          switchToFallback('Gemini Live handshake timed out.');
        }
      }, 7000);

      ws.onopen = () => {
        setStatusLabel('Configuring bilingual Live session...');
        const setupPayload = {
          setup: {
            model: `models/${tokenData.model || 'gemini-live-1'}`,
            generationConfig: {
              responseModalities: ['AUDIO'],
            },
            systemInstruction: {
              parts: [
                {
                  text: `You are a simultaneous bilingual voice interpreter between ${src} and ${tgt}. When you hear ${src}, speak ONLY the natural ${tgt} translation. When you hear ${tgt}, speak ONLY the natural ${src} translation. Be concise, accurate, and natural with zero extra commentary.`,
                },
              ],
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        };
        ws.send(JSON.stringify(setupPayload));
      };

      ws.onmessage = async (event) => {
        try {
          const text = typeof event.data === 'string' ? event.data : await (event.data as Blob).text();
          const msg = JSON.parse(text) as {
            setupComplete?: unknown;
            serverContent?: {
              interrupted?: boolean;
              inputTranscription?: { text?: string };
              outputTranscription?: { text?: string };
              modelTurn?: {
                parts?: Array<{
                  text?: string;
                  inlineData?: { data?: string; mimeType?: string };
                }>;
              };
            };
          };

          if (msg.setupComplete) {
            window.clearTimeout(connectTimeout);
            setupCompleteRef.current = true;
            setTransportMode('live');
            setStatusLabel(`Gemini Live active · ${src} ↔ ${tgt}`);
            return;
          }

          if (msg.serverContent?.interrupted) {
            stopPlaybackQueue();
          }
          if (msg.serverContent?.inputTranscription?.text) {
            appendLine('you', msg.serverContent.inputTranscription.text);
          }
          if (msg.serverContent?.outputTranscription?.text) {
            appendLine('interpreter', msg.serverContent.outputTranscription.text);
          }
          for (const part of msg.serverContent?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              schedulePcm24kPlayback(part.inlineData.data);
            }
          }
        } catch {
          // Ignore non-JSON frame
        }
      };

      ws.onerror = () => {
        window.clearTimeout(connectTimeout);
        switchToFallback('Gemini Live WebSocket unavailable.');
      };

      ws.onclose = () => {
        window.clearTimeout(connectTimeout);
        if (!setupCompleteRef.current) {
          switchToFallback('Gemini Live session closed before setup.');
        } else {
          teardownLiveMic();
          setStatusLabel('Live session ended');
        }
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Gemini Live unavailable.';
      switchToFallback(reason);
    }
  }, [appendLine, onRecordTelemetry, schedulePcm24kPlayback, stopPlaybackQueue, switchToFallback, teardownLiveMic]);

  useEffect(() => {
    void connectLiveSession(sourceLang, targetLang);
    return () => {
      teardownLiveMic();
      stopPlaybackQueue();
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // Ignore
        }
        wsRef.current = null;
      }
      if (playbackCtxRef.current) {
        void playbackCtxRef.current.close().catch(() => {});
        playbackCtxRef.current = null;
      }
      if (fallbackAudioRef.current) {
        fallbackAudioRef.current.pause();
        fallbackAudioRef.current = null;
      }
    };
    // Reconnect when language pair changes
  }, [sourceLang, targetLang, connectLiveSession, stopPlaybackQueue, teardownLiveMic]);

  // Toggle live streaming mic (Gemini Live mode)
  const toggleLiveMic = async () => {
    if (transportMode === 'live') {
      if (micActiveRef.current) {
        teardownLiveMic();
        setStatusLabel(`Paused · ${sourceLang} ↔ ${targetLang}`);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        captureStreamRef.current = stream;
        const ctx = new AudioContext();
        captureCtxRef.current = ctx;
        const sourceNode = ctx.createMediaStreamSource(stream);
        const processor = ctx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (e) => {
          if (!micActiveRef.current) return;
          const ws = wsRef.current;
          if (!ws || ws.readyState !== WebSocket.OPEN) return;
          const input = e.inputBuffer.getChannelData(0);
          const pcm16 = downsampleTo16kInt16(input, ctx.sampleRate);
          const base64 = arrayBufferToBase64(pcm16.buffer as ArrayBuffer);
          ws.send(
            JSON.stringify({
              realtimeInput: {
                audio: {
                  mimeType: 'audio/pcm;rate=16000',
                  data: base64,
                },
              },
            })
          );
        };

        sourceNode.connect(processor);
        processor.connect(ctx.destination);
        micActiveRef.current = true;
        setIsMicActive(true);
        setStatusLabel(`Listening live · ${sourceLang} ↔ ${targetLang}`);
      } catch {
        appendLine('system', 'Microphone access is required for live voice interpretation.');
      }
      return;
    }

    // Turn-by-Turn Free-Tier Fallback: MediaRecorder -> /api/os/transcribe -> /api/os/interpret -> /api/os/tts
    if (transportMode === 'fallback') {
      if (isMicActive && mediaRecorderRef.current) {
        mediaRecorderRef.current.stop();
        setIsMicActive(false);
        return;
      }
      if (isProcessingFallback) return;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        captureStreamRef.current = stream;
        const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
        const recorder = new MediaRecorder(stream, { mimeType });
        mediaRecorderRef.current = recorder;
        audioChunksRef.current = [];

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
        };

        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          captureStreamRef.current = null;
          const blob = new Blob(audioChunksRef.current, { type: mimeType });
          if (blob.size < 200) return;

          setIsProcessingFallback(true);
          setStatusLabel('Transcribing via Gemini Transcribe 1...');
          try {
            const arrBuf = await blob.arrayBuffer();
            const audioBase64 = arrayBufferToBase64(arrBuf);
            const trRes = await fetch('/api/os/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ audioBase64, mimeType }),
            });
            const trJson = (await trRes.json()) as { transcript?: string; error?: string };
            const spokenText = (trJson.transcript || '').trim();
            if (!spokenText) {
              setStatusLabel('Turn-by-Turn Free-Tier Interpreter');
              return;
            }
            appendLine('you', spokenText);
            setStatusLabel('Translating via Gemini 3.5 Flash-Lite...');

            const translatePrompt = `Translate this spoken phrase accurately between ${sourceLang} and ${targetLang} (reply with ONLY the translated phrase, nothing else): "${spokenText}"`;
            const intRes = await fetch('/api/os/interpret', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                utterance: translatePrompt,
                osContext: {
                  volume: 70,
                  brightness: 95,
                  backgroundColor,
                  dnd: false,
                  homeAddress: '',
                  categories: [],
                  connectors: [],
                  contacts: [],
                  activeTasks: [],
                  mediaCatalog: [],
                },
              }),
            });
            const intJson = (await intRes.json()) as {
              spokenReply?: string;
              groundedResponse?: { summary?: string };
            };
            const translated = (
              intJson.groundedResponse?.summary ||
              intJson.spokenReply ||
              ''
            ).trim();

            if (translated) {
              appendLine('interpreter', translated);
              setStatusLabel('Speaking via Gemini 3.8 Flash-Lite TTS...');
              const ttsRes = await fetch('/api/os/tts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: translated.slice(0, 360) }),
              });
              const ttsJson = (await ttsRes.json()) as { audioBase64?: string; mimeType?: string };
              if (ttsJson.audioBase64) {
                const audio = new Audio(`data:${ttsJson.mimeType || 'audio/wav'};base64,${ttsJson.audioBase64}`);
                fallbackAudioRef.current = audio;
                setIsSpeaking(true);
                audio.onended = () => setIsSpeaking(false);
                audio.onerror = () => setIsSpeaking(false);
                await audio.play().catch(() => setIsSpeaking(false));
              }
            }
          } catch {
            appendLine('system', 'Could not complete turn-by-turn translation.');
          } finally {
            setIsProcessingFallback(false);
            setStatusLabel('Turn-by-Turn Free-Tier Interpreter');
          }
        };

        recorder.start();
        setIsMicActive(true);
        setStatusLabel(`Recording · tap again to translate (${sourceLang} ↔ ${targetLang})`);
      } catch {
        appendLine('system', 'Microphone access is required for interpretation.');
      }
    }
  };

  const swapLanguages = () => {
    setSourceLang(targetLang);
    setTargetLang(sourceLang);
  };

  return (
    <div
      style={{ backgroundColor }}
      className="absolute inset-0 z-30 flex flex-col min-h-0 px-5 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-hidden animate-fade-up"
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <span className="text-xs font-light tracking-widest uppercase text-white/45">
            Live Interpreter
          </span>
          <div className="text-[11px] font-light text-sky-200/75 mt-0.5">{statusLabel}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 text-white/45 hover:text-white/90 transition"
          aria-label="Close live interpreter"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Borderless Language Pair Selector */}
      <div className="mt-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-base font-light text-white/90">
          <span>{sourceLang}</span>
          <button
            type="button"
            onClick={swapLanguages}
            className="p-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.09] text-white/65 hover:text-white transition"
            aria-label="Swap languages"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
          </button>
          <span>{targetLang}</span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {LANGUAGE_PAIRS.slice(0, 3).map(([a, b]) => {
            const selected = (sourceLang === a && targetLang === b) || (sourceLang === b && targetLang === a);
            return (
              <button
                key={`${a}-${b}`}
                type="button"
                onClick={() => {
                  setSourceLang(a);
                  setTargetLang(b);
                }}
                className={`text-[11px] font-light whitespace-nowrap transition ${
                  selected ? 'text-white' : 'text-white/35 hover:text-white/75'
                }`}
              >
                {a.slice(0, 2)}/{b.slice(0, 2)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Calm 1-Line Borderless Free-Tier Quota Notice */}
      {quotaNotice && (
        <div className="mt-3 px-3.5 py-2 rounded-full bg-white/[0.06] text-[11px] font-light text-white/75 truncate">
          {quotaNotice}
        </div>
      )}

      {/* Live Bilingual Transcript Stream */}
      <div className="flex-1 overflow-y-auto no-scrollbar py-6 space-y-4">
        {lines.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-2">
            <p className="text-sm font-light text-white/55">
              Speak naturally in {sourceLang} or {targetLang}.
            </p>
            <p className="text-xs font-light text-white/30">
              {transportMode === 'fallback'
                ? 'Tap the microphone to record a turn, then tap again to hear the translation.'
                : 'Tap the microphone below for real-time bidirectional voice interpretation.'}
            </p>
          </div>
        ) : (
          lines.map((line) => (
            <div
              key={line.id}
              className={`rounded-2xl px-4 py-3 ${
                line.role === 'interpreter'
                  ? 'bg-white/[0.06] text-white/95'
                  : line.role === 'you'
                    ? 'bg-white/[0.03] text-white/75'
                    : 'text-white/40 px-1 py-0.5 text-xs'
              }`}
            >
              {line.role !== 'system' && (
                <div className="text-[10px] font-light tracking-widest uppercase text-white/35 mb-1">
                  {line.role === 'you' ? 'Original' : 'Interpretation'}
                </div>
              )}
              <p className="text-sm font-light leading-relaxed">{line.text}</p>
            </div>
          ))
        )}
      </div>

      {/* Borderless Mic Control Footer */}
      <div className="flex flex-col items-center gap-3 pt-2">
        {isSpeaking && (
          <div className="flex items-center gap-1.5 text-[11px] font-light text-sky-200/80">
            <Volume2 className="w-3.5 h-3.5" />
            <span>Speaking interpretation</span>
          </div>
        )}
        <button
          type="button"
          onClick={() => void toggleLiveMic()}
          disabled={transportMode === 'connecting' || isProcessingFallback}
          className={`w-16 h-16 rounded-full flex items-center justify-center transition disabled:opacity-40 ${
            isMicActive
              ? 'bg-sky-400/25 text-white'
              : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/85'
          }`}
          aria-label={isMicActive ? 'Stop microphone' : 'Start microphone'}
        >
          {isMicActive ? <Mic className="w-6 h-6 text-sky-200" /> : <MicOff className="w-6 h-6 text-white/70" />}
        </button>
        <span className="text-[11px] font-light text-white/38">
          {transportMode === 'connecting'
            ? 'Connecting...'
            : transportMode === 'fallback'
              ? isMicActive
                ? 'Tap to translate'
                : 'Tap to speak turn'
              : isMicActive
                ? 'Live stream active · tap to pause'
                : 'Tap to start live stream'}
        </span>
      </div>
    </div>
  );
};
