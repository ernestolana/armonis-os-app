import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  ImagePlus,
  Languages,
  Mic,
  MicOff,
  Radio,
  ScanLine,
  Sparkles,
  Square,
  SwitchCamera,
  Timer,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import type {
  CameraFacingMode,
  CameraLaunchDirective,
  CameraLaunchMode,
  SpeechLanguageCode,
  VisionAnalysisMode,
  VisionAnalysisResponse,
  VisionFrameInput,
} from '../../shared/types';

interface CameraOverlayProps {
  launchDirective: CameraLaunchDirective;
  speechLanguage: SpeechLanguageCode;
  onTriggerHaptic: (durationMs?: number) => void;
  onSpeakText: (text: string) => Promise<void>;
  onClose: () => void;
}

interface CapturedMediaItem {
  id: string;
  kind: 'photo' | 'video';
  previewUrl: string;
  thumbUrl: string;
  frames: VisionFrameInput[];
  capturedAt: number;
  durationSec?: number;
}

const TARGET_LANGUAGES = [
  'English',
  'Spanish',
  'French',
  'German',
  'Portuguese',
  'Italian',
  'Japanese',
] as const;

const MAX_CAPTURE_WIDTH = 1024;
const LIVE_TRANSLATE_WIDTH = 768;

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function captureFrameFromVideoElement(
  video: HTMLVideoElement,
  maxWidth: number,
  mirror: boolean,
  zoomFactor = 1
): { dataUrl: string; frame: VisionFrameInput } | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  const cropW = vw / zoomFactor;
  const cropH = vh / zoomFactor;
  const sx = (vw - cropW) / 2;
  const sy = (vh - cropH) / 2;

  const scale = Math.min(1, maxWidth / cropW);
  const cw = Math.max(1, Math.round(cropW * scale));
  const ch = Math.max(1, Math.round(cropH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (mirror) {
    ctx.translate(cw, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, cw, ch);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
  const base64 = dataUrl.split(',')[1] || '';
  if (!base64) return null;
  return {
    dataUrl,
    frame: { imageBase64: base64, mimeType: 'image/jpeg' },
  };
}

async function extractVideoKeyframes(blobUrl: string): Promise<{
  frames: VisionFrameInput[];
  thumbUrl: string;
}> {
  return new Promise((resolve) => {
    const vid = document.createElement('video');
    vid.src = blobUrl;
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = 'auto';

    const finish = (frames: VisionFrameInput[], thumbUrl: string) => {
      vid.src = '';
      resolve({ frames, thumbUrl });
    };

    const failTimer = window.setTimeout(() => finish([], ''), 6000);

    vid.onloadedmetadata = async () => {
      const duration = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 1;
      const samplePoints =
        duration > 1.2 ? [0.15, duration * 0.5, Math.max(0.2, duration - 0.15)] : [0.1];
      const frames: VisionFrameInput[] = [];
      let thumbUrl = '';

      for (const t of samplePoints) {
        await new Promise<void>((seekResolve) => {
          const onSeeked = () => {
            vid.removeEventListener('seeked', onSeeked);
            seekResolve();
          };
          vid.addEventListener('seeked', onSeeked);
          try {
            vid.currentTime = Math.min(duration, Math.max(0, t));
          } catch {
            vid.removeEventListener('seeked', onSeeked);
            seekResolve();
          }
          window.setTimeout(() => {
            vid.removeEventListener('seeked', onSeeked);
            seekResolve();
          }, 1200);
        });
        const captured = captureFrameFromVideoElement(vid, LIVE_TRANSLATE_WIDTH, false, 1);
        if (captured) {
          if (!thumbUrl) thumbUrl = captured.dataUrl;
          frames.push(captured.frame);
        }
      }
      window.clearTimeout(failTimer);
      finish(frames, thumbUrl);
    };

    vid.onerror = () => {
      window.clearTimeout(failTimer);
      finish([], '');
    };
  });
}

async function resizeUploadedFileToFrame(file: File): Promise<{
  dataUrl: string;
  frame: VisionFrameInput;
} | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, MAX_CAPTURE_WIDTH / Math.max(img.width, img.height, 1));
        const cw = Math.max(1, Math.round(img.width * scale));
        const ch = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, cw, ch);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        const base64 = dataUrl.split(',')[1] || '';
        resolve(base64 ? { dataUrl, frame: { imageBase64: base64, mimeType: 'image/jpeg' } } : null);
      };
      img.onerror = () => resolve(null);
      img.src = String(reader.result || '');
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

export const CameraOverlay: React.FC<CameraOverlayProps> = ({
  launchDirective,
  speechLanguage,
  onTriggerHaptic,
  onSpeakText,
  onClose,
}) => {
  const [mode, setMode] = useState<CameraLaunchMode>(launchDirective.mode);
  const [facingMode, setFacingMode] = useState<CameraFacingMode>(launchDirective.facingMode);
  const [targetLanguage, setTargetLanguage] = useState<string>(
    launchDirective.targetLanguage || 'English'
  );
  const [zoom, setZoom] = useState<number>(1);
  const [timerEnabled, setTimerEnabled] = useState<boolean>(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [shutterFlash, setShutterFlash] = useState<boolean>(false);

  // Camera stream status
  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string>('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Video recording state
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordSeconds, setRecordSeconds] = useState<number>(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  // Session captures & active review item
  const [gallery, setGallery] = useState<CapturedMediaItem[]>([]);
  const [activeCapture, setActiveCapture] = useState<CapturedMediaItem | null>(null);

  // Live Translate & Vision Q&A state
  const [liveTranslateOn, setLiveTranslateOn] = useState<boolean>(
    launchDirective.mode === 'translate'
  );
  const [liveTranslation, setLiveTranslation] = useState<VisionAnalysisResponse | null>(null);
  const [visionResult, setVisionResult] = useState<VisionAnalysisResponse | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [visionError, setVisionError] = useState<string>('');
  const [questionDraft, setQuestionDraft] = useState<string>(launchDirective.initialPrompt || '');
  const [copiedFlag, setCopiedFlag] = useState<boolean>(false);
  const [isListeningQuestion, setIsListeningQuestion] = useState<boolean>(false);

  const inFlightAnalysisRef = useRef<boolean>(false);
  const autoCaptureHandledRef = useRef<boolean>(false);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);
  const galleryBlobUrlsRef = useRef<string[]>([]);

  const stopCameraStream = useCallback(() => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop errors during teardown
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
    setIsRecording(false);
  }, []);

  // Initialize / switch Main vs Selfie camera whenever facingMode changes or returning from review
  useEffect(() => {
    if (activeCapture) {
      stopCameraStream();
      return;
    }
    let cancelled = false;

    async function startStream() {
      stopCameraStream();
      setCameraError('');
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera hardware is unavailable in this browser. Upload a photo below to use Vision & Translate.');
        return;
      }

      const wantAudio = mode === 'video';
      const tryConstraints: MediaStreamConstraints[] = [
        {
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: wantAudio,
        },
        {
          video: { facingMode },
          audio: false,
        },
        {
          video: true,
          audio: false,
        },
      ];

      let acquired: MediaStream | null = null;
      for (const constraints of tryConstraints) {
        try {
          acquired = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch {
          // Try next fallback constraint
        }
      }

      if (cancelled) {
        acquired?.getTracks().forEach((t) => t.stop());
        return;
      }

      if (!acquired) {
        setCameraError('Camera permission was denied or no camera was detected. You can still upload any photo below.');
        return;
      }

      streamRef.current = acquired;
      if (videoRef.current) {
        videoRef.current.srcObject = acquired;
        try {
          await videoRef.current.play();
        } catch {
          // Autoplay handled by muted playsInline
        }
      }
      setCameraReady(true);
    }

    void startStream();

    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [activeCapture, facingMode, mode, stopCameraStream]);

  // Revoke recorded video blob URLs on unmount
  useEffect(() => {
    return () => {
      speechRecRef.current?.stop();
      galleryBlobUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const runVisionRequest = useCallback(
    async (
      analysisMode: VisionAnalysisMode,
      frames: VisionFrameInput[],
      opts?: { question?: string; isLiveOverlay?: boolean; previousAnswer?: string }
    ) => {
      if (!frames.length || inFlightAnalysisRef.current) return;
      inFlightAnalysisRef.current = true;
      setIsAnalyzing(true);
      setVisionError('');

      try {
        const resp = await fetch('/api/os/vision', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: analysisMode,
            frames,
            question: opts?.question,
            targetLanguage,
            previousAnswer: opts?.previousAnswer,
          }),
        });
        if (!resp.ok) {
          const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `HTTP ${resp.status}`);
        }
        const data = (await resp.json()) as VisionAnalysisResponse;
        if (opts?.isLiveOverlay) {
          setLiveTranslation(data);
        } else {
          setVisionResult(data);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Vision request failed';
        setVisionError(msg);
      } finally {
        inFlightAnalysisRef.current = false;
        setIsAnalyzing(false);
      }
    },
    [targetLanguage]
  );

  // Capture a still photo from the live viewfinder
  const capturePhotoNow = useCallback(
    (autoRunMode?: VisionAnalysisMode, autoQuestion?: string) => {
      const video = videoRef.current;
      if (!video || !cameraReady) return;
      const captured = captureFrameFromVideoElement(
        video,
        MAX_CAPTURE_WIDTH,
        facingMode === 'user',
        zoom
      );
      if (!captured) return;

      onTriggerHaptic(18);
      setShutterFlash(true);
      window.setTimeout(() => setShutterFlash(false), 180);

      const item: CapturedMediaItem = {
        id: `photo-${Date.now()}`,
        kind: 'photo',
        previewUrl: captured.dataUrl,
        thumbUrl: captured.dataUrl,
        frames: [captured.frame],
        capturedAt: Date.now(),
      };
      setGallery((prev) => [item, ...prev].slice(0, 10));
      setVisionResult(null);
      setVisionError('');
      setActiveCapture(item);

      if (autoRunMode) {
        void runVisionRequest(autoRunMode, item.frames, { question: autoQuestion });
      }
    },
    [cameraReady, facingMode, onTriggerHaptic, runVisionRequest, zoom]
  );

  // Start or stop video recording
  const toggleVideoRecording = useCallback(() => {
    if (isRecording) {
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setIsRecording(false);
      onTriggerHaptic(15);
      return;
    }

    const stream = streamRef.current;
    if (!stream || typeof MediaRecorder === 'undefined') {
      setCameraError('Video recording is not supported in this browser.');
      return;
    }

    recordedChunksRef.current = [];
    const preferredTypes = ['video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4'];
    const supportedType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t));

    try {
      const recorder = supportedType
        ? new MediaRecorder(stream, { mimeType: supportedType })
        : new MediaRecorder(stream);

      const startStamp = Date.now();
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const mime = recorder.mimeType || 'video/webm';
        const blob = new Blob(recordedChunksRef.current, { type: mime });
        if (blob.size === 0) return;
        const blobUrl = URL.createObjectURL(blob);
        galleryBlobUrlsRef.current.push(blobUrl);
        const durationSec = Math.max(1, Math.round((Date.now() - startStamp) / 1000));

        const { frames, thumbUrl } = await extractVideoKeyframes(blobUrl);
        const item: CapturedMediaItem = {
          id: `video-${Date.now()}`,
          kind: 'video',
          previewUrl: blobUrl,
          thumbUrl: thumbUrl || '',
          frames,
          capturedAt: Date.now(),
          durationSec,
        };
        setGallery((prev) => [item, ...prev].slice(0, 10));
        setVisionResult(null);
        setVisionError('');
        setActiveCapture(item);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      setRecordSeconds(0);
      onTriggerHaptic(22);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setCameraError('Could not start video recorder on this device.');
    }
  }, [isRecording, onTriggerHaptic]);

  // Translate current viewfinder frame directly (Live Translate mode)
  const translateLiveFrame = useCallback(() => {
    const video = videoRef.current;
    if (!video || !cameraReady || inFlightAnalysisRef.current) return;
    const captured = captureFrameFromVideoElement(
      video,
      LIVE_TRANSLATE_WIDTH,
      facingMode === 'user',
      zoom
    );
    if (!captured) return;
    void runVisionRequest('translate', [captured.frame], { isLiveOverlay: true });
  }, [cameraReady, facingMode, runVisionRequest, zoom]);

  // Debounced Live Auto-Translate interval (every 5s while enabled in Translate viewfinder)
  useEffect(() => {
    if (mode !== 'translate' || !liveTranslateOn || !cameraReady || activeCapture) return;
    const initialTimer = window.setTimeout(() => {
      translateLiveFrame();
    }, 900);
    const interval = window.setInterval(() => {
      translateLiveFrame();
    }, 5200);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [activeCapture, cameraReady, liveTranslateOn, mode, translateLiveFrame]);

  // Auto-capture once stream locks when launched via "Take a photo" / "Take a selfie" / "Record a video"
  useEffect(() => {
    if (!cameraReady || activeCapture || autoCaptureHandledRef.current || !launchDirective.autoCapture) {
      return;
    }
    autoCaptureHandledRef.current = true;
    const delayTimer = window.setTimeout(() => {
      if (launchDirective.mode === 'video') {
        toggleVideoRecording();
      } else if (launchDirective.mode === 'photo') {
        capturePhotoNow();
      }
    }, 650);
    return () => window.clearTimeout(delayTimer);
  }, [activeCapture, cameraReady, capturePhotoNow, launchDirective, toggleVideoRecording]);

  // Shutter button handler across all 4 modes
  const handleShutterPress = () => {
    if (mode === 'video') {
      toggleVideoRecording();
      return;
    }
    if (mode === 'translate') {
      onTriggerHaptic(12);
      translateLiveFrame();
      return;
    }

    const executeCapture = () => {
      if (mode === 'lens') {
        const prompt = questionDraft.trim();
        const lower = prompt.toLowerCase();
        const lensMode: VisionAnalysisMode = prompt
          ? /\btranslat/.test(lower)
            ? 'translate'
            : /\b(scan|receipt|document|card|qr|code)\b/.test(lower)
              ? 'scan'
              : /\b(read|extract|ocr)\b/.test(lower)
                ? 'ocr'
                : /\b(identify|what\s+is)\b/.test(lower)
                  ? 'identify'
                  : 'ask'
          : 'describe';
        capturePhotoNow(lensMode, prompt || undefined);
      } else {
        capturePhotoNow();
      }
    };

    if (timerEnabled) {
      setCountdown(3);
      let remaining = 3;
      const tick = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          window.clearInterval(tick);
          setCountdown(null);
          executeCapture();
        } else {
          setCountdown(remaining);
        }
      }, 1000);
    } else {
      executeCapture();
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const converted = await resizeUploadedFileToFrame(file);
    if (!converted) {
      setVisionError('Could not read the selected image file.');
      return;
    }
    const item: CapturedMediaItem = {
      id: `upload-${Date.now()}`,
      kind: 'photo',
      previewUrl: converted.dataUrl,
      thumbUrl: converted.dataUrl,
      frames: [converted.frame],
      capturedAt: Date.now(),
    };
    setGallery((prev) => [item, ...prev].slice(0, 10));
    setVisionResult(null);
    setVisionError('');
    setActiveCapture(item);

    if (mode === 'translate') {
      void runVisionRequest('translate', item.frames);
    } else if (mode === 'lens') {
      void runVisionRequest(questionDraft.trim() ? 'ask' : 'describe', item.frames, {
        question: questionDraft.trim() || undefined,
      });
    }
  };

  const handleCopyText = async (text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFlag(true);
      window.setTimeout(() => setCopiedFlag(false), 1800);
    } catch {
      // Clipboard blocked in some iframe contexts
    }
  };

  const handleVoiceQuestion = () => {
    if (isListeningQuestion) {
      speechRecRef.current?.stop();
      setIsListeningQuestion(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) return;

    const rec = new SR();
    rec.lang = speechLanguage;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript?.trim() || '';
      if (spoken) {
        setQuestionDraft(spoken);
        if (activeCapture?.frames.length) {
          void runVisionRequest('ask', activeCapture.frames, {
            question: spoken,
            previousAnswer: visionResult?.answer,
          });
        }
      }
    };
    rec.onerror = () => setIsListeningQuestion(false);
    rec.onend = () => setIsListeningQuestion(false);
    speechRecRef.current = rec;
    setIsListeningQuestion(true);
    try {
      rec.start();
    } catch {
      setIsListeningQuestion(false);
    }
  };

  const handleDownloadCapture = (item: CapturedMediaItem) => {
    const a = document.createElement('a');
    a.href = item.previewUrl;
    a.download =
      item.kind === 'video'
        ? `armonia-video-${item.capturedAt}.webm`
        : `armonia-photo-${item.capturedAt}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div
      data-mic-busy={isRecording || isListeningQuestion ? 'true' : undefined}
      className="fixed inset-0 h-[100dvh] z-50 bg-[#05070d] text-white flex flex-col overflow-hidden animate-fade-up select-none"
    >
      {/* Hidden device image picker fallback */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleFileUpload(e)}
        className="hidden"
      />

      {/* VIEW A: CAPTURED PHOTO / VIDEO REVIEW & SCENE INTELLIGENCE */}
      {activeCapture ? (
        <div className="flex-1 max-w-[460px] w-full mx-auto flex flex-col h-full overflow-hidden">
          {/* Review Header */}
          <div className="flex items-center justify-between px-5 pt-6 pb-3">
            <button
              type="button"
              onClick={() => {
                setActiveCapture(null);
                setVisionResult(null);
                setVisionError('');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-light tracking-widest uppercase text-white/65 hover:text-white transition"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Camera</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleDownloadCapture(activeCapture)}
                className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-white/75 hover:text-white transition"
                aria-label="Save capture"
                title="Save to device"
              >
                <Download className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-white/50 hover:text-white transition"
                aria-label="Close camera"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Scrollable Captured Media + Vision Intelligence */}
          <div className="flex-1 overflow-y-auto no-scrollbar px-5 pb-6 space-y-4">
            {/* Preview Media */}
            <div className="relative rounded-3xl overflow-hidden bg-black ring-1 ring-white/10 max-h-[42vh] flex items-center justify-center">
              {activeCapture.kind === 'video' ? (
                <video
                  src={activeCapture.previewUrl}
                  controls
                  playsInline
                  autoPlay
                  loop
                  className="w-full max-h-[42vh] object-contain"
                />
              ) : (
                <img
                  src={activeCapture.previewUrl}
                  alt="Captured scene"
                  className="w-full max-h-[42vh] object-contain"
                />
              )}
              {activeCapture.kind === 'video' && activeCapture.durationSec && (
                <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full bg-black/65 backdrop-blur-md text-[10px] font-light tracking-wider text-white/90">
                  Video · {formatTimer(activeCapture.durationSec)} · {activeCapture.frames.length} keyframes
                </span>
              )}
            </div>

            {/* Session Gallery Strip */}
            {gallery.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
                {gallery.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setActiveCapture(g);
                      setVisionResult(null);
                      setVisionError('');
                    }}
                    className={`relative w-12 h-12 rounded-xl overflow-hidden shrink-0 ring-1 transition ${
                      g.id === activeCapture.id
                        ? 'ring-white scale-105'
                        : 'ring-white/15 opacity-60 hover:opacity-100'
                    }`}
                  >
                    {g.thumbUrl ? (
                      <img src={g.thumbUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full bg-white/10 flex items-center justify-center">
                        <Video className="w-4 h-4 text-white/60" />
                      </div>
                    )}
                    {g.kind === 'video' && (
                      <span className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-black/75 flex items-center justify-center">
                        <Video className="w-2 h-2 text-white" />
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}

            {/* Quick Multimodal Intelligence Actions */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] tracking-widest uppercase text-white/40">
                  Vision Actions
                </span>
                <select
                  aria-label="Translation target language"
                  value={targetLanguage}
                  onChange={(e) => setTargetLanguage(e.target.value)}
                  className="bg-white/[0.06] text-[11px] font-light text-white/80 rounded-lg px-2 py-1 outline-none"
                >
                  {TARGET_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang} className="bg-[#0b0e18] text-white">
                      Translate → {lang}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'describe', label: 'Describe', icon: Eye },
                    { id: 'translate', label: 'Translate', icon: Languages },
                    { id: 'ocr', label: 'Extract Text', icon: FileText },
                    { id: 'identify', label: 'Identify', icon: Sparkles },
                    { id: 'scan', label: 'Scan Doc', icon: ScanLine },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    disabled={isAnalyzing || activeCapture.frames.length === 0}
                    onClick={() => void runVisionRequest(id, activeCapture.frames)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-light transition disabled:opacity-45 ${
                      visionResult?.mode === id
                        ? 'bg-white text-[#0b0e18]'
                        : 'bg-white/[0.07] hover:bg-white/[0.15] text-white/85'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Ask About Captured Scene Input (Text or Voice) */}
            <div className="relative flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={questionDraft}
                  onChange={(e) => setQuestionDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && questionDraft.trim() && activeCapture.frames.length) {
                      void runVisionRequest('ask', activeCapture.frames, {
                        question: questionDraft.trim(),
                        previousAnswer: visionResult?.answer,
                      });
                    }
                  }}
                  placeholder={
                    activeCapture.kind === 'video'
                      ? 'Ask anything about this video...'
                      : 'Ask anything about this scene...'
                  }
                  className="w-full pl-4 pr-20 py-3 rounded-2xl bg-white/[0.06] text-sm font-light text-white placeholder:text-white/35 outline-none focus:ring-1 focus:ring-white/25"
                />
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleVoiceQuestion}
                    aria-label={isListeningQuestion ? 'Stop voice question' : 'Ask with voice'}
                    className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
                      isListeningQuestion
                        ? 'bg-rose-400/25 text-rose-200 animate-pulse'
                        : 'text-white/50 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {isListeningQuestion ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    disabled={!questionDraft.trim() || isAnalyzing || activeCapture.frames.length === 0}
                    onClick={() =>
                      void runVisionRequest('ask', activeCapture.frames, {
                        question: questionDraft.trim(),
                        previousAnswer: visionResult?.answer,
                      })
                    }
                    aria-label="Ask about scene"
                    className="w-8 h-8 rounded-full bg-white text-[#0b0e18] hover:bg-white/90 disabled:bg-white/15 disabled:text-white/35 flex items-center justify-center transition"
                  >
                    <ArrowUp className="w-4 h-4 stroke-[2.25]" />
                  </button>
                </div>
              </div>
            </div>

            {/* Loading / Error State */}
            {isAnalyzing && (
              <div className="rounded-2xl bg-white/[0.04] px-4 py-4 text-xs font-light text-white/65 flex items-center gap-2.5 animate-pulse">
                <Sparkles className="w-4 h-4 text-sky-200/85" />
                <span>Analyzing {activeCapture.kind === 'video' ? 'video keyframes' : 'captured scene'}...</span>
              </div>
            )}

            {visionError && (
              <div className="rounded-2xl bg-rose-500/10 border border-rose-400/20 px-4 py-3 text-xs font-light text-rose-200">
                {visionError}
              </div>
            )}

            {/* Structured Vision Result Card */}
            {visionResult && !isAnalyzing && (
              <div className="rounded-3xl bg-white/[0.045] p-4 space-y-3.5 animate-fade-up">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[10px] tracking-widest uppercase text-sky-200/75">
                      {visionResult.mode === 'translate' && visionResult.detectedLanguage
                        ? `${visionResult.detectedLanguage} → ${visionResult.targetLanguage || targetLanguage}`
                        : visionResult.title}
                    </div>
                    {visionResult.mode === 'translate' && (
                      <div className="text-sm font-normal text-white/95 mt-0.5">{visionResult.title}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        void onSpeakText(
                          visionResult.translatedText || visionResult.answer || visionResult.extractedText || ''
                        )
                      }
                      className="p-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.15] text-white/70 hover:text-white transition"
                      aria-label="Read aloud"
                      title="Read aloud"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(
                          visionResult.translatedText || visionResult.extractedText || visionResult.answer
                        )
                      }
                      className="p-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.15] text-white/70 hover:text-white transition"
                      aria-label="Copy text"
                      title="Copy result"
                    >
                      {copiedFlag ? (
                        <Check className="w-3.5 h-3.5 text-emerald-300" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <p className="text-sm font-light leading-relaxed text-white/90 whitespace-pre-line">
                  {visionResult.answer}
                </p>

                {visionResult.translatedText && (
                  <div className="rounded-2xl bg-white/[0.04] p-3 space-y-1">
                    <div className="text-[10px] tracking-widest uppercase text-white/40">
                      Translation ({visionResult.targetLanguage || targetLanguage})
                    </div>
                    <p className="text-sm font-light text-white/95 whitespace-pre-line">
                      {visionResult.translatedText}
                    </p>
                  </div>
                )}

                {visionResult.translations && visionResult.translations.length > 0 && (
                  <div className="space-y-1.5 pt-0.5">
                    {visionResult.translations.map((pair, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl bg-white/[0.03] px-3 py-2 text-xs font-light space-y-0.5"
                      >
                        <div className="text-white/45">{pair.original}</div>
                        <div className="text-white/95">{pair.translated}</div>
                      </div>
                    ))}
                  </div>
                )}

                {visionResult.extractedText && visionResult.mode !== 'translate' && (
                  <div className="rounded-2xl bg-black/35 p-3 space-y-1">
                    <div className="text-[10px] tracking-widest uppercase text-white/40">
                      Extracted Text
                    </div>
                    <p className="text-xs font-light text-white/80 whitespace-pre-wrap select-text">
                      {visionResult.extractedText}
                    </p>
                  </div>
                )}

                {visionResult.detectedLinks && visionResult.detectedLinks.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] tracking-widest uppercase text-white/40">
                      Detected Links
                    </div>
                    {visionResult.detectedLinks.map((url) => (
                      <a
                        key={url}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] px-3 py-2 text-xs font-light text-sky-200 transition"
                      >
                        <span className="truncate">{url}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* VIEW B: LIVE FULL-BLEED CAMERA VIEWFINDER */
        <div className="relative flex-1 max-w-[460px] w-full mx-auto flex flex-col justify-between overflow-hidden bg-black">
          {/* Live Video Stream */}
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            style={{
              transform: `${facingMode === 'user' ? 'scaleX(-1) ' : ''}scale(${zoom})`,
            }}
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-300"
          />

          {/* Shutter flash */}
          {shutterFlash && (
            <div className="pointer-events-none absolute inset-0 z-30 bg-white/80 transition-opacity" />
          )}

          {/* 3-Second Countdown Overlay */}
          {countdown !== null && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-black/25">
              <span className="text-8xl font-extralight text-white drop-shadow-lg tabular-nums">
                {countdown}
              </span>
            </div>
          )}

          {/* Camera Error / Hardware Fallback View */}
          {cameraError && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center text-center px-8 space-y-5 bg-[#090c14]">
              <Camera className="w-10 h-10 text-white/35 stroke-[1.25]" />
              <p className="text-sm font-light text-white/70 leading-relaxed max-w-xs">{cameraError}</p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#0b0e18] text-xs font-medium tracking-wide hover:bg-white/90 transition"
              >
                <ImagePlus className="w-4 h-4" />
                <span>Upload Photo to Analyze / Translate</span>
              </button>
            </div>
          )}

          {/* Top Floating Controls */}
          <div className="relative z-20 px-5 pt-6 pb-4 bg-gradient-to-b from-black/75 via-black/35 to-transparent space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onTriggerHaptic(10);
                    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/50 backdrop-blur-md text-xs font-light text-white/90 hover:bg-black/70 transition"
                  aria-label="Switch main or selfie camera"
                >
                  <SwitchCamera className="w-3.5 h-3.5" />
                  <span>{facingMode === 'user' ? 'Selfie' : 'Main'}</span>
                </button>

                {mode !== 'video' && (
                  <button
                    type="button"
                    onClick={() => setTimerEnabled((t) => !t)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full backdrop-blur-md text-xs font-light transition ${
                      timerEnabled
                        ? 'bg-white text-[#0b0e18]'
                        : 'bg-black/50 text-white/75 hover:text-white'
                    }`}
                    aria-label="Toggle 3-second shutter timer"
                  >
                    <Timer className="w-3.5 h-3.5" />
                    <span>{timerEnabled ? '3s' : 'Off'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setZoom((z) => (z === 1 ? 1.5 : z === 1.5 ? 2 : 1))}
                  className="px-2.5 py-1.5 rounded-full bg-black/50 backdrop-blur-md text-xs font-light tabular-nums text-white/80 hover:text-white transition"
                  aria-label="Cycle camera zoom"
                >
                  {zoom}x
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-full bg-black/45 backdrop-blur-md text-white/80 hover:text-white transition"
                aria-label="Close camera"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Recording Timer Pill */}
            {isRecording && (
              <div className="flex items-center justify-center">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-rose-600/85 backdrop-blur-md text-xs font-normal tabular-nums">
                  <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                  <span>{formatTimer(recordSeconds)}</span>
                </div>
              </div>
            )}

            {/* Live Translate Language & Auto-Scan Strip */}
            {mode === 'translate' && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <select
                  aria-label="Target translation language"
                  value={targetLanguage}
                  onChange={(e) => setTargetLanguage(e.target.value)}
                  className="bg-black/60 backdrop-blur-md border border-white/15 text-xs font-light text-white rounded-full px-3 py-1.5 outline-none"
                >
                  {TARGET_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang} className="bg-[#0b0e18] text-white">
                      Translate → {lang}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setLiveTranslateOn((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full backdrop-blur-md text-xs font-light transition ${
                    liveTranslateOn
                      ? 'bg-sky-300/25 border border-sky-200/45 text-sky-100'
                      : 'bg-black/55 text-white/65 hover:text-white'
                  }`}
                >
                  <Radio className={`w-3.5 h-3.5 ${liveTranslateOn ? 'animate-pulse' : ''}`} />
                  <span>{liveTranslateOn ? 'Live On' : 'Live Off'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Center-Bottom Translucent Live Translation Overlay OR Lens Prompt */}
          <div className="relative z-20 px-5 mt-auto space-y-3">
            {mode === 'translate' && (liveTranslation || isAnalyzing || visionError) && (
              <div className="rounded-3xl bg-black/75 backdrop-blur-xl border border-white/12 p-4 space-y-2.5 max-h-56 overflow-y-auto no-scrollbar animate-fade-up">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] tracking-widest uppercase text-sky-200/80">
                    {isAnalyzing
                      ? 'Translating live frame...'
                      : liveTranslation?.detectedLanguage
                        ? `${liveTranslation.detectedLanguage} → ${liveTranslation.targetLanguage || targetLanguage}`
                        : `Live Translate → ${targetLanguage}`}
                  </span>
                  {liveTranslation && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          void onSpeakText(liveTranslation.translatedText || liveTranslation.answer)
                        }
                        className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white/80"
                        aria-label="Speak translation"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(liveTranslation.translatedText || liveTranslation.answer)
                        }
                        className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white/80"
                        aria-label="Copy translation"
                      >
                        {copiedFlag ? (
                          <Check className="w-3.5 h-3.5 text-emerald-300" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {visionError ? (
                  <p className="text-xs font-light text-rose-200">{visionError}</p>
                ) : liveTranslation?.translations && liveTranslation.translations.length > 0 ? (
                  <div className="space-y-1.5">
                    {liveTranslation.translations.map((t, i) => (
                      <div key={i} className="text-xs font-light space-y-0.5">
                        <div className="text-white/45">{t.original}</div>
                        <div className="text-white/95 text-sm">{t.translated}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm font-light text-white/90 leading-relaxed whitespace-pre-line">
                    {liveTranslation?.translatedText ||
                      liveTranslation?.answer ||
                      'Point camera at text to translate live...'}
                  </p>
                )}
              </div>
            )}

            {mode === 'lens' && (
              <div className="rounded-2xl bg-black/65 backdrop-blur-xl border border-white/12 px-3.5 py-2.5 flex items-center gap-2">
                <input
                  type="text"
                  value={questionDraft}
                  onChange={(e) => setQuestionDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleShutterPress();
                  }}
                  placeholder="Optional question before snapping (e.g. What plant is this?)"
                  className="flex-1 bg-transparent text-xs font-light text-white placeholder:text-white/45 outline-none"
                />
                <button
                  type="button"
                  onClick={handleVoiceQuestion}
                  className={`p-1.5 rounded-full transition ${
                    isListeningQuestion ? 'bg-rose-400/25 text-rose-200' : 'text-white/60 hover:text-white'
                  }`}
                  aria-label="Speak question"
                >
                  <Mic className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Bottom Mode Selector + Shutter Bar */}
          <div className="relative z-20 shrink-0 px-5 sm:px-6 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-black/90 via-black/60 to-transparent space-y-4 sm:space-y-5">
            {/* 4 Minimalist Camera Modes */}
            <div className="flex items-center justify-center gap-5">
              {(
                [
                  { id: 'photo', label: 'Photo' },
                  { id: 'video', label: 'Video' },
                  { id: 'translate', label: 'Translate' },
                  { id: 'lens', label: 'Ask / Lens' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  disabled={isRecording}
                  onClick={() => {
                    onTriggerHaptic(8);
                    setMode(tab.id);
                    if (tab.id === 'translate') setLiveTranslateOn(true);
                  }}
                  className={`text-[11px] font-light tracking-widest uppercase pb-1 transition ${
                    mode === tab.id
                      ? 'text-white border-b border-white'
                      : 'text-white/45 hover:text-white/80'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Bottom Controls: Gallery/Upload | Shutter | Lens Flip */}
            <div className="flex items-center justify-between">
              {/* Left: Latest Capture Thumbnail OR Upload Image */}
              {gallery.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setActiveCapture(gallery[0])}
                  className="w-12 h-12 rounded-2xl overflow-hidden ring-1 ring-white/30 hover:ring-white transition bg-white/10 shrink-0"
                  aria-label="Open latest capture"
                >
                  {gallery[0].thumbUrl ? (
                    <img src={gallery[0].thumbUrl} alt="Latest capture" className="w-full h-full object-cover" />
                  ) : (
                    <Video className="w-5 h-5 mx-auto text-white/75" />
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-12 h-12 rounded-2xl bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-white/80 transition shrink-0"
                  aria-label="Upload photo from device"
                  title="Upload photo"
                >
                  <ImagePlus className="w-5 h-5" />
                </button>
              )}

              {/* Center: Futuristic Shutter / Record / Live Translate Button */}
              <button
                type="button"
                onClick={handleShutterPress}
                disabled={!cameraReady && !isRecording}
                aria-label={
                  mode === 'video'
                    ? isRecording
                      ? 'Stop video recording'
                      : 'Start video recording'
                    : mode === 'translate'
                      ? 'Translate frame now'
                      : mode === 'lens'
                        ? 'Capture and ask Gemini'
                        : 'Take photo'
                }
                className="relative w-[74px] h-[74px] rounded-full p-1.5 ring-2 ring-white/80 flex items-center justify-center transition-transform active:scale-95 disabled:opacity-40"
              >
                {mode === 'video' ? (
                  <span
                    className={`transition-all flex items-center justify-center ${
                      isRecording
                        ? 'w-7 h-7 rounded-lg bg-rose-500'
                        : 'w-full h-full rounded-full bg-rose-500'
                    }`}
                  >
                    {isRecording && <Square className="w-3.5 h-3.5 text-white fill-white" />}
                  </span>
                ) : mode === 'translate' ? (
                  <span className="w-full h-full rounded-full bg-sky-200/90 text-[#0b0e18] flex items-center justify-center">
                    <Languages className={`w-6 h-6 ${isAnalyzing ? 'animate-pulse' : ''}`} />
                  </span>
                ) : mode === 'lens' ? (
                  <span className="w-full h-full rounded-full bg-white text-[#0b0e18] flex items-center justify-center">
                    <Sparkles className="w-6 h-6" />
                  </span>
                ) : (
                  <span className="w-full h-full rounded-full bg-white" />
                )}
              </button>

              {/* Right: Upload Photo (if gallery shown on left) OR Flip Main/Selfie */}
              <button
                type="button"
                onClick={() =>
                  gallery.length > 0
                    ? fileInputRef.current?.click()
                    : setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                }
                className="w-12 h-12 rounded-2xl bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-white/80 transition shrink-0"
                aria-label={gallery.length > 0 ? 'Upload photo from device' : 'Switch camera'}
                title={gallery.length > 0 ? 'Upload photo' : 'Switch Main / Selfie camera'}
              >
                {gallery.length > 0 ? (
                  <ImagePlus className="w-5 h-5" />
                ) : (
                  <SwitchCamera className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
