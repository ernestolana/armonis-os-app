import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

const WAKE_WORD_REGEX = /^\s*(armon[ií]a|harmonia)[,:\s]*/i;
const SPEECH_PAUSE_SUBMIT_MS = 2500;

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
    voiceReplies = true,
    onFinalUtterance,
    onMicUnavailableFallback,
  } = options;

  const [isCapturingCommand, setIsCapturingCommand] = useState(false);
  const [isUsingRecorderFallback, setIsUsingRecorderFallback] = useState(false);
  const [isTranscribingAudio, setIsTranscribingAudio] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [pauseCountdownKey, setPauseCountdownKey] = useState(0);

  // Store callbacks & dynamic voice settings in refs so parent re-renders NEVER tear down microphone streams
  const onFinalRef = useRef(onFinalUtterance);
  const onFallbackRef = useRef(onMicUnavailableFallback);
  const speechPauseMsRef = useRef(speechPauseMs);
  const speechLanguageRef = useRef(speechLanguage);
  onFinalRef.current = onFinalUtterance;
  onFallbackRef.current = onMicUnavailableFallback;
  speechPauseMsRef.current = speechPauseMs;
  speechLanguageRef.current = speechLanguage;

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const silenceTimerRef = useRef<number | null>(null);
  const maxRecordTimerRef = useRef<number | null>(null);
  const editingLockedRef = useRef(false);
  const latestTranscriptRef = useRef('');
  const submittedForSessionRef = useRef(false);
  const lastMicReleaseTimeRef = useRef(0);

  const clearTimers = useCallback(() => {
    if (silenceTimerRef.current) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (maxRecordTimerRef.current) {
      window.clearTimeout(maxRecordTimerRef.current);
      maxRecordTimerRef.current = null;
    }
    setPauseCountdownKey(0);
  }, []);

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

  const releaseSpeechRecognition = useCallback(() => {
    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Ignore stop race
      }
      lastMicReleaseTimeRef.current = Date.now();
    }
  }, []);

  const stopAllCapture = useCallback(() => {
    clearTimers();
    releaseSpeechRecognition();
    releaseMediaStream();
    setIsCapturingCommand(false);
  }, [clearTimers, releaseMediaStream, releaseSpeechRecognition]);

  /**
   * Fallback Audio Recorder -> Server-side Gemini 3.5 Transcribe (/api/os/transcribe)
   * Used only when browser Web Speech API is unavailable or blocked by a browser network service error.
   * Routes zero audio to speakers/headphones so headphone drivers never click or feedback.
   */
  const startRecorderFallback = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      stopAllCapture();
      onFallbackRef.current();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';

      const recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      setIsUsingRecorderFallback(true);
      setIsCapturingCommand(true);

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const mimeType = recorder.mimeType || 'audio/webm';
        const chunks = [...audioChunksRef.current];
        audioChunksRef.current = [];
        releaseMediaStream();
        setIsCapturingCommand(false);

        if (editingLockedRef.current || chunks.length === 0) return;
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size < 400) return;

        setIsTranscribingAudio(true);
        try {
          const base64Audio = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const res = String(reader.result || '');
              const commaIdx = res.indexOf(',');
              resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
            };
            reader.onerror = () => reject(new Error('Failed reading recorded audio'));
            reader.readAsDataURL(blob);
          });

          const response = await fetch('/api/os/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64: base64Audio, mimeType: mimeType.split(';')[0] }),
          });

          if (!response.ok) throw new Error('Transcription endpoint failed');
          const data = (await response.json()) as { transcript?: string };
          const cleaned = (data.transcript || '').replace(WAKE_WORD_REGEX, '').trim();
          if (cleaned && !editingLockedRef.current) {
            setLiveTranscript(cleaned);
            submittedForSessionRef.current = true;
            onFinalRef.current(cleaned);
          } else if (!editingLockedRef.current) {
            onFallbackRef.current();
          }
        } catch {
          if (!editingLockedRef.current) {
            onFallbackRef.current();
          }
        } finally {
          setIsTranscribingAudio(false);
        }
      };

      recorder.start();
      // Auto-finish recording after 7 seconds if user has not tapped Done yet
      maxRecordTimerRef.current = window.setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      }, 7000);
    } catch {
      stopAllCapture();
      onFallbackRef.current();
    }
  }, [releaseMediaStream, stopAllCapture]);

  const finishRecorderCaptureNow = useCallback(() => {
    clearTimers();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        stopAllCapture();
      }
    }
  }, [clearTimers, stopAllCapture]);

  /**
   * Starts a single clean voice capture session directly from the user's button tap.
   * Never runs in the background on the idle home screen and never loops rec.start() on onend,
   * eliminating headphone Bluetooth HFP/A2DP switching clicks and static.
   */
  const startManualCapture = useCallback(() => {
    stopAllCapture();
    editingLockedRef.current = false;
    submittedForSessionRef.current = false;
    latestTranscriptRef.current = '';
    setLiveTranscript('');

    const Win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = Win.SpeechRecognition || Win.webkitSpeechRecognition;

    if (!SpeechRec) {
      void startRecorderFallback();
      return;
    }

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = speechLanguageRef.current || 'en-US';
    recognitionRef.current = rec;

    rec.onresult = (event: SpeechRecognitionEventLike) => {
      if (editingLockedRef.current || submittedForSessionRef.current) return;

      // Accumulate all segments from index 0 so earlier words are never dropped mid-sentence
      let fullText = '';
      for (let i = 0; i < event.results.length; i++) {
        fullText += event.results[i][0].transcript;
      }

      const trimmed = fullText.trim();
      if (!trimmed) return;
      const cleaned = trimmed.replace(WAKE_WORD_REGEX, '').trim() || trimmed;

      latestTranscriptRef.current = cleaned;
      setLiveTranscript(cleaned);

      // A pause of 2.5 seconds after speech signals the action is complete;
      // tapping the live transcript cancels this timer and opens the keyboard for correction.
      if (silenceTimerRef.current) {
        window.clearTimeout(silenceTimerRef.current);
      }
      setPauseCountdownKey((k) => k + 1);
      silenceTimerRef.current = window.setTimeout(() => {
        if (!editingLockedRef.current && !submittedForSessionRef.current && latestTranscriptRef.current.length > 1) {
          submittedForSessionRef.current = true;
          const finalCommand = latestTranscriptRef.current;
          stopAllCapture();
          onFinalRef.current(finalCommand);
        }
      }, speechPauseMsRef.current);
    };

    rec.onerror = (ev: { error: string }) => {
      if (editingLockedRef.current || submittedForSessionRef.current) return;

      if (ev.error === 'no-speech' || ev.error === 'aborted') {
        releaseSpeechRecognition();
        setIsCapturingCommand(false);
        return;
      }

      // Browser blocked Web Speech cloud service (e.g. Brave/Chromium/iframe), try MediaRecorder -> Gemini 3.5 Transcribe
      if (ev.error === 'network' || ev.error === 'service-not-allowed') {
        releaseSpeechRecognition();
        void startRecorderFallback();
        return;
      }

      // Microphone permission explicitly denied
      stopAllCapture();
      editingLockedRef.current = true;
      onFallbackRef.current();
    };

    rec.onend = () => {
      // Do NOT auto-restart rec.start() in a loop (prevents headphone driver pops/clicks)
      recognitionRef.current = null;
      lastMicReleaseTimeRef.current = Date.now();
      setIsCapturingCommand(false);

      // If recognition ends early while we have a transcript, preserve the 2.5s pause window
      // so the user always has time to read the live transcription and tap to correct if needed.
      if (
        !editingLockedRef.current &&
        !submittedForSessionRef.current &&
        latestTranscriptRef.current.trim().length > 1 &&
        !silenceTimerRef.current
      ) {
        setPauseCountdownKey((k) => k + 1);
        silenceTimerRef.current = window.setTimeout(() => {
          if (!editingLockedRef.current && !submittedForSessionRef.current && latestTranscriptRef.current.trim().length > 1) {
            submittedForSessionRef.current = true;
            const finalCommand = latestTranscriptRef.current.trim();
            clearTimers();
            onFinalRef.current(finalCommand);
          }
        }, speechPauseMsRef.current);
      }
    };

    try {
      rec.start();
      setIsCapturingCommand(true);
    } catch {
      releaseSpeechRecognition();
      void startRecorderFallback();
    }
  }, [clearTimers, releaseSpeechRecognition, startRecorderFallback, stopAllCapture]);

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

  // Cleanup all audio resources on unmount
  useEffect(() => {
    return () => {
      stopAllCapture();
    };
  }, [stopAllCapture]);

  const speakBrief = useCallback(
    async (text: string) => {
      if (!text || volume <= 0 || !voiceReplies) return;

      // Ensure microphone hardware has fully released before playing output audio
      // so Bluetooth headphones cleanly switch from HFP back to A2DP without static bursts
      const elapsedSinceMicRelease = Date.now() - lastMicReleaseTimeRef.current;
      if (elapsedSinceMicRelease < 240) {
        await new Promise((resolve) => setTimeout(resolve, 240 - elapsedSinceMicRelease));
      }

      // Primary: server-side Gemini 3.8 Flash-Lite TTS (unary WAV) with fast timeout,
      // falling back cleanly to browser Web Speech if unavailable or autoplay-blocked.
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
        // Fall through to local browser speech synthesis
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
    isUsingRecorderFallback,
    isTranscribingAudio,
    liveTranscript,
    pauseCountdownKey,
    setLiveTranscript,
    startManualCapture,
    finishRecorderCaptureNow,
    pauseForManualEdit,
    cancelCapture,
    speakBrief,
  };
}