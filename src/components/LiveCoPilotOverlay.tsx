import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  BookmarkPlus,
  Camera,
  Check,
  Eye,
  Mic,
  MicOff,
  Monitor,
  Radio,
  Sparkles,
  Square,
  SwitchCamera,
  Volume2,
  X,
} from 'lucide-react';
import type {
  CameraFacingMode,
  KernelTelemetryEntry,
  LiveCoPilotSource,
  LiveCoPilotTokenResponse,
  VisionAnalysisResponse,
} from '../../shared/types';
import { maskSensitiveText, rehydrateObjectStrings } from '../utils/privacyShield';

interface LiveCoPilotOverlayProps {
  backgroundColor: string;
  initialSource?: LiveCoPilotSource;
  eyesFreeMode?: boolean;
  onSaveToMemory?: (title: string, content: string) => void;
  onSpeakText?: (text: string) => Promise<void>;
  onRecordTelemetry?: (entry: Omit<KernelTelemetryEntry, 'timestamp'>) => void;
  onTriggerHaptic?: (pattern?: number | number[]) => void;
  onClose: () => void;
}

interface CaptionEntry {
  id: string;
  role: 'you' | 'copilot';
  text: string;
  timestamp: number;
}

type ConnectionState = 'idle' | 'connecting' | 'live' | 'fallback';

function float32ToInt16Base64(float32: Float32Array): string {
  const bytes = new Uint8Array(float32.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function downsampleTo16kInt16(input: Float32Array, inputSampleRate: number): Float32Array {
  if (inputSampleRate === 16000) return input;
  const ratio = inputSampleRate / 16000;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const result = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    result[i] = count > 0 ? sum / count : 0;
  }
  return result;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = String(reader.result || '');
      resolve(dataUrl.split(',')[1] || '');
    };
    reader.onerror = () => reject(new Error('Failed to encode audio turn'));
    reader.readAsDataURL(blob);
  });
}

function pickSupportedAudioMime(): string {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return 'audio/webm';
}

export const LiveCoPilotOverlay: React.FC<LiveCoPilotOverlayProps> = ({
  backgroundColor: _backgroundColor,
  initialSource = 'camera',
  eyesFreeMode = false,
  onSaveToMemory,
  onSpeakText,
  onRecordTelemetry,
  onTriggerHaptic,
  onClose,
}) => {
  const hasDisplayMedia = useMemo(
    () =>
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function'),
    []
  );

  const [source, setSource] = useState<LiveCoPilotSource>(
    initialSource === 'screen' && hasDisplayMedia ? 'screen' : 'camera'
  );
  const [facingMode, setFacingMode] = useState<CameraFacingMode>('environment');
  const [accessibilityGuide, setAccessibilityGuide] = useState<boolean>(eyesFreeMode);

  const [visualReady, setVisualReady] = useState<boolean>(false);
  const [visualError, setVisualError] = useState<string>('');
  const [connectionState, setConnectionState] = useState<ConnectionState>('idle');
  const [statusMessage, setStatusMessage] = useState<string>('Ready to stream live sight & voice');
  const [quotaNotice, setQuotaNotice] = useState<string | null>(null);
  const [isMicMuted, setIsMicMuted] = useState<boolean>(false);
  const [framesStreamed, setFramesStreamed] = useState<number>(0);
  const [captions, setCaptions] = useState<CaptionEntry[]>([]);
  const [savedFlag, setSavedFlag] = useState<boolean>(false);

  // Snap & Coach Turn (resilient fallback + direct turn capture)
  const [isSnapRecording, setIsSnapRecording] = useState<boolean>(false);
  const [isSnapBusy, setIsSnapBusy] = useState<boolean>(false);
  const [draftQuestion, setDraftQuestion] = useState<string>('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const visualStreamRef = useRef<MediaStream | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameIntervalRef = useRef<number | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micProcRef = useRef<ScriptProcessorNode | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const isMicMutedRef = useRef<boolean>(false);

  const snapRecorderRef = useRef<MediaRecorder | null>(null);
  const snapChunksRef = useRef<Blob[]>([]);
  const mountedRef = useRef<boolean>(true);
  const sourceRef = useRef<LiveCoPilotSource>(source);
  const accessibilityGuideRef = useRef<boolean>(accessibilityGuide);

  useEffect(() => {
    isMicMutedRef.current = isMicMuted;
  }, [isMicMuted]);

  useEffect(() => {
    sourceRef.current = source;
  }, [source]);

  useEffect(() => {
    accessibilityGuideRef.current = accessibilityGuide;
  }, [accessibilityGuide]);

  const appendCaption = useCallback((role: 'you' | 'copilot', rawText: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    setCaptions((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role && Date.now() - last.timestamp < 3200) {
        const merged = last.text.endsWith(clean) ? last.text : `${last.text} ${clean}`.trim();
        return [...prev.slice(0, -1), { ...last, text: merged, timestamp: Date.now() }];
      }
      return [
        ...prev.slice(-11),
        { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, role, text: clean, timestamp: Date.now() },
      ];
    });
  }, []);

  const stopPlaybackQueue = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Already ended
      }
    }
    activeSourcesRef.current = [];
    if (playbackCtxRef.current) {
      nextPlayTimeRef.current = playbackCtxRef.current.currentTime;
    }
  }, []);

  const schedulePcm24kPlayback = useCallback((base64Pcm: string) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!playbackCtxRef.current) {
        playbackCtxRef.current = new AudioCtx({ sampleRate: 24000 });
      }
      const ctx = playbackCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const bytes = base64ToUint8Array(base64Pcm);
      const sampleCount = Math.floor(bytes.byteLength / 2);
      if (sampleCount === 0) return;

      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const float32 = new Float32Array(sampleCount);
      for (let i = 0; i < sampleCount; i++) {
        float32[i] = view.getInt16(i * 2, true) / 32768;
      }

      const audioBuffer = ctx.createBuffer(1, sampleCount, 24000);
      audioBuffer.getChannelData(0).set(float32);

      const src = ctx.createBufferSource();
      src.buffer = audioBuffer;
      src.connect(ctx.destination);

      const startAt = Math.max(ctx.currentTime + 0.02, nextPlayTimeRef.current);
      src.start(startAt);
      nextPlayTimeRef.current = startAt + audioBuffer.duration;
      activeSourcesRef.current.push(src);
      src.onended = () => {
        activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== src);
      };
    } catch {
      // Ignore malformed audio chunk
    }
  }, []);

  const teardownLiveSession = useCallback(() => {
    if (frameIntervalRef.current !== null) {
      window.clearInterval(frameIntervalRef.current);
      frameIntervalRef.current = null;
    }
    try {
      wsRef.current?.close();
    } catch {
      // Ignore
    }
    wsRef.current = null;

    try {
      micProcRef.current?.disconnect();
    } catch {
      // Ignore
    }
    micProcRef.current = null;

    if (micCtxRef.current) {
      void micCtxRef.current.close().catch(() => {});
      micCtxRef.current = null;
    }

    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }

    stopPlaybackQueue();
  }, [stopPlaybackQueue]);

  const stopVisualStream = useCallback(() => {
    if (visualStreamRef.current) {
      visualStreamRef.current.getTracks().forEach((t) => t.stop());
      visualStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setVisualReady(false);
  }, []);

  const captureCurrentJpegBase64 = useCallback((activeSource: LiveCoPilotSource): string | null => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return null;

    const maxW = activeSource === 'screen' ? 1280 : 640;
    const maxH = activeSource === 'screen' ? 720 : 360;
    const quality = activeSource === 'screen' ? 0.78 : 0.72;

    const scale = Math.min(1, maxW / video.videoWidth, maxH / video.videoHeight);
    const cw = Math.max(1, Math.round(video.videoWidth * scale));
    const ch = Math.max(1, Math.round(video.videoHeight * scale));

    if (!captureCanvasRef.current) {
      captureCanvasRef.current = document.createElement('canvas');
    }
    const canvas = captureCanvasRef.current;
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(video, 0, 0, cw, ch);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const base64 = dataUrl.split(',')[1] || '';
    return base64.length > 32 ? base64 : null;
  }, []);

  const startVisualStream = useCallback(
    async (targetSource: LiveCoPilotSource, targetFacing: CameraFacingMode) => {
      stopVisualStream();
      setVisualError('');

      try {
        let stream: MediaStream;
        if (targetSource === 'screen') {
          if (!navigator.mediaDevices?.getDisplayMedia) {
            setVisualError('Screen sharing is not supported in this browser. Switch to Camera Lens.');
            return false;
          }
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: {
              width: { ideal: 1280 },
              height: { ideal: 720 },
              frameRate: { ideal: 5 },
            },
            audio: false,
          });
          const [videoTrack] = stream.getVideoTracks();
          if (videoTrack) {
            videoTrack.onended = () => {
              if (!mountedRef.current) return;
              stopVisualStream();
              setStatusMessage('Screen share ended · pick a source to continue');
            };
          }
        } else {
          if (!navigator.mediaDevices?.getUserMedia) {
            setVisualError('Camera hardware is unavailable in this browser.');
            return false;
          }
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: targetFacing },
              width: { ideal: 640 },
              height: { ideal: 360 },
            },
            audio: false,
          });
        }

        if (!mountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return false;
        }

        visualStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setVisualReady(true);
        return true;
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : targetSource === 'screen'
              ? 'Screen share was cancelled.'
              : 'Camera permission is needed for Live Visual Co-Pilot.';
        setVisualError(msg);
        return false;
      }
    },
    [stopVisualStream]
  );

  // Automatically start camera lens on mount (screen share requires explicit user gesture if blocked)
  useEffect(() => {
    mountedRef.current = true;
    void startVisualStream(source, facingMode);
    return () => {
      mountedRef.current = false;
      teardownLiveSession();
      stopVisualStream();
      if (playbackCtxRef.current) {
        void playbackCtxRef.current.close().catch(() => {});
        playbackCtxRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectSource = useCallback(
    async (nextSource: LiveCoPilotSource) => {
      if (nextSource === 'screen' && !hasDisplayMedia) {
        setVisualError('Screen Co-Worker requires a desktop browser supporting screen sharing.');
        return;
      }
      onTriggerHaptic?.(10);
      setSource(nextSource);
      const ok = await startVisualStream(nextSource, facingMode);
      if (ok && connectionState === 'live') {
        setStatusMessage(
          nextSource === 'screen'
            ? 'Streaming Screen Co-Worker at 1 FPS + live voice'
            : 'Streaming Camera Lens at 1 FPS + live voice'
        );
      }
    },
    [connectionState, facingMode, hasDisplayMedia, onTriggerHaptic, startVisualStream]
  );

  const handleFlipCamera = useCallback(async () => {
    if (source !== 'camera') return;
    onTriggerHaptic?.(10);
    const nextFacing: CameraFacingMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    await startVisualStream('camera', nextFacing);
  }, [facingMode, onTriggerHaptic, source, startVisualStream]);

  const startLiveDuplexSession = useCallback(async () => {
    teardownLiveSession();
    setQuotaNotice(null);
    setConnectionState('connecting');
    setStatusMessage('Minting short-lived Co-Pilot session token...');
    onTriggerHaptic?.(16);

    const startedAt = performance.now();
    try {
      const resp = await fetch('/api/os/live-copilot-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferredMode: 'multimodal_live' }),
      });

      if (resp.status === 429) {
        teardownLiveSession();
        setConnectionState('fallback');
        setQuotaNotice(
          'Live stream daily quota reached — switched cleanly to turn-by-turn vision, transcribe & TTS.'
        );
        setStatusMessage('Turn-by-Turn Snap & Coach active');
        return;
      }

      if (!resp.ok) {
        const err = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || `HTTP ${resp.status}`);
      }

      const tokenPayload = (await resp.json()) as LiveCoPilotTokenResponse;
      onRecordTelemetry?.({
        utterance: `Live Visual Co-Pilot (${sourceRef.current})`,
        endpoint: '/api/os/live-copilot-token',
        decisionRoute: `${tokenPayload.activeStreamModel} / ${tokenPayload.duplexModel}`,
        latencyMs: Math.round(performance.now() - startedAt),
        zeroOutputTokenSaved: false,
        offlineHandled: false,
      });

      const activePresetText =
        sourceRef.current === 'screen'
          ? tokenPayload.systemInstructionPresets.screen
          : accessibilityGuideRef.current
            ? tokenPayload.systemInstructionPresets.accessibility
            : tokenPayload.systemInstructionPresets.camera;

      const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(
        tokenPayload.token
      )}`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      let setupDone = false;
      const connectTimeout = window.setTimeout(() => {
        if (!setupDone && wsRef.current === ws) {
          teardownLiveSession();
          setConnectionState('fallback');
          setStatusMessage('Live WebSocket timed out · Snap & Coach Turn active');
        }
      }, 8500);

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            setup: {
              model: `models/${tokenPayload.activeStreamModel}`,
              generationConfig: {
                responseModalities: ['AUDIO'],
              },
              systemInstruction: {
                parts: [{ text: activePresetText }],
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
            },
          })
        );
      };

      ws.onmessage = async (event) => {
        try {
          const text =
            typeof event.data === 'string'
              ? event.data
              : event.data instanceof Blob
                ? await event.data.text()
                : '';
          if (!text) return;

          const msg = JSON.parse(text) as {
            setupComplete?: unknown;
            serverContent?: {
              interrupted?: boolean;
              inputTranscription?: { text?: string };
              outputTranscription?: { text?: string };
              modelTurn?: {
                parts?: Array<{
                  text?: string;
                  inlineData?: { mimeType?: string; data?: string };
                }>;
              };
            };
          };

          if (msg.setupComplete && !setupDone) {
            setupDone = true;
            window.clearTimeout(connectTimeout);
            if (!mountedRef.current) return;

            setConnectionState('live');
            setStatusMessage(
              sourceRef.current === 'screen'
                ? 'Live · 1 FPS Screen Co-Worker + 16 kHz duplex voice'
                : 'Live · 1 FPS Camera Lens + 16 kHz duplex voice'
            );

            // 1. Start 1-FPS JPEG frame streaming via realtimeInput.mediaChunks
            const sendVisualFrame = () => {
              if (ws.readyState !== WebSocket.OPEN) return;
              const jpegBase64 = captureCurrentJpegBase64(sourceRef.current);
              if (!jpegBase64) return;
              ws.send(
                JSON.stringify({
                  realtimeInput: {
                    mediaChunks: [
                      {
                        mimeType: 'image/jpeg',
                        data: jpegBase64,
                      },
                    ],
                  },
                })
              );
              setFramesStreamed((n) => n + 1);
            };
            sendVisualFrame();
            frameIntervalRef.current = window.setInterval(sendVisualFrame, 1000);

            // 2. Start 16 kHz mono PCM microphone streaming via realtimeInput.mediaChunks
            try {
              const micStream = await navigator.mediaDevices.getUserMedia({
                audio: {
                  echoCancellation: true,
                  noiseSuppression: true,
                  autoGainControl: true,
                },
              });
              if (!mountedRef.current || ws.readyState !== WebSocket.OPEN) {
                micStream.getTracks().forEach((t) => t.stop());
                return;
              }
              micStreamRef.current = micStream;

              const AudioCtx =
                window.AudioContext ||
                (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
              const micCtx = new AudioCtx();
              micCtxRef.current = micCtx;
              const mediaSource = micCtx.createMediaStreamSource(micStream);
              const processor = micCtx.createScriptProcessor(4096, 1, 1);
              micProcRef.current = processor;

              processor.onaudioprocess = (ev) => {
                if (isMicMutedRef.current || ws.readyState !== WebSocket.OPEN) return;
                const channel = ev.inputBuffer.getChannelData(0);
                const downsampled = downsampleTo16kInt16(channel, micCtx.sampleRate);
                const base64Pcm = float32ToInt16Base64(downsampled);
                ws.send(
                  JSON.stringify({
                    realtimeInput: {
                      mediaChunks: [
                        {
                          mimeType: 'audio/pcm;rate=16000',
                          data: base64Pcm,
                        },
                      ],
                    },
                  })
                );
              };

              mediaSource.connect(processor);
              processor.connect(micCtx.destination);
            } catch {
              // Keep live video streaming active and let user use Snap & Coach Turn / text
              setStatusMessage('1 FPS video live · mic unavailable, use Snap & Coach Turn');
            }
          }

          // Automatic barge-in buffer clearing when user interrupts Co-Pilot
          if (msg.serverContent?.interrupted) {
            stopPlaybackQueue();
          }

          if (msg.serverContent?.inputTranscription?.text) {
            appendCaption('you', msg.serverContent.inputTranscription.text);
          }

          if (msg.serverContent?.outputTranscription?.text) {
            appendCaption('copilot', msg.serverContent.outputTranscription.text);
          }

          const parts = msg.serverContent?.modelTurn?.parts || [];
          for (const part of parts) {
            if (part.inlineData?.data && part.inlineData.mimeType?.startsWith('audio/pcm')) {
              schedulePcm24kPlayback(part.inlineData.data);
            } else if (part.text) {
              appendCaption('copilot', part.text);
            }
          }
        } catch {
          // Ignore non-JSON frame
        }
      };

      ws.onerror = () => {
        window.clearTimeout(connectTimeout);
        if (!mountedRef.current) return;
        teardownLiveSession();
        setConnectionState('fallback');
        setStatusMessage('Live stream blocked · switched to Snap & Coach Turn');
      };

      ws.onclose = () => {
        window.clearTimeout(connectTimeout);
        if (!mountedRef.current) return;
        if (!setupDone) {
          teardownLiveSession();
          setConnectionState('fallback');
          setStatusMessage('Live stream unavailable · Snap & Coach Turn ready');
        } else {
          teardownLiveSession();
          setConnectionState('idle');
          setStatusMessage('Co-Pilot session ended');
        }
      };
    } catch {
      teardownLiveSession();
      setConnectionState('fallback');
      setStatusMessage('Live token unavailable · switched to Snap & Coach Turn');
    }
  }, [
    appendCaption,
    captureCurrentJpegBase64,
    onRecordTelemetry,
    onTriggerHaptic,
    schedulePcm24kPlayback,
    stopPlaybackQueue,
    teardownLiveSession,
  ]);

  // Resilient Snap & Coach Turn (POST /api/os/vision + /api/os/tts, with optional /api/os/transcribe)
  const executeSnapAndCoachTurn = useCallback(
    async (questionText: string) => {
      const jpegBase64 = captureCurrentJpegBase64(sourceRef.current);
      if (!jpegBase64) {
        setStatusMessage('Start Camera Lens or Screen Co-Worker first to capture a frame.');
        return;
      }

      stopPlaybackQueue();
      setIsSnapBusy(true);
      const userPrompt =
        questionText.trim() ||
        (sourceRef.current === 'screen'
          ? 'Look at my screen and coach me on the clearest next step in 1-2 short sentences.'
          : accessibilityGuideRef.current
            ? 'For low-vision hands-free guidance, describe what is directly ahead, signage, or obstacles in 1-2 short sentences.'
            : 'Look at what is in front of my camera and coach me on the best next step in 1-2 short sentences.');

      appendCaption('you', userPrompt);
      const { sanitizedText, maskedCount } = maskSensitiveText(userPrompt);
      const startedAt = performance.now();

      try {
        const visionResp = await fetch('/api/os/vision', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'ask',
            frames: [{ imageBase64: jpegBase64, mimeType: 'image/jpeg' }],
            question: sanitizedText,
          }),
        });
        if (!visionResp.ok) {
          const err = (await visionResp.json().catch(() => ({}))) as { error?: string };
          throw new Error(err.error || `HTTP ${visionResp.status}`);
        }

        const rawData = (await visionResp.json()) as VisionAnalysisResponse;
        const data = maskedCount > 0 ? rehydrateObjectStrings(rawData) : rawData;
        const coachingReply = (data.answer || data.extractedText || '').trim();

        onRecordTelemetry?.({
          utterance: userPrompt,
          endpoint: '/api/os/vision',
          decisionRoute: `copilot_snap:${data.model}`,
          latencyMs: Math.round(performance.now() - startedAt),
          zeroOutputTokenSaved: false,
          offlineHandled: false,
          privacyMaskedCount: maskedCount,
        });

        if (coachingReply) {
          appendCaption('copilot', coachingReply);
          setStatusMessage('Snap & Coach Turn complete');
          if (onSpeakText) {
            void onSpeakText(coachingReply);
          } else {
            // Direct TTS fallback if parent callback omitted
            const ttsResp = await fetch('/api/os/tts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ text: coachingReply.slice(0, 360) }),
            }).catch(() => null);
            if (ttsResp?.ok) {
              const ttsData = (await ttsResp.json().catch(() => ({}))) as {
                audioBase64?: string;
                mimeType?: string;
              };
              if (ttsData.audioBase64) {
                const audio = new Audio(
                  `data:${ttsData.mimeType || 'audio/wav'};base64,${ttsData.audioBase64}`
                );
                void audio.play().catch(() => {});
              }
            }
          }
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Snap & Coach failed';
        setStatusMessage(msg);
      } finally {
        setIsSnapBusy(false);
      }
    },
    [
      appendCaption,
      captureCurrentJpegBase64,
      onRecordTelemetry,
      onSpeakText,
      stopPlaybackQueue,
    ]
  );

  const handleToggleSnapVoiceTurn = useCallback(async () => {
    if (isSnapBusy) return;
    onTriggerHaptic?.(14);

    if (isSnapRecording && snapRecorderRef.current) {
      snapRecorderRef.current.stop();
      setIsSnapRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      await executeSnapAndCoachTurn(draftQuestion);
      setDraftQuestion('');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedAudioMime();
      const recorder = new MediaRecorder(stream, { mimeType });
      snapChunksRef.current = [];
      snapRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) snapChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(snapChunksRef.current, { type: mimeType });
        if (blob.size < 400) {
          await executeSnapAndCoachTurn(draftQuestion);
          return;
        }
        setIsSnapBusy(true);
        setStatusMessage('Transcribing voice question...');
        try {
          const audioBase64 = await blobToBase64(blob);
          const trResp = await fetch('/api/os/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64, mimeType }),
          });
          const trData = (await trResp.json().catch(() => ({}))) as { transcript?: string };
          const transcript = (trData.transcript || draftQuestion || '').trim();
          setDraftQuestion('');
          await executeSnapAndCoachTurn(transcript);
        } catch {
          await executeSnapAndCoachTurn(draftQuestion);
        }
      };

      recorder.start();
      setIsSnapRecording(true);
      setStatusMessage('Listening for Snap & Coach question... tap again to send');
    } catch {
      await executeSnapAndCoachTurn(draftQuestion);
      setDraftQuestion('');
    }
  }, [draftQuestion, executeSnapAndCoachTurn, isSnapBusy, isSnapRecording, onTriggerHaptic]);

  const latestCoPilotInsight = useMemo(() => {
    for (let i = captions.length - 1; i >= 0; i--) {
      if (captions[i].role === 'copilot') return captions[i].text;
    }
    return '';
  }, [captions]);

  const handleSaveInsight = useCallback(() => {
    if (!onSaveToMemory || !latestCoPilotInsight) return;
    const title =
      source === 'screen' ? 'Screen Co-Worker Insight' : 'Visual Co-Pilot Insight';
    const summary = captions
      .slice(-4)
      .map((c) => `${c.role === 'you' ? 'You' : 'Co-Pilot'}: ${c.text}`)
      .join(' · ');
    onSaveToMemory(title, summary || latestCoPilotInsight);
    onTriggerHaptic?.(18);
    setSavedFlag(true);
    window.setTimeout(() => setSavedFlag(false), 2200);
  }, [captions, latestCoPilotInsight, onSaveToMemory, onTriggerHaptic, source]);

  const handleClose = useCallback(() => {
    teardownLiveSession();
    stopVisualStream();
    onClose();
  }, [onClose, stopVisualStream, teardownLiveSession]);

  return (
    <div
      data-force-dark="true"
      style={{ backgroundColor: '#05070d' }}
      className="absolute inset-0 z-30 flex flex-col min-h-0 overflow-hidden animate-fade-up text-white"
    >
      {/* Full-Bleed Live Visual Feed (Camera Lens or Screen Co-Worker) */}
      <div className="relative flex-1 min-h-0 bg-black overflow-hidden">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full ${
            source === 'screen' ? 'object-contain bg-black' : 'object-cover'
          } ${source === 'camera' && facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
        />

        {/* Ambient dark vignette for crisp borderless typography */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/75 via-transparent to-black/90" />

        {/* Top Bar (Zero Borders) */}
        <div className="absolute top-0 inset-x-0 z-20 flex items-center justify-between gap-2 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Radio
                className={`w-3.5 h-3.5 shrink-0 ${
                  connectionState === 'live'
                    ? 'text-emerald-300 animate-pulse'
                    : connectionState === 'connecting'
                      ? 'text-sky-200 animate-pulse'
                      : 'text-white/50'
                }`}
              />
              <span className="text-xs font-light tracking-widest uppercase text-white/85 truncate">
                Live Visual Co-Pilot
              </span>
            </div>
            <div className="text-[11px] font-light text-white/50 mt-0.5 truncate">
              {statusMessage}
              {connectionState === 'live' && framesStreamed > 0 ? ` · ${framesStreamed}f` : ''}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {source === 'camera' && (
              <button
                type="button"
                onClick={() => void handleFlipCamera()}
                className="p-2 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white/80 hover:text-white transition"
                aria-label="Switch camera lens"
                title="Switch camera lens"
              >
                <SwitchCamera className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              className="p-2 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white/75 hover:text-white transition"
              aria-label="Close Live Visual Co-Pilot"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Source Switcher + Low-Vision Focus (Monochromatic, Zero Borders) */}
        <div className="absolute top-[max(4.5rem,calc(env(safe-area-inset-top)+3.6rem))] inset-x-0 z-20 flex flex-wrap items-center justify-center gap-2 px-4">
          <button
            type="button"
            onClick={() => void handleSelectSource('camera')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-light transition ${
              source === 'camera'
                ? 'bg-white/[0.18] text-white'
                : 'bg-white/[0.06] text-white/60 hover:text-white hover:bg-white/[0.12]'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Camera Lens</span>
          </button>

          {hasDisplayMedia && (
            <button
              type="button"
              onClick={() => void handleSelectSource('screen')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-light transition ${
                source === 'screen'
                  ? 'bg-white/[0.18] text-white'
                  : 'bg-white/[0.06] text-white/60 hover:text-white hover:bg-white/[0.12]'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Screen Co-Worker</span>
            </button>
          )}

          {source === 'camera' && (
            <button
              type="button"
              onClick={() => {
                onTriggerHaptic?.(8);
                setAccessibilityGuide((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-light transition ${
                accessibilityGuide
                  ? 'bg-white/[0.16] text-sky-200'
                  : 'bg-white/[0.05] text-white/55 hover:text-white'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Low-Vision Guide</span>
            </button>
          )}
        </div>

        {/* Visual Fallback / Permission Message */}
        {!visualReady && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center px-8 text-center space-y-4">
            <Sparkles className="w-6 h-6 text-white/35" />
            <p className="text-sm font-light text-white/65 max-w-xs leading-relaxed">
              {visualError ||
                (source === 'screen'
                  ? 'Choose a window or desktop screen to stream at 1 FPS.'
                  : 'Connecting to Camera Lens for live 1-FPS visual coaching...')}
            </p>
            <button
              type="button"
              onClick={() => void startVisualStream(source, facingMode)}
              className="px-4 py-2 rounded-full bg-white/[0.1] hover:bg-white/[0.18] text-xs font-light text-white transition"
            >
              {source === 'screen' ? 'Pick Screen to Share' : 'Enable Camera Lens'}
            </button>
          </div>
        )}

        {/* Rolling Minimalist Live Captions at Bottom of Viewport */}
        <div className="absolute bottom-0 inset-x-0 z-20 px-5 pb-4 pt-10 bg-gradient-to-t from-black/95 via-black/75 to-transparent space-y-3">
          {captions.length > 0 && (
            <div className="max-h-36 overflow-y-auto no-scrollbar space-y-2">
              {captions.slice(-4).map((entry) => (
                <div
                  key={entry.id}
                  className={`flex ${entry.role === 'you' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm font-light leading-relaxed ${
                      entry.role === 'you'
                        ? 'bg-white/[0.08] text-white/75'
                        : 'bg-white/[0.12] text-white/95'
                    }`}
                  >
                    <span className="text-[10px] uppercase tracking-widest text-white/40 mr-2">
                      {entry.role === 'you' ? 'You' : 'Co-Pilot'}
                    </span>
                    {entry.text}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Save Insight to Memory (1-Tap) */}
          {latestCoPilotInsight && onSaveToMemory && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSaveInsight}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-[11px] font-light text-white/85 hover:text-white transition"
              >
                {savedFlag ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300" />
                    <span>Saved to Memory</span>
                  </>
                ) : (
                  <>
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    <span>Save Insight to Memory</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Controls Dock (Borderless) */}
      <div className="shrink-0 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] bg-black/95 space-y-3">
        {quotaNotice && (
          <div className="px-3.5 py-1.5 rounded-full bg-white/[0.07] text-[11px] font-light text-white/80 text-center truncate">
            {quotaNotice}
          </div>
        )}
        {/* Primary Live Duplex + Resilient Snap & Coach Actions */}
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {connectionState === 'live' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  onTriggerHaptic?.(10);
                  setIsMicMuted((m) => !m);
                }}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-light transition ${
                  isMicMuted
                    ? 'bg-rose-400/20 text-rose-200'
                    : 'bg-white/[0.1] hover:bg-white/[0.16] text-white'
                }`}
              >
                {isMicMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                <span>{isMicMuted ? 'Mic Muted' : 'Mic Live'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onTriggerHaptic?.(8);
                  stopPlaybackQueue();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-light text-white/75 hover:text-white transition"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>Barge-In</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  teardownLiveSession();
                  setConnectionState('idle');
                  setStatusMessage('Live stream paused');
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/[0.14] hover:bg-white/[0.22] text-xs font-light text-white transition"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>End Live</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!visualReady || connectionState === 'connecting'}
              onClick={() => void startLiveDuplexSession()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white/[0.14] hover:bg-white/[0.22] text-xs font-light text-white transition disabled:opacity-40"
            >
              <Radio className="w-4 h-4 text-emerald-300" />
              <span>
                {connectionState === 'connecting'
                  ? 'Connecting Co-Pilot...'
                  : 'Start Live Duplex Stream'}
              </span>
            </button>
          )}

          {/* Resilient Snap & Coach Turn (works even when WebSockets/AudioWorklets are blocked) */}
          <button
            type="button"
            disabled={!visualReady || isSnapBusy}
            onClick={() => void handleToggleSnapVoiceTurn()}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-light transition disabled:opacity-40 ${
              isSnapRecording
                ? 'bg-rose-400/25 text-rose-100 animate-pulse'
                : 'bg-white/[0.06] hover:bg-white/[0.14] text-white/85 hover:text-white'
            }`}
          >
            {isSnapRecording ? <Square className="w-3.5 h-3.5 fill-current" /> : <Sparkles className="w-3.5 h-3.5 text-sky-200" />}
            <span>
              {isSnapBusy
                ? 'Coaching...'
                : isSnapRecording
                  ? 'Stop & Coach'
                  : 'Snap & Coach Turn'}
            </span>
          </button>
        </div>

        {/* Cursor-Only Borderless Question Input (Works Hands-On or Without Microphone) */}
        <div className="flex items-center gap-2 px-2">
          <input
            type="text"
            value={draftQuestion}
            onChange={(e) => setDraftQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && draftQuestion.trim() && !isSnapBusy) {
                const q = draftQuestion.trim();
                setDraftQuestion('');
                void executeSnapAndCoachTurn(q);
              }
            }}
            placeholder={
              source === 'screen'
                ? 'Ask Co-Pilot about your screen...'
                : 'Ask Co-Pilot what you are looking at...'
            }
            className="flex-1 bg-transparent outline-none caret-white text-sm font-light text-white placeholder:text-white/30 py-1.5"
          />
          <button
            type="button"
            disabled={!visualReady || !draftQuestion.trim() || isSnapBusy}
            onClick={() => {
              const q = draftQuestion.trim();
              setDraftQuestion('');
              void executeSnapAndCoachTurn(q);
            }}
            aria-label="Ask Live Co-Pilot"
            className="p-1.5 text-white/80 hover:text-white disabled:text-white/20 transition"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
