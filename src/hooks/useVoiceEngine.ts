import { useCallback, useEffect, useRef, useState } from 'react';

const WAKE_WORD_REGEX = /^\s*(armon[ií]a|harmonia)[,:\s]*/i;
const SPEECH_PAUSE_SUBMIT_MS = 2500;
const POST_TRANSCRIPT_REVIEW_MS = 500;

export interface ManualCaptureOptions {
  /** If set (e.g. 3000), auto-closes listening silently if no speech starts within this window. */
  ambientWindowMs?: number;
  /** When true, never force-open the full-screen keyboard on mic denial or empty audio. */
  silentFallback?: boolean;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed reading recorded audio'));
    reader.readAsDataURL(blob);
  });
}

/**
 * 100% Silent Voice Capture Engine powered by MediaRecorder + Adaptive Web Audio VAD + Gemini Transcribe 1.
 * Avoids Android/mobile Web Speech API entirely so the OS never plays loud start or stop/receipt chimes.
 */
export function useVoiceEngine(options: {
  volume: number;
  speechPauseMs?: number;
  speechLanguage?: string;
  voiceReplies?: boolean;
  onFinalUtterance: (finalText: string) => void;
  onMicUnavailableFallback: () => void;
}) {
  const {
    volume,
    speechPauseMs = SPEECH_PAUSE_SUBMIT_MS,
    speechLanguage = 'en-US',
    voiceReplies = false,
    onFinalUtterance,
    onMicUnavailableFallback,
  } = options;

  const [isCapturingCommand, setIsCapturingCommand] = useState(false);
  const [isAmbientCapture, setIsAmbientCapture] = useState(false);
  const [isUsingRecorderFallback, setIsUsingRecorderFallback] = useState(false);
  const [isTranscribingAudio, setIsTranscribingAudio] = useState(false);
  const [isReviewingTranscript, setIsReviewingTranscript] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [pauseCountdownKey, setPauseCountdownKey] = useState(0);
  const [ambientWindowKey, setAmbientWindowKey] = useState(0);

  // Store callbacks & dynamic settings in refs so parent re-renders never tear down mic streams
  const onFinalRef = useRef(onFinalUtterance);
  const onFallbackRef = useRef(onMicUnavailableFallback);
  const speechPauseMsRef = useRef(speechPauseMs);
  const speechLanguageRef = useRef(speechLanguage);
  onFinalRef.current = onFinalUtterance;
  onFallbackRef.current = onMicUnavailableFallback;
  speechPauseMsRef.current = speechPauseMs;
  speechLanguageRef.current = speechLanguage;

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const vadIntervalRef = useRef<number | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const noSpeechTimerRef = useRef<number | null>(null);
  const maxRecordTimerRef = useRef<number | null>(null);
  const submitDelayTimerRef = useRef<number | null>(null);
  const transcribeAbortRef = useRef<AbortController | null>(null);
  const interimAbortRef = useRef<AbortController | null>(null);

  const sessionIdRef = useRef(0);
  const silentFallbackRef = useRef(false);
  const isAmbientSessionRef = useRef(false);
  const editingLockedRef = useRef(false);
  const discardSessionRef = useRef(false);
  const speechDetectedRef = useRef(false);
  const latestTranscriptRef = useRef('');
  const submittedForSessionRef = useRef(false);
  const lastMicReleaseTimeRef = useRef(0);
  const interimInFlightRef = useRef(false);
  const lastInterimAtRef = useRef(0);

  const clearSubmitDelay = useCallback(() => {
    if (submitDelayTimerRef.current) {
      window.clearTimeout(submitDelayTimerRef.current);
      submitDelayTimerRef.current = null;
    }
    setIsReviewingTranscript(false);
  }, []);

  const clearTimersAndVad = useCallback(() => {
    if (noSpeechTimerRef.current) {
      window.clearTimeout(noSpeechTimerRef.current);
      noSpeechTimerRef.current = null;
    }
    if (maxRecordTimerRef.current) {
      window.clearTimeout(maxRecordTimerRef.current);
      maxRecordTimerRef.current = null;
    }
    if (vadIntervalRef.current) {
      window.clearInterval(vadIntervalRef.current);
      vadIntervalRef.current = null;
    }
    if (audioCtxRef.current) {
      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      void ctx.close().catch(() => {});
    }
    setPauseCountdownKey(0);
    setAmbientWindowKey(0);
  }, []);

  const abortInterimTranscription = useCallback(() => {
    if (interimAbortRef.current) {
      interimAbortRef.current.abort();
      interimAbortRef.current = null;
    }
    interimInFlightRef.current = false;
  }, []);

  const abortTranscription = useCallback(() => {
    abortInterimTranscription();
    if (transcribeAbortRef.current) {
      transcribeAbortRef.current.abort();
      transcribeAbortRef.current = null;
    }
  }, [abortInterimTranscription]);

  const releaseMediaStream = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop race
      }
    }
    mediaRecorderRef.current = null;

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop error
        }
      });
      mediaStreamRef.current = null;
      lastMicReleaseTimeRef.current = Date.now();
    }
    setIsUsingRecorderFallback(false);
  }, []);

  const stopAllCapture = useCallback(() => {
    discardSessionRef.current = true;
    clearSubmitDelay();
    abortTranscription();
    clearTimersAndVad();
    releaseMediaStream();
    setIsCapturingCommand(false);
    setIsAmbientCapture(false);
    setIsTranscribingAudio(false);
  }, [abortTranscription, clearSubmitDelay, clearTimersAndVad, releaseMediaStream]);

  const requestTranscription = useCallback(
    async (blob: Blob, mimeType: string, signal?: AbortSignal): Promise<string> => {
      const base64Audio = await blobToBase64(blob);
      const response = await fetch('/api/os/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          audioBase64: base64Audio,
          mimeType: mimeType.split(';')[0] || 'audio/webm',
        }),
      });
      if (!response.ok) throw new Error('Transcription endpoint failed');
      const data = (await response.json()) as { transcript?: string };
      return (data.transcript || '').replace(WAKE_WORD_REGEX, '').trim();
    },
    []
  );

  /**
   * Smoothly resets the 3-second ambient silence countdown without tearing down the mic stream.
   */
  const extendAmbientWindow = useCallback(
    (windowMs = 3000) => {
      if (!isCapturingCommand || speechDetectedRef.current || latestTranscriptRef.current.trim().length > 0) {
        return;
      }
      if (noSpeechTimerRef.current) {
        window.clearTimeout(noSpeechTimerRef.current);
      }
      setAmbientWindowKey((k) => k + 1);
      noSpeechTimerRef.current = window.setTimeout(() => {
        if (!speechDetectedRef.current && !submittedForSessionRef.current && !editingLockedRef.current) {
          stopAllCapture();
        }
      }, windowMs);
    },
    [isCapturingCommand, stopAllCapture]
  );

  const finishRecorderCaptureNow = useCallback(() => {
    clearTimersAndVad();
    speechDetectedRef.current = true;
    discardSessionRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        stopAllCapture();
      }
    }
  }, [clearTimersAndVad, stopAllCapture]);

  /**
   * Starts a completely silent voice capture session (zero OS beeps or chimes on start or receipt).
   * - Uses getUserMedia + MediaRecorder + zero-output AnalyserNode VAD + Gemini Transcribe 1.
   * - When `ambientWindowMs` is provided (e.g. 3000ms), silently closes if no voice arrives in 3s.
   * - Once speech starts, streams discrete interim transcripts and holds the completed transcript for 0.5s before executing.
   */
  const startManualCapture = useCallback(
    (captureOptions?: ManualCaptureOptions) => {
      const ambientWindowMs = captureOptions?.ambientWindowMs;
      const silentFallback = Boolean(captureOptions?.silentFallback);

      stopAllCapture();

      const mySessionId = ++sessionIdRef.current;
      silentFallbackRef.current = silentFallback;
      isAmbientSessionRef.current = Boolean(ambientWindowMs);
      editingLockedRef.current = false;
      discardSessionRef.current = false;
      speechDetectedRef.current = false;
      submittedForSessionRef.current = false;
      latestTranscriptRef.current = '';
      interimInFlightRef.current = false;
      lastInterimAtRef.current = 0;
      setLiveTranscript('');
      setIsReviewingTranscript(false);
      setIsAmbientCapture(Boolean(ambientWindowMs));

      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        stopAllCapture();
        if (!silentFallback) onFallbackRef.current();
        return;
      }

      const startSilentPipeline = async () => {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });

          if (mySessionId !== sessionIdRef.current || editingLockedRef.current) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }

          mediaStreamRef.current = stream;
          audioChunksRef.current = [];

          const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
            ? 'audio/webm;codecs=opus'
            : MediaRecorder.isTypeSupported('audio/mp4')
              ? 'audio/mp4'
              : '';

          const recorder = preferredMime
            ? new MediaRecorder(stream, { mimeType: preferredMime })
            : new MediaRecorder(stream);
          mediaRecorderRef.current = recorder;

          const activeMime = recorder.mimeType || preferredMime || 'audio/webm';
          setIsCapturingCommand(true);
          setIsUsingRecorderFallback(false);

          recorder.ondataavailable = (ev: BlobEvent) => {
            if (ev.data && ev.data.size > 0) {
              audioChunksRef.current.push(ev.data);
            }
          };

          recorder.onstop = async () => {
            const chunks = [...audioChunksRef.current];
            audioChunksRef.current = [];
            clearTimersAndVad();
            abortInterimTranscription();
            releaseMediaStream();
            setIsCapturingCommand(false);

            if (
              mySessionId !== sessionIdRef.current ||
              editingLockedRef.current ||
              discardSessionRef.current ||
              chunks.length === 0
            ) {
              setIsAmbientCapture(false);
              return;
            }

            // In ambient 3-second mode, if no speech was detected, exit silently with zero network call
            if (isAmbientSessionRef.current && !speechDetectedRef.current) {
              setIsAmbientCapture(false);
              return;
            }

            const blob = new Blob(chunks, { type: activeMime });
            if (blob.size < 450) {
              setIsAmbientCapture(false);
              return;
            }

            const controller = new AbortController();
            transcribeAbortRef.current = controller;
            setIsTranscribingAudio(true);

            try {
              const cleaned = await requestTranscription(blob, activeMime, controller.signal);
              if (
                mySessionId !== sessionIdRef.current ||
                editingLockedRef.current ||
                discardSessionRef.current
              ) {
                return;
              }
              if (cleaned) {
                latestTranscriptRef.current = cleaned;
                setLiveTranscript(cleaned);
                setIsTranscribingAudio(false);
                setIsReviewingTranscript(true);

                // Leave a clean 0.5s review gap so the full transcript renders visibly before the action runs
                submitDelayTimerRef.current = window.setTimeout(() => {
                  submitDelayTimerRef.current = null;
                  if (
                    mySessionId !== sessionIdRef.current ||
                    editingLockedRef.current ||
                    discardSessionRef.current
                  ) {
                    return;
                  }
                  submittedForSessionRef.current = true;
                  setIsReviewingTranscript(false);
                  setIsAmbientCapture(false);
                  onFinalRef.current(cleaned);
                }, POST_TRANSCRIPT_REVIEW_MS);
              } else {
                setIsTranscribingAudio(false);
                setIsAmbientCapture(false);
                if (!silentFallbackRef.current) onFallbackRef.current();
              }
            } catch {
              if (mySessionId === sessionIdRef.current) {
                setIsTranscribingAudio(false);
                setIsReviewingTranscript(false);
                setIsAmbientCapture(false);
                if (!editingLockedRef.current && !silentFallbackRef.current) {
                  onFallbackRef.current();
                }
              }
            } finally {
              if (transcribeAbortRef.current === controller) {
                transcribeAbortRef.current = null;
              }
            }
          };

          // Collect 150ms timeslices for lower-latency live interim previews
          recorder.start(150);

          if (ambientWindowMs && ambientWindowMs > 0) {
            setAmbientWindowKey((k) => k + 1);
            noSpeechTimerRef.current = window.setTimeout(() => {
              if (
                mySessionId === sessionIdRef.current &&
                !speechDetectedRef.current &&
                !submittedForSessionRef.current &&
                !editingLockedRef.current
              ) {
                stopAllCapture();
              }
            }, ambientWindowMs);
          }

          // Safety ceiling so microphone never stays open indefinitely
          maxRecordTimerRef.current = window.setTimeout(() => {
            if (
              mySessionId === sessionIdRef.current &&
              mediaRecorderRef.current &&
              mediaRecorderRef.current.state === 'recording'
            ) {
              if (!speechDetectedRef.current && isAmbientSessionRef.current) {
                stopAllCapture();
              } else {
                mediaRecorderRef.current.stop();
              }
            }
          }, 14000);

          // Set up silent zero-output Web Audio AnalyserNode for adaptive Voice Activity Detection
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

          if (AudioCtx) {
            try {
              const ctx = new AudioCtx();
              audioCtxRef.current = ctx;
              if (ctx.state === 'suspended') {
                void ctx.resume().catch(() => {});
              }
              const source = ctx.createMediaStreamSource(stream);
              const analyser = ctx.createAnalyser();
              analyser.fftSize = 512;
              // Connect ONLY to analyser (never to ctx.destination) -> 0 dB speaker output, zero chimes/clicks
              source.connect(analyser);

              const samples = new Uint8Array(analyser.fftSize);
              let calibrationCount = 0;
              let baselineSum = 0;
              let baselineRms = 0.01;
              let consecutiveSpeechFrames = 0;
              let speechStartAt = 0;
              let lastVoiceAt = 0;
              let pauseNotified = false;

              const postSpeechPauseMs = Math.min(
                Math.max(speechPauseMsRef.current - 1600, 650),
                1000
              );

              vadIntervalRef.current = window.setInterval(() => {
                if (mySessionId !== sessionIdRef.current || editingLockedRef.current) return;
                if (ctx.state !== 'running') return;

                analyser.getByteTimeDomainData(samples);
                let sumSq = 0;
                for (let i = 0; i < samples.length; i++) {
                  const normalized = (samples[i] - 128) / 128;
                  sumSq += normalized * normalized;
                }
                const rms = Math.sqrt(sumSq / samples.length);

                if (calibrationCount < 3) {
                  calibrationCount += 1;
                  baselineSum += rms;
                  baselineRms = Math.min(0.03, Math.max(0.004, baselineSum / calibrationCount));
                  return;
                }

                const speechThreshold = Math.max(0.018, Math.min(0.055, baselineRms * 2.2 + 0.012));
                const now = Date.now();

                if (rms >= speechThreshold) {
                  consecutiveSpeechFrames += 1;
                  lastVoiceAt = now;
                  if (pauseNotified) {
                    pauseNotified = false;
                    setPauseCountdownKey(0);
                  }

                  if (!speechDetectedRef.current && consecutiveSpeechFrames >= 2) {
                    speechDetectedRef.current = true;
                    speechStartAt = now;
                    // Speech started -> cancel the 3-second ambient idle dismiss timer
                    if (noSpeechTimerRef.current) {
                      window.clearTimeout(noSpeechTimerRef.current);
                      noSpeechTimerRef.current = null;
                      setAmbientWindowKey(0);
                    }
                  }
                } else {
                  consecutiveSpeechFrames = 0;
                  if (!speechDetectedRef.current) {
                    // Gently adapt noise floor while quiet
                    baselineRms = baselineRms * 0.92 + Math.min(0.03, rms) * 0.08;
                  }
                }

                // Trigger non-blocking, responsive live interim transcript while speaking
                if (
                  speechDetectedRef.current &&
                  !interimInFlightRef.current &&
                  now - speechStartAt >= 450 &&
                  now - lastInterimAtRef.current >= 700 &&
                  audioChunksRef.current.length >= 2
                ) {
                  const snapBlob = new Blob([...audioChunksRef.current], { type: activeMime });
                  if (snapBlob.size >= 600) {
                    interimInFlightRef.current = true;
                    lastInterimAtRef.current = now;
                    const interimController = new AbortController();
                    interimAbortRef.current = interimController;
                    void requestTranscription(snapBlob, activeMime, interimController.signal)
                      .then((partial) => {
                        if (
                          mySessionId === sessionIdRef.current &&
                          !editingLockedRef.current &&
                          !submittedForSessionRef.current &&
                          !discardSessionRef.current &&
                          partial
                        ) {
                          latestTranscriptRef.current = partial;
                          setLiveTranscript(partial);
                        }
                      })
                      .catch(() => {})
                      .finally(() => {
                        if (interimAbortRef.current === interimController) {
                          interimAbortRef.current = null;
                        }
                        interimInFlightRef.current = false;
                      });
                  }
                }

                // Detect natural end-of-speech pause -> silently stop recorder and finalize
                if (speechDetectedRef.current && lastVoiceAt > 0) {
                  const silentFor = now - lastVoiceAt;
                  if (silentFor >= 300 && !pauseNotified) {
                    pauseNotified = true;
                    setPauseCountdownKey((k) => k + 1);
                  }
                  if (silentFor >= postSpeechPauseMs) {
                    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
                      mediaRecorderRef.current.stop();
                    }
                  }
                }
              }, 60);
            } catch {
              // If Web Audio analyser fails, allow manual Done button in full view
              setIsUsingRecorderFallback(true);
            }
          } else {
            setIsUsingRecorderFallback(true);
          }
        } catch {
          if (mySessionId === sessionIdRef.current) {
            stopAllCapture();
            if (!silentFallbackRef.current) onFallbackRef.current();
          }
        }
      };

      void startSilentPipeline();
    },
    [abortInterimTranscription, clearTimersAndVad, releaseMediaStream, requestTranscription, stopAllCapture]
  );

  const pauseForManualEdit = useCallback(() => {
    editingLockedRef.current = true;
    stopAllCapture();
  }, [stopAllCapture]);

  const cancelCapture = useCallback(() => {
    editingLockedRef.current = false;
    submittedForSessionRef.current = false;
    latestTranscriptRef.current = '';
    stopAllCapture();
    setLiveTranscript('');
  }, [stopAllCapture]);

  useEffect(() => {
    return () => {
      stopAllCapture();
    };
  }, [stopAllCapture]);

  // Brief voice reply helper: honors Spoken Clarifications toggle (silent by default) and supports force=true for explicit Read Aloud clicks
  const speakBrief = useCallback(
    async (text: string, speakOptions?: { force?: boolean }) => {
      if (!text || volume <= 0 || (!speakOptions?.force && !voiceReplies)) return;

      const elapsedSinceMicRelease = Date.now() - lastMicReleaseTimeRef.current;
      if (elapsedSinceMicRelease < 240) {
        await new Promise((resolve) => setTimeout(resolve, 240 - elapsedSinceMicRelease));
      }

      try {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 3800);
        try {
          const res = await fetch('/api/os/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({ text }),
          });
          if (res.ok) {
            const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
            if (data.audioBase64) {
              const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
              audio.volume = Math.min(1, Math.max(0, volume / 100));
              await audio.play();
              return;
            }
          }
        } finally {
          window.clearTimeout(timeoutId);
        }
      } catch {
        // Fall through silently
      }

      if ('speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(text);
          utter.lang = speechLanguageRef.current || 'en-US';
          utter.volume = Math.min(1, Math.max(0, volume / 100));
          utter.rate = 1.02;
          window.speechSynthesis.speak(utter);
        } catch {
          // Ignore browser TTS error silently
        }
      }
    },
    [voiceReplies, volume]
  );

  return {
    isCapturingCommand,
    isAmbientCapture,
    isUsingRecorderFallback,
    isTranscribingAudio,
    isReviewingTranscript,
    liveTranscript,
    pauseCountdownKey,
    ambientWindowKey,
    setLiveTranscript,
    startManualCapture,
    extendAmbientWindow,
    finishRecorderCaptureNow,
    pauseForManualEdit,
    cancelCapture,
    speakBrief,
  };
}