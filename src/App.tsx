import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Volume2,
  Navigation,
  Car,
  MessageSquare,
  Play,
  Pause,
  X,
  Delete,
  ArrowUp,
  VolumeX,
  Battery,
  BatteryCharging,
  BellOff,
  Bluetooth,
  Moon,
  Plane,
  Sparkles,
  WifiOff,
  Zap,
} from 'lucide-react';
import type {
  AmbiguityOption,
  BackgroundTask,
  CameraLaunchDirective,
  ClockFormatMode,
  ComputeUtilityResponse,
  ConnectorProfile,
  DaemonPollResponse,
  DaemonStartResponse,
  EphemeralSettingMutation,
  GroundedResponsePayload,
  KernelTelemetryEntry,
  LiveCoPilotSource,
  LiveInterpreterDirective,
  MacroStep,
  MapEmbedMode,
  MemoryQueryResponse,
  MemoryVaultItem,
  OSInterpretationResult,
  OSSettingKey,
  ProactiveRoutineResponse,
  ServiceExecutionDirective,
  VerbCategory,
  WorkspaceMutationAction,
  WorkspaceOrchestrationResponse,
  WorkspaceStateSnapshot,
} from '../shared/types';
import {
  WORKSPACE_TWIN_STORAGE_KEY,
  createDefaultWorkspaceSnapshot,
} from '../shared/workspaceSeed';
import {
  DEFAULT_CONNECTORS,
  DEFAULT_CONTACTS,
  DEFAULT_HOME_ADDRESS,
  DEFAULT_MEDIA_CATALOG,
  DEFAULT_MEMORY_VAULT,
  DEFAULT_VERB_CATEGORIES,
  MEMORY_VAULT_STORAGE_KEY,
} from './data/defaultProfile';
import { useVoiceEngine } from './hooks/useVoiceEngine';
import { useOSSettings } from './hooks/useOSSettings';
import { EphemeralSettingHUD } from './components/EphemeralSettingHUD';
import { SettingsCatalogOverlay } from './components/SettingsCatalogOverlay';
import { GroundedResultOverlay } from './components/GroundedResultOverlay';
import { CameraOverlay } from './components/CameraOverlay';
import { GoogleMapsView } from './components/GoogleMapsView';
import { MemoryVaultOverlay } from './components/MemoryVaultOverlay';
import { LiveInterpreterOverlay } from './components/LiveInterpreterOverlay';
import { LiveCoPilotOverlay } from './components/LiveCoPilotOverlay';
import { KernelTelemetryOverlay } from './components/KernelTelemetryOverlay';
import { ComputeResultOverlay } from './components/ComputeResultOverlay';
import { WorkspaceOverlay } from './components/WorkspaceOverlay';
import { resolveOfflineCommand } from './utils/offlineKernel';
import { maskSensitiveText, rehydrateObjectStrings } from './utils/privacyShield';
import { isLightColor } from './utils/themeLuminance';
import { usePWAInstall } from './hooks/usePWAInstall';

type ActiveOverlay =
  | 'none'
  | 'categories'
  | 'running_actions'
  | 'live_chat'
  | 'ambiguity'
  | 'foreground_task'
  | 'auth_modal'
  | 'settings_catalog'
  | 'grounded_result'
  | 'camera'
  | 'memory_vault'
  | 'live_interpreter'
  | 'live_copilot'
  | 'telemetry'
  | 'compute_result'
  | 'workspace';

const KEYBOARD_NUMBERS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const KEYBOARD_ROWS = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', '%'],
];

const TRUSTED_MEDIA_HOSTS = new Set(['commondatastorage.googleapis.com']);

function sanitizeMediaStreamUrl(value?: string): string {
  const fallback = DEFAULT_MEDIA_CATALOG[0].streamUrl;
  if (!value) return fallback;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' && TRUSTED_MEDIA_HOSTS.has(parsed.hostname)) {
      return parsed.toString();
    }
  } catch {
    // Invalid URL; fall back safely
  }
  return fallback;
}

/**
 * Isolated memoized Clock + Date component so the 1-second timer tick
 * never triggers re-renders of App or the voice/audio hooks.
 */
const LiveClock = React.memo(function LiveClock({
  clockFormat,
  showSeconds,
  showDate,
}: {
  clockFormat: ClockFormatMode;
  showSeconds: boolean;
  showDate: boolean;
}) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const timeString = now.toLocaleTimeString([], {
    hour: clockFormat === '12h' ? 'numeric' : '2-digit',
    minute: '2-digit',
    ...(showSeconds ? { second: '2-digit' } : {}),
    hour12: clockFormat === '12h',
  });
  const dateString = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <>
      <div
        className={`tracking-tight font-extralight text-white/95 tabular-nums ${
          showSeconds ? 'text-6xl sm:text-7xl' : 'text-7xl sm:text-8xl'
        }`}
      >
        {timeString}
      </div>
      {showDate && (
        <div className="mt-2.5 text-sm sm:text-base font-light tracking-wide text-white/50">
          {dateString}
        </div>
      )}
    </>
  );
});

/**
 * Vector emblem of the Armonía OS mark (open circular ring intersected by a smooth harmonic wave).
 * Rendered borderlessly so it floats cleanly over any dynamic background canvas.
 */
function ArmoniaLogoMark({ className = 'w-16 h-16' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M 19.8 43.2 A 31 31 0 0 1 80.5 44.5"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M 80.3 56.8 A 31 31 0 0 1 19.9 57.2"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M 7 50.5 C 12 54.5, 18 54.5, 24 49 C 30 43.5, 34 38.5, 40 38.5 C 47 38.5, 53 60.5, 62 60.5 C 69 60.5, 75 45.5, 84 45.5 C 88 45.5, 91 47.5, 93.5 49.5"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function App() {
  // Comprehensive OS Settings, Battery Telemetry & Device Capabilities
  const { settings, battery, wakeLockActive, applySettingMutation, triggerHaptic } = useOSSettings();
  const { volume, brightness, backgroundColor, ambientGradient, dnd } = settings;

  // Verbs, Connectors, and Background Tasks
  const [categories, setCategories] = useState<VerbCategory[]>(DEFAULT_VERB_CATEGORIES);
  const [connectors, setConnectors] = useState<ConnectorProfile[]>(DEFAULT_CONNECTORS);
  const [backgroundTasks, setBackgroundTasks] = useState<BackgroundTask[]>([]);
  const [foregroundTaskId, setForegroundTaskId] = useState<string | null>(null);
  const [pendingAuthConnector, setPendingAuthConnector] = useState<ConnectorProfile | null>(null);
  const [pendingUtteranceAfterAuth, setPendingUtteranceAfterAuth] = useState<string>('');

  // Interaction & Overlay State
  const [overlay, setOverlay] = useState<ActiveOverlay>('none');
  const [showOnScreenKeyboard, setShowOnScreenKeyboard] = useState(false);
  const [showNumbersRow, setShowNumbersRow] = useState(settings.keyboardNumbersRow);
  const [textDraft, setTextDraft] = useState('');
  const [resolvingUtterance, setResolvingUtterance] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [briefStatusReply, setBriefStatusReply] = useState<string>('');
  const [ambiguityOptions, setAmbiguityOptions] = useState<AmbiguityOption[]>([]);
  const [ambiguityPrompt, setAmbiguityPrompt] = useState<string>('');
  const [groundedResult, setGroundedResult] = useState<GroundedResponsePayload | null>(null);
  const [computeResult, setComputeResult] = useState<ComputeUtilityResponse | null>(null);
  const [cameraDirective, setCameraDirective] = useState<CameraLaunchDirective | null>(null);
  const [liveDirective, setLiveDirective] = useState<LiveInterpreterDirective | null>(null);
  const [liveCoPilotSource, setLiveCoPilotSource] = useState<LiveCoPilotSource>('camera');
  const [mapEmbedMode, setMapEmbedMode] = useState<MapEmbedMode>('place');
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [previousInteractionId, setPreviousInteractionId] = useState<string | undefined>(undefined);

  // Personal Memory Vault (persisted in localStorage with 2 pre-seeded demo items)
  const [memoryVault, setMemoryVault] = useState<MemoryVaultItem[]>(() => {
    if (typeof window === 'undefined') return DEFAULT_MEMORY_VAULT;
    try {
      const raw = window.localStorage.getItem(MEMORY_VAULT_STORAGE_KEY);
      if (!raw) return DEFAULT_MEMORY_VAULT;
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as MemoryVaultItem[];
      }
      return DEFAULT_MEMORY_VAULT;
    } catch {
      return DEFAULT_MEMORY_VAULT;
    }
  });
  const [memoryInitialQuery, setMemoryInitialQuery] = useState('');
  const [memoryInitialResult, setMemoryInitialResult] = useState<MemoryQueryResponse | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(MEMORY_VAULT_STORAGE_KEY, JSON.stringify(memoryVault));
    } catch {
      // Ignore storage quota errors
    }
  }, [memoryVault]);

  const addMemoryItem = useCallback(
    (title: string, content: string, source: 'voice' | 'camera' | 'preset') => {
      const newItem: MemoryVaultItem = {
        id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: title.trim() || 'Saved Memory',
        content: content.trim(),
        source,
        createdAt: Date.now(),
      };
      setMemoryVault((prev) => [newItem, ...prev].slice(0, 50));
    },
    []
  );

  const deleteMemoryItem = useCallback((id: string) => {
    setMemoryVault((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Dual-Mode Google Workspace Fabric (Zero-Login Digital Twin in localStorage; OAuth token strictly in React memory)
  const [workspaceSnapshot, setWorkspaceSnapshot] = useState<WorkspaceStateSnapshot>(() => {
    if (typeof window === 'undefined') return createDefaultWorkspaceSnapshot();
    try {
      const raw = window.localStorage.getItem(WORKSPACE_TWIN_STORAGE_KEY);
      if (!raw) return createDefaultWorkspaceSnapshot();
      const parsed = JSON.parse(raw) as Partial<WorkspaceStateSnapshot>;
      if (
        Array.isArray(parsed.events) &&
        Array.isArray(parsed.emails) &&
        Array.isArray(parsed.tasks) &&
        Array.isArray(parsed.docs)
      ) {
        return {
          mode: 'twin',
          events: parsed.events,
          emails: parsed.emails,
          tasks: parsed.tasks,
          docs: parsed.docs,
        };
      }
      return createDefaultWorkspaceSnapshot();
    } catch {
      return createDefaultWorkspaceSnapshot();
    }
  });
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(null);
  const [isWorkspaceSyncing, setIsWorkspaceSyncing] = useState(false);
  const [workspaceLastSummary, setWorkspaceLastSummary] = useState('');
  const [workspaceLastMutations, setWorkspaceLastMutations] = useState<WorkspaceMutationAction[]>([]);

  const workspaceSnapshotRef = useRef(workspaceSnapshot);
  useEffect(() => {
    workspaceSnapshotRef.current = workspaceSnapshot;
    if (workspaceSnapshot.mode === 'twin') {
      try {
        window.localStorage.setItem(WORKSPACE_TWIN_STORAGE_KEY, JSON.stringify(workspaceSnapshot));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [workspaceSnapshot]);

  const googleAccessTokenRef = useRef(googleAccessToken);
  useEffect(() => {
    googleAccessTokenRef.current = googleAccessToken;
  }, [googleAccessToken]);

  const dndRef = useRef(dnd);
  useEffect(() => {
    dndRef.current = dnd;
  }, [dnd]);

  const backgroundTasksRef = useRef(backgroundTasks);
  useEffect(() => {
    backgroundTasksRef.current = backgroundTasks;
  }, [backgroundTasks]);

  // Rolling 15-call Kernel Telemetry Ring Buffer
  const [telemetryLog, setTelemetryLog] = useState<KernelTelemetryEntry[]>([]);
  const recordTelemetry = useCallback((entry: Omit<KernelTelemetryEntry, 'timestamp'>) => {
    setTelemetryLog((prev) => [...prev.slice(-14), { ...entry, timestamp: Date.now() }]);
  }, []);

  // Whisper-Quiet Situational Routine state (debounced >= 3 minutes)
  const [proactiveWhisper, setProactiveWhisper] = useState<ProactiveRoutineResponse | null>(null);
  const lastProactiveCheckRef = useRef<number>(0);
  const prevOverlayForWhisperRef = useRef<ActiveOverlay>('none');

  // Installable Progressive Web OS prompt state & Web Share Target single-run guard
  const {
    isInstallable: isPWAInstallable,
    isInstalled: isPWAInstalled,
    isIOS: isIOSDevice,
    install: installPWA,
  } = usePWAInstall();
  const [showIOSInstallHint, setShowIOSInstallHint] = useState(false);
  const shareTargetHandledRef = useRef(false);

  // Sync keyboard numbers row preference whenever updated by voice/text/catalog
  useEffect(() => {
    setShowNumbersRow(settings.keyboardNumbersRow);
  }, [settings.keyboardNumbersRow]);

  // Passively capture coordinates when Location Services are enabled for Maps Grounding & Directions
  useEffect(() => {
    if (!settings.locationServices) {
      setUserLocation(null);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    let active = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!active) return;
        setUserLocation({
          latitude: Number(pos.coords.latitude.toFixed(5)),
          longitude: Number(pos.coords.longitude.toFixed(5)),
        });
      },
      () => {
        // Silently ignore permission denial or timeout so UX remains frictionless
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 300_000 }
    );
    return () => {
      active = false;
    };
  }, [settings.locationServices]);

  // Apply real OS-wide typography scale via root rem sizing
  useEffect(() => {
    const px = settings.textScale === 'compact' ? '14.5px' : settings.textScale === 'large' ? '18px' : '16px';
    document.documentElement.style.fontSize = px;
    return () => {
      document.documentElement.style.fontSize = '16px';
    };
  }, [settings.textScale]);

  // Async Request Cancellation & Ordering Guards
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Full-screen Cinema Controls (hidden by default; shown on screen tap)
  const [showVideoControls, setShowVideoControls] = useState(false);
  const [isVideoPlaying, setIsVideoPlaying] = useState(true);
  const [isVideoMutedFallback, setIsVideoMutedFallback] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Ephemeral Setting HUD (auto-fades after 3.5 seconds)
  const [ephemeralHUD, setEphemeralHUD] = useState<OSSettingKey | null>(null);
  const hudTimerRef = useRef<number | null>(null);

  // Top-level Google Maps Platform quota notice state
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const triggerEphemeralHUD = useCallback((kind: OSSettingKey | null) => {
    setEphemeralHUD(kind);
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    if (kind) {
      hudTimerRef.current = window.setTimeout(() => {
        setEphemeralHUD(null);
      }, 3500);
    }
  }, []);

  const handleDirectSettingChange = useCallback(
    (mutation: EphemeralSettingMutation, gradient?: string) => {
      const outcome = applySettingMutation(mutation, gradient);
      if (outcome.openCatalog) {
        setOverlay('settings_catalog');
        return;
      }
      if (outcome.hudKind) {
        triggerEphemeralHUD(outcome.hudKind);
      }
    },
    [applySettingMutation, triggerEphemeralHUD]
  );

  const spawnOrUpdateTask = useCallback(
    (
      action: ServiceExecutionDirective,
      connectorsOverride?: ConnectorProfile[],
      opts?: { suppressOverlayChange?: boolean }
    ) => {
      const activeConnectors = connectorsOverride ?? connectors;
      const connector = activeConnectors.find((c) => c.id === action.connectorId);
      const id = `task-${action.connectorId}-${Date.now()}`;
      const destinationValue = action.destination?.trim() || DEFAULT_HOME_ADDRESS;
      const mediaTitleValue = action.mediaTitle?.trim() || DEFAULT_MEDIA_CATALOG[0].title;
      const recipientNameValue = action.recipientName?.trim() || '';
      const messageBodyValue = action.messageBody?.trim() || '';

      let fallbackTitle = connector?.name || action.connectorId || 'Service';
      let fallbackStatusText = `${fallbackTitle} • Active`;

      if (action.surfaceType === 'message') {
        fallbackTitle = `Message to ${recipientNameValue || 'Contact'}`;
        fallbackStatusText = `${recipientNameValue ? `${recipientNameValue}: ` : ''}${messageBodyValue || 'Sent in background'}`;
      } else if (action.surfaceType === 'ride' || action.surfaceType === 'map') {
        fallbackTitle = `Heading to ${destinationValue}`;
        fallbackStatusText = destinationValue;
      } else if (action.surfaceType === 'video') {
        fallbackTitle = mediaTitleValue;
        fallbackStatusText = `Playing ${mediaTitleValue}`;
      }

      const resolvedTitle = action.title?.trim() || fallbackTitle;
      const resolvedStatusText = action.notificationText?.trim() || fallbackStatusText;

      const newTask: BackgroundTask = {
        id,
        connectorId: action.connectorId,
        serviceName: connector?.name || action.connectorId,
        categoryVerb: action.categoryVerb || 'Do',
        title: resolvedTitle,
        statusText: resolvedStatusText,
        surfaceType: action.surfaceType,
        payload: {
          destination: destinationValue,
          mapMode: action.mapMode || 'place',
          recipientName: recipientNameValue,
          messageBody: messageBodyValue,
          mediaTitle: mediaTitleValue,
          mediaStreamUrl: sanitizeMediaStreamUrl(action.mediaStreamUrl),
        },
        startedAt: Date.now(),
      };

      setBackgroundTasks((prev) => [newTask, ...prev.filter((t) => t.connectorId !== action.connectorId)]);

      if (opts?.suppressOverlayChange) {
        return;
      }

      if (action.openInForeground) {
        setForegroundTaskId(id);
        setShowVideoControls(false);
        setIsVideoMutedFallback(false);
        setMapEmbedMode(action.mapMode || 'place');
        setOverlay('foreground_task');
      } else {
        setOverlay('none');
      }
    },
    [connectors]
  );

  // Sequential 160ms-staggered Compound Macro Chain executor
  const executeMacroSteps = useCallback(
    (steps: MacroStep[], activeConnectors?: ConnectorProfile[]) => {
      if (!steps.length) return;
      let lastForegroundIndex = -1;
      steps.forEach((step, idx) => {
        if (step.stepType === 'direct_service_execution' && step.serviceAction?.openInForeground) {
          lastForegroundIndex = idx;
        }
      });

      let openedAnyForeground = false;
      steps.forEach((step, idx) => {
        window.setTimeout(() => {
          if (step.stepType === 'ephemeral_setting' && step.settingChange) {
            const outcome = applySettingMutation(step.settingChange);
            if (outcome.hudKind) {
              triggerEphemeralHUD(outcome.hudKind);
            }
          } else if (step.stepType === 'direct_service_execution' && step.serviceAction) {
            const shouldOpenForeground = idx === lastForegroundIndex && step.serviceAction.openInForeground;
            if (shouldOpenForeground) openedAnyForeground = true;
            spawnOrUpdateTask(
              { ...step.serviceAction, openInForeground: shouldOpenForeground },
              activeConnectors,
              { suppressOverlayChange: !shouldOpenForeground }
            );
          } else if (step.stepType === 'category_customization' && step.categoryMutation) {
            const { operation, verb, newVerb } = step.categoryMutation;
            if (operation === 'add' && verb) {
              setCategories((prev) =>
                prev.some((c) => c.verb.toLowerCase() === verb.toLowerCase())
                  ? prev
                  : [
                      ...prev,
                      {
                        id: verb.toLowerCase().replace(/\s+/g, '-'),
                        verb,
                        samplePrompts: [`Start ${verb.toLowerCase()} session`],
                        isCustom: true,
                      },
                    ]
              );
            } else if (operation === 'remove' && verb) {
              setCategories((prev) => prev.filter((c) => c.verb.toLowerCase() !== verb.toLowerCase()));
            } else if (operation === 'rename' && verb && newVerb) {
              setCategories((prev) =>
                prev.map((c) => (c.verb.toLowerCase() === verb.toLowerCase() ? { ...c, verb: newVerb } : c))
              );
            }
          }

          if (idx === steps.length - 1 && !openedAnyForeground) {
            setOverlay('none');
          }
        }, idx * 160);
      });
    },
    [applySettingMutation, spawnOrUpdateTask, triggerEphemeralHUD]
  );

  // Quietly evaluate situational proactive routine when battery <= 25% or returning home with active tasks (>= 3 min debounce)
  useEffect(() => {
    const returnedHome = prevOverlayForWhisperRef.current !== 'none' && overlay === 'none';
    prevOverlayForWhisperRef.current = overlay;

    if (overlay !== 'none' || dnd || !navigator.onLine) return;
    const lowBatteryTrigger = !battery.charging && battery.level <= 25 && !settings.batterySaver;
    const returningWithTasks = returnedHome && backgroundTasks.length > 0;
    if (!lowBatteryTrigger && !returningWithTasks) return;

    const now = Date.now();
    if (now - lastProactiveCheckRef.current < 180_000) return;
    lastProactiveCheckRef.current = now;

    const started = performance.now();
    void fetch('/api/os/proactive-routine', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        batteryLevel: battery.level,
        charging: battery.charging,
        localHour: new Date().getHours(),
        nightShift: settings.nightShift,
        batterySaver: settings.batterySaver,
        activeTaskCount: backgroundTasks.length,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ProactiveRoutineResponse | null) => {
        if (!data) return;
        recordTelemetry({
          utterance: 'Proactive situational routine check',
          endpoint: '/api/os/proactive-routine',
          decisionRoute: `${data.model}:${data.routineId || 'none'}`,
          confidence: data.confidence,
          latencyMs: Math.round(performance.now() - started),
          zeroOutputTokenSaved: true,
          offlineHandled: false,
        });
        if (data.shouldSuggest && data.score >= 0.8 && data.confidence >= 0.82) {
          setProactiveWhisper(data);
        }
      })
      .catch(() => {
        // Keep home screen silent on error
      });
  }, [
    backgroundTasks.length,
    battery.charging,
    battery.level,
    dnd,
    overlay,
    recordTelemetry,
    settings.batterySaver,
    settings.nightShift,
  ]);

  const executePromptRef = useRef<
    (
      utterance: string,
      opts?: {
        keepCurrentOverlay?: boolean;
        connectorsOverride?: ConnectorProfile[];
        resetInteractionChain?: boolean;
      }
    ) => Promise<void>
  >(async () => {});
  const overlayRef = useRef<ActiveOverlay>(overlay);
  const previousOverlayRef = useRef<ActiveOverlay>('none');
  const prevCommittedOverlayRef = useRef<ActiveOverlay>('none');
  const keyboardOriginOverlayRef = useRef<ActiveOverlay>('none');
  const foregroundTaskIdRef = useRef<string | null>(foregroundTaskId);
  overlayRef.current = overlay;
  foregroundTaskIdRef.current = foregroundTaskId;

  useEffect(() => {
    if (prevCommittedOverlayRef.current !== overlay) {
      if (prevCommittedOverlayRef.current !== 'live_chat') {
        previousOverlayRef.current = prevCommittedOverlayRef.current;
      }
      prevCommittedOverlayRef.current = overlay;
    }
  }, [overlay]);

  const handleVoiceFinalUtterance = useCallback((finalUtterance: string) => {
    void executePromptRef.current(finalUtterance, {
      keepCurrentOverlay: overlayRef.current !== 'live_chat',
    });
  }, []);

  const handleMicUnavailableFallback = useCallback(() => {
    setShowOnScreenKeyboard(true);
    window.setTimeout(() => inputRef.current?.focus(), 40);
  }, []);

  const {
    isCapturingCommand,
    isAmbientCapture,
    isUsingRecorderFallback,
    isTranscribingAudio,
    isReviewingTranscript,
    liveTranscript,
    pauseCountdownKey,
    setLiveTranscript,
    startManualCapture,
    extendAmbientWindow,
    finishRecorderCaptureNow,
    pauseForManualEdit,
    cancelCapture,
    speakBrief,
  } = useVoiceEngine({
    volume,
    speechPauseMs: settings.speechPauseMs,
    speechLanguage: settings.speechLanguage,
    voiceReplies: settings.voiceReplies,
    onFinalUtterance: handleVoiceFinalUtterance,
    onMicUnavailableFallback: handleMicUnavailableFallback,
  });

  const abortInFlightRequest = useCallback(() => {
    requestSeqRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsProcessing(false);
    setResolvingUtterance('');
  }, []);

  const playDaemonCompleteChime = useCallback(() => {
    if (dndRef.current || typeof window === 'undefined') return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const notes = [1046.5, 1318.51]; // Soft C6 -> E6 gentle crystalline chime
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.13);
        gain.gain.setValueAtTime(0.0001, now + i * 0.13);
        gain.gain.exponentialRampToValueAtTime(0.04, now + i * 0.13 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.13 + 0.34);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.13);
        osc.stop(now + i * 0.13 + 0.36);
      });
      window.setTimeout(() => {
        void ctx.close().catch(() => {});
      }, 700);
    } catch {
      // Ignore Web Audio restriction errors
    }
  }, []);

  const runWorkspaceCommand = useCallback(
    async (
      utterance: string,
      opts?: { tokenOverride?: string | null; openOverlay?: boolean }
    ) => {
      const trimmed = utterance.trim();
      if (!trimmed) return;
      if (opts?.openOverlay) {
        setOverlay('workspace');
      }
      setIsWorkspaceSyncing(true);
      const started = performance.now();
      const isSyncSentinel = trimmed === '__sync_workspace__';
      const masked = isSyncSentinel
        ? { sanitizedText: trimmed, maskedCount: 0 }
        : maskSensitiveText(trimmed);

      const activeToken =
        opts?.tokenOverride !== undefined ? opts.tokenOverride : googleAccessTokenRef.current;

      try {
        const resp = await fetch('/api/os/workspace', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {}),
          },
          body: JSON.stringify({
            utterance: masked.sanitizedText,
            snapshot: workspaceSnapshotRef.current,
            ...(activeToken ? { googleAccessToken: activeToken } : {}),
          }),
        });
        const rawData = (await resp.json()) as WorkspaceOrchestrationResponse & { error?: string };
        if (!resp.ok) {
          throw new Error(rawData.error || 'Workspace orchestration failed.');
        }
        const data = rehydrateObjectStrings(rawData);
        setWorkspaceSnapshot(data.updatedSnapshot);
        setWorkspaceLastSummary(data.spokenSummary);
        setWorkspaceLastMutations(data.appliedMutations);
        recordTelemetry({
          utterance: isSyncSentinel ? 'Sync Google Workspace' : trimmed,
          endpoint: '/api/os/workspace',
          decisionRoute: `${data.updatedSnapshot.mode}:${data.model}`,
          latencyMs: Math.round(performance.now() - started),
          zeroOutputTokenSaved: false,
          offlineHandled: false,
          privacyMaskedCount: masked.maskedCount,
        });
        if (!isSyncSentinel && (settings.voiceReplies || settings.eyesFreeMode) && data.spokenSummary) {
          void speakBrief(data.spokenSummary, { force: settings.eyesFreeMode });
        }
      } catch (err: unknown) {
        setWorkspaceLastSummary(
          err instanceof Error ? err.message : 'Unable to reach Workspace Fabric right now.'
        );
        setWorkspaceLastMutations([]);
      } finally {
        setIsWorkspaceSyncing(false);
      }
    },
    [recordTelemetry, settings.eyesFreeMode, settings.voiceReplies, speakBrief]
  );

  const startCloudDaemonTask = useCallback(
    async (prompt: string, title?: string) => {
      const cleanPrompt = prompt.trim();
      if (!cleanPrompt) return;
      const taskId = `daemon-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const cleanTitle = (title || cleanPrompt).slice(0, 68);
      const masked = maskSensitiveText(cleanPrompt);
      const started = performance.now();

      const pendingTask: BackgroundTask = {
        id: taskId,
        connectorId: 'cloud-daemon',
        serviceName: 'Cloud Daemon',
        categoryVerb: 'Learn',
        title: cleanTitle,
        statusText: `Cloud Daemon · Researching ${cleanTitle}`,
        surfaceType: 'knowledge',
        payload: { prompt: cleanPrompt },
        startedAt: Date.now(),
        daemonStatus: 'in_progress',
        daemonPrompt: cleanPrompt,
      };

      setBackgroundTasks((prev) => [pendingTask, ...prev]);
      setOverlay('none');

      try {
        const resp = await fetch('/api/os/daemon/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: masked.sanitizedText }),
        });
        const rawData = (await resp.json()) as DaemonStartResponse & { error?: string };
        if (!resp.ok) {
          throw new Error(rawData.error || 'Could not start background daemon.');
        }
        const data = rehydrateObjectStrings(rawData);
        recordTelemetry({
          utterance: cleanPrompt,
          endpoint: '/api/os/daemon/start',
          decisionRoute: data.model,
          interactionId: data.interactionId,
          latencyMs: Math.round(performance.now() - started),
          zeroOutputTokenSaved: false,
          offlineHandled: false,
          privacyMaskedCount: masked.maskedCount,
        });

        const completedImmediately = data.status === 'completed' && Boolean(data.immediateSummary);
        setBackgroundTasks((prev) =>
          prev.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  daemonInteractionId: data.interactionId,
                  daemonStatus: completedImmediately ? 'completed' : data.status,
                  statusText: completedImmediately
                    ? `Cloud Daemon · Ready — tap to view`
                    : `Cloud Daemon · Researching...`,
                  ...(data.immediateSummary ? { daemonResultSummary: data.immediateSummary } : {}),
                  ...(data.sources ? { daemonSources: data.sources } : {}),
                }
              : t
          )
        );

        if (completedImmediately) {
          playDaemonCompleteChime();
          triggerHaptic([16, 40, 16]);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Background research failed';
        setBackgroundTasks((prev) =>
          prev.map((t) =>
            t.id === taskId
              ? { ...t, daemonStatus: 'failed', statusText: `Cloud Daemon · ${msg}` }
              : t
          )
        );
      }
    },
    [playDaemonCompleteChime, recordTelemetry, triggerHaptic]
  );

  const cancelCloudDaemonTask = useCallback(async (taskId?: string) => {
    const target = taskId
      ? backgroundTasksRef.current.find((t) => t.id === taskId)
      : backgroundTasksRef.current.find(
          (t) => t.connectorId === 'cloud-daemon' && t.daemonStatus === 'in_progress'
        ) || backgroundTasksRef.current.find((t) => t.connectorId === 'cloud-daemon');

    if (!target) return;

    setBackgroundTasks((prev) => prev.filter((t) => t.id !== target.id));

    if (target.daemonInteractionId && target.daemonStatus === 'in_progress') {
      try {
        await fetch(`/api/os/daemon/${encodeURIComponent(target.daemonInteractionId)}/cancel`, {
          method: 'POST',
        });
      } catch {
        // Already removed from local background queue
      }
    }
  }, []);

  // Non-blocking 3.5-second polling loop for active Cloud Kernel Daemons
  const hasActiveDaemons = useMemo(
    () =>
      backgroundTasks.some(
        (t) =>
          t.connectorId === 'cloud-daemon' &&
          t.daemonStatus === 'in_progress' &&
          Boolean(t.daemonInteractionId)
      ),
    [backgroundTasks]
  );

  useEffect(() => {
    if (!hasActiveDaemons) return;
    let cancelled = false;
    let pollingInFlight = false;

    const pollOnce = async () => {
      if (pollingInFlight || cancelled) return;
      const activeDaemons = backgroundTasksRef.current.filter(
        (t) =>
          t.connectorId === 'cloud-daemon' &&
          t.daemonStatus === 'in_progress' &&
          Boolean(t.daemonInteractionId)
      );
      if (activeDaemons.length === 0) return;

      pollingInFlight = true;
      try {
        await Promise.all(
          activeDaemons.map(async (task) => {
            const interactionId = task.daemonInteractionId;
            if (!interactionId) return;
            try {
              const resp = await fetch(`/api/os/daemon/${encodeURIComponent(interactionId)}`);
              if (!resp.ok) return;
              const rawPoll = (await resp.json()) as DaemonPollResponse;
              if (cancelled) return;
              const poll = rehydrateObjectStrings(rawPoll);

              if (poll.status === 'completed') {
                setBackgroundTasks((prev) =>
                  prev.map((t) =>
                    t.id === task.id
                      ? {
                          ...t,
                          daemonStatus: 'completed',
                          statusText: 'Cloud Daemon · Ready — tap to view',
                          daemonResultSummary: poll.summary || 'Background research complete.',
                          daemonSources: poll.sources,
                        }
                      : t
                  )
                );
                playDaemonCompleteChime();
                triggerHaptic([16, 40, 16]);
              } else if (poll.status === 'failed' || poll.status === 'cancelled') {
                setBackgroundTasks((prev) =>
                  prev.map((t) =>
                    t.id === task.id
                      ? {
                          ...t,
                          daemonStatus: poll.status,
                          statusText:
                            poll.status === 'cancelled'
                              ? 'Cloud Daemon · Cancelled'
                              : `Cloud Daemon · ${poll.error || 'Failed'}`,
                        }
                      : t
                  )
                );
              }
            } catch {
              // Retry quietly on next 3.5s interval
            }
          })
        );
      } finally {
        pollingInFlight = false;
      }
    };

    const intervalId = window.setInterval(() => {
      void pollOnce();
    }, 3500);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [hasActiveDaemons, playDaemonCompleteChime, triggerHaptic]);

  const findMatchingBackgroundTask = useCallback(
    (rawQuery: string): BackgroundTask | undefined => {
      const q = rawQuery.toLowerCase().trim();
      if (!q) return backgroundTasks[0];
      const wantsRide = /\b(ride|veloride|car|driver)\b/.test(q);
      const wantsMap = /\b(map|routeflow|route|nav|navigation)\b/.test(q);
      const wantsVideo = /\b(movie|video|film|stream|cinema|bunny|forest|sintel)\b/.test(q);

      if (wantsRide) {
        return backgroundTasks.find((t) => t.surfaceType === 'ride');
      }
      if (wantsMap) {
        return backgroundTasks.find((t) => t.surfaceType === 'map');
      }
      if (wantsVideo) {
        return backgroundTasks.find((t) => t.surfaceType === 'video');
      }

      const tokens = q.split(/\s+/).filter((tok) => tok.length > 2);
      return (
        backgroundTasks.find((t) => {
          const hay = `${t.connectorId} ${t.serviceName} ${t.surfaceType} ${t.title}`.toLowerCase();
          return hay.includes(q) || tokens.some((tok) => hay.includes(tok));
        }) || backgroundTasks[0]
      );
    },
    [backgroundTasks]
  );

  const handleApplyResult = useCallback(
    (
      res: OSInterpretationResult,
      originalUtterance: string,
      keepCurrentOverlay = false,
      connectorsOverride?: ConnectorProfile[]
    ) => {
      const activeConnectors = connectorsOverride ?? connectors;
      if (res.interactionId) setPreviousInteractionId(res.interactionId);

      const resolveValidOverlay = (candidate: ActiveOverlay): ActiveOverlay => {
        if (candidate === 'none' || candidate === 'live_chat') return 'none';
        if (
          candidate === 'foreground_task' &&
          !backgroundTasks.some((t) => t.id === foregroundTaskIdRef.current)
        ) {
          return 'none';
        }
        if (candidate === 'grounded_result' && !groundedResult) return 'none';
        if (candidate === 'camera' && !cameraDirective) return 'none';
        if (candidate === 'ambiguity' && ambiguityOptions.length === 0) return 'none';
        if (candidate === 'auth_modal' && !pendingAuthConnector) return 'none';
        return candidate;
      };

      const consumeKeyboardReturnOverlay = (): ActiveOverlay => {
        const origin = keyboardOriginOverlayRef.current;
        keyboardOriginOverlayRef.current = 'none';
        return resolveValidOverlay(origin);
      };

      // Direct actions execute silently & transparently with zero spoken or written feedback
      // (Eyes-Free Mode emits tactile [18] confirmation + concise voice cue).
      if (res.intentType === 'ephemeral_setting' && res.settingChange) {
        setBriefStatusReply('');
        if (settings.eyesFreeMode) {
          triggerHaptic([18]);
        }
        const outcome = applySettingMutation(res.settingChange, res.ambientGradient);
        if (res.settingChange.setting === 'eyes_free_mode') {
          const turnedOn =
            typeof res.settingChange.booleanValue === 'boolean'
              ? res.settingChange.booleanValue
              : !settings.eyesFreeMode;
          triggerHaptic([18]);
          void speakBrief(
            turnedOn ? 'Eyes-Free Mode enabled. High contrast, large text, and voice narration active.' : 'Eyes-Free Mode off.',
            { force: true }
          );
        } else if (settings.eyesFreeMode) {
          void speakBrief(`Updated ${res.settingChange.setting.replace(/_/g, ' ')}.`, { force: true });
        }
        if (outcome.openCatalog) {
          keyboardOriginOverlayRef.current = 'none';
          setOverlay('settings_catalog');
        } else {
          if (!keepCurrentOverlay) {
            setOverlay(consumeKeyboardReturnOverlay());
          }
          if (outcome.hudKind) {
            triggerEphemeralHUD(outcome.hudKind);
          }
        }
        return;
      }

      // Compound Intent Macro Chains ("Harmonize" sequential 160ms stagger)
      if (res.intentType === 'macro_execution' && res.macroSteps?.length) {
        keyboardOriginOverlayRef.current = 'none';
        setBriefStatusReply('');
        triggerHaptic([18]);
        executeMacroSteps(res.macroSteps, activeConnectors);
        if (settings.eyesFreeMode) {
          void speakBrief(`Running ${res.macroSteps.length} actions.`, { force: true });
        }
        return;
      }

      // Personal Memory Vault (save fact / semantic recall / open vault)
      if (res.intentType === 'memory_vault' && res.memoryAction) {
        keyboardOriginOverlayRef.current = 'none';
        const { operation, title, content, query } = res.memoryAction;
        if (operation === 'save' && content) {
          addMemoryItem(title || 'Saved Memory', content, 'voice');
          triggerHaptic([18]);
          setBriefStatusReply(`Saved to Memory Vault: ${title || content.slice(0, 42)}`);
          window.setTimeout(() => setBriefStatusReply(''), 3500);
          if (settings.eyesFreeMode) {
            void speakBrief(`Saved ${title || 'memory'} to Memory Vault.`, { force: true });
          }
          if (!keepCurrentOverlay) {
            setOverlay('none');
          }
          return;
        }
        if (operation === 'query') {
          const q = (query || originalUtterance).trim();
          setMemoryInitialQuery(q);
          setMemoryInitialResult(null);
          setOverlay('memory_vault');
          const started = performance.now();
          const maskedQuery = maskSensitiveText(q);
          let totalMasked = maskedQuery.maskedCount;
          const maskedVault = memoryVault.map((item) => {
            const mt = maskSensitiveText(item.title);
            const mc = maskSensitiveText(item.content);
            totalMasked += mt.maskedCount + mc.maskedCount;
            return { ...item, title: mt.sanitizedText, content: mc.sanitizedText };
          });
          void fetch('/api/os/memory/query', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              query: maskedQuery.sanitizedText,
              items: maskedVault,
              contacts: DEFAULT_CONTACTS,
            }),
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((rawData: MemoryQueryResponse | null) => {
              if (!rawData) return;
              const data = rehydrateObjectStrings(rawData);
              setMemoryInitialResult(data);
              recordTelemetry({
                utterance: q,
                endpoint: '/api/os/memory/query',
                decisionRoute: data.model,
                latencyMs: Math.round(performance.now() - started),
                zeroOutputTokenSaved: false,
                offlineHandled: false,
                privacyMaskedCount: totalMasked,
              });
              if ((settings.voiceReplies || settings.eyesFreeMode) && data.answer) {
                void speakBrief(data.answer, { force: settings.eyesFreeMode });
              }
            })
            .catch(() => {
              // Handled gracefully inside overlay
            });
          return;
        }
        setOverlay('memory_vault');
        return;
      }

      // Gemini Live Voice & Bilingual Interpreter launch
      if (res.intentType === 'live_interpreter') {
        keyboardOriginOverlayRef.current = 'none';
        setBriefStatusReply('');
        setLiveDirective(res.liveInterpreter ?? { sourceLanguage: 'English', targetLanguage: 'Spanish' });
        setOverlay('live_interpreter');
        return;
      }

      // Direct camera / live translation / visual lens launch -> executes silently
      if (res.intentType === 'camera_action' && res.cameraAction) {
        setBriefStatusReply('');
        keyboardOriginOverlayRef.current = 'none';
        setCameraDirective(res.cameraAction);
        setOverlay('camera');
        return;
      }

      // OS Navigation commands (exit, running actions, background, go back, close all, switch task)
      if (res.intentType === 'os_navigation' && res.osNavigation) {
        setBriefStatusReply('');
        const { action, targetQuery } = res.osNavigation;
        const currentOverlay = overlayRef.current;
        const effectiveOverlay =
          currentOverlay === 'live_chat' && keyboardOriginOverlayRef.current !== 'none'
            ? keyboardOriginOverlayRef.current
            : currentOverlay;
        const activeFgId = foregroundTaskIdRef.current;
        const cleanTarget = (targetQuery || '').trim().toLowerCase();

        const openTaskInForeground = (task: BackgroundTask) => {
          keyboardOriginOverlayRef.current = 'none';
          setForegroundTaskId(task.id);
          if (task.surfaceType === 'map') {
            const savedMode = String(task.payload.mapMode || 'place');
            setMapEmbedMode(
              savedMode === 'directions' || savedMode === 'search' ? savedMode : 'place'
            );
          }
          setOverlay('foreground_task');
        };

        const findSpecificTask = (q: string): BackgroundTask | undefined => {
          if (!q) return undefined;
          if (/\b(ride|veloride|car|driver)\b/.test(q)) {
            return backgroundTasks.find((t) => t.surfaceType === 'ride');
          }
          if (/\b(map|maps|routeflow|route|nav|navigation|directions)\b/.test(q)) {
            return backgroundTasks.find((t) => t.surfaceType === 'map');
          }
          if (/\b(movie|video|film|stream|cinema|bunny|forest|sintel)\b/.test(q)) {
            return backgroundTasks.find((t) => t.surfaceType === 'video');
          }
          if (/\b(message|chat|sms|pulsechat|text)\b/.test(q)) {
            return backgroundTasks.find((t) => t.surfaceType === 'message');
          }
          const tokens = q.split(/\s+/).filter((tok) => tok.length > 2);
          return backgroundTasks.find((t) => {
            const hay = `${t.connectorId} ${t.serviceName} ${t.surfaceType} ${t.title}`.toLowerCase();
            return hay.includes(q) || tokens.some((tok) => hay.includes(tok));
          });
        };

        if (action === 'exit_current') {
          keyboardOriginOverlayRef.current = 'none';
          if (cleanTarget) {
            if (/\b(camera|lens|translator|translate|selfie|scanner)\b/.test(cleanTarget)) {
              setCameraDirective(null);
              if (effectiveOverlay === 'camera' || currentOverlay === 'live_chat') {
                setOverlay('none');
              }
              return;
            }
            if (/\b(settings|catalog|preferences)\b/.test(cleanTarget)) {
              if (effectiveOverlay === 'settings_catalog' || currentOverlay === 'live_chat') {
                setOverlay('none');
              }
              return;
            }
            if (/\b(categories|menu)\b/.test(cleanTarget)) {
              if (effectiveOverlay === 'categories' || currentOverlay === 'live_chat') {
                setOverlay('none');
              }
              return;
            }
            if (/\b(running|tasks|actions|switcher)\b/.test(cleanTarget)) {
              if (effectiveOverlay === 'running_actions' || currentOverlay === 'live_chat') {
                setOverlay('none');
              }
              return;
            }
            if (/\b(youtube|search|results|summary)\b/.test(cleanTarget)) {
              if (effectiveOverlay === 'grounded_result' || currentOverlay === 'live_chat') {
                setOverlay('none');
              }
              return;
            }
            const specificTask = findSpecificTask(cleanTarget);
            if (specificTask) {
              setBackgroundTasks((prev) => prev.filter((t) => t.id !== specificTask.id));
              if (activeFgId === specificTask.id) {
                setForegroundTaskId(null);
                if (effectiveOverlay === 'foreground_task' || currentOverlay === 'live_chat') {
                  setOverlay('none');
                }
              }
              return;
            }
          }

          if (effectiveOverlay === 'foreground_task' && activeFgId) {
            setBackgroundTasks((prev) => prev.filter((t) => t.id !== activeFgId));
            setForegroundTaskId(null);
            setOverlay('none');
          } else if (effectiveOverlay !== 'none') {
            if (effectiveOverlay === 'camera') setCameraDirective(null);
            setOverlay('none');
          } else if (backgroundTasks.length > 0) {
            const topId = backgroundTasks[0].id;
            setBackgroundTasks((prev) => prev.filter((t) => t.id !== topId));
            if (activeFgId === topId) setForegroundTaskId(null);
            setOverlay('none');
          } else {
            setOverlay('none');
          }
          return;
        }

        if (action === 'minimize_to_background' || action === 'go_home') {
          keyboardOriginOverlayRef.current = 'none';
          setOverlay('none');
          return;
        }

        if (action === 'go_back') {
          if (currentOverlay === 'live_chat' && keyboardOriginOverlayRef.current !== 'none') {
            setOverlay(consumeKeyboardReturnOverlay());
            return;
          }
          const prev = previousOverlayRef.current;
          const validPrev = prev !== currentOverlay ? resolveValidOverlay(prev) : 'none';
          setOverlay(validPrev);
          return;
        }

        if (action === 'show_running_actions') {
          keyboardOriginOverlayRef.current = 'none';
          setOverlay('running_actions');
          return;
        }

        if (action === 'clear_all_tasks') {
          keyboardOriginOverlayRef.current = 'none';
          setBackgroundTasks([]);
          setForegroundTaskId(null);
          setCameraDirective(null);
          setOverlay('none');
          return;
        }

        if (action === 'open_categories') {
          keyboardOriginOverlayRef.current = 'none';
          setOverlay('categories');
          return;
        }

        if (action === 'open_keyboard') {
          if (currentOverlay !== 'live_chat') {
            keyboardOriginOverlayRef.current = currentOverlay;
          }
          pauseForManualEdit();
          setShowOnScreenKeyboard(true);
          setOverlay('live_chat');
          window.setTimeout(() => inputRef.current?.focus(), 40);
          return;
        }

        if (action === 'open_memory_vault') {
          keyboardOriginOverlayRef.current = 'none';
          setMemoryInitialQuery('');
          setMemoryInitialResult(null);
          setOverlay('memory_vault');
          return;
        }

        if (action === 'open_live_interpreter') {
          keyboardOriginOverlayRef.current = 'none';
          setLiveDirective({ sourceLanguage: 'English', targetLanguage: 'Spanish' });
          setOverlay('live_interpreter');
          return;
        }

        if (action === 'open_live_copilot') {
          keyboardOriginOverlayRef.current = 'none';
          setLiveCoPilotSource(res.osNavigation.preferredSource || 'camera');
          setOverlay('live_copilot');
          return;
        }

        if (action === 'open_telemetry') {
          keyboardOriginOverlayRef.current = 'none';
          setOverlay('telemetry');
          return;
        }

        if (action === 'open_workspace') {
          keyboardOriginOverlayRef.current = 'none';
          setOverlay('workspace');
          return;
        }

        if (action === 'cancel_daemon') {
          keyboardOriginOverlayRef.current = 'none';
          void cancelCloudDaemonTask();
          setBriefStatusReply('Background daemon cancelled.');
          window.setTimeout(() => setBriefStatusReply(''), 2800);
          setOverlay('none');
          return;
        }

        if (action === 'switch_task') {
          if (backgroundTasks.length === 0) {
            setOverlay('running_actions');
            return;
          }
          if (!cleanTarget || /\b(next|other|another|previous|prev|last)\b/.test(cleanTarget)) {
            const currentIdx = backgroundTasks.findIndex((t) => t.id === activeFgId);
            const delta = /\b(previous|prev|last)\b/.test(cleanTarget) ? -1 : 1;
            const nextIdx =
              currentIdx === -1
                ? 0
                : (currentIdx + delta + backgroundTasks.length) % backgroundTasks.length;
            openTaskInForeground(backgroundTasks[nextIdx]);
            return;
          }
          const matched = findSpecificTask(cleanTarget) || findMatchingBackgroundTask(cleanTarget);
          if (matched) {
            openTaskInForeground(matched);
          } else {
            setOverlay('running_actions');
          }
          return;
        }
        return;
      }

      // Ambiguous intent or multiple options -> ask for clarification and show alternatives.
      if (res.intentType === 'ambiguous_options' && res.ambiguityOptions?.length) {
        const promptText = res.spokenReply?.trim() || 'How would you like to proceed?';
        keyboardOriginOverlayRef.current = 'none';
        setBriefStatusReply('');
        setAmbiguityPrompt(promptText);
        setAmbiguityOptions(res.ambiguityOptions);
        setOverlay('ambiguity');
        if (settings.eyesFreeMode) {
          triggerHaptic([25, 55, 25]);
        }
        if (settings.voiceReplies || settings.eyesFreeMode) {
          void speakBrief(promptText, { force: settings.eyesFreeMode });
        }
        return;
      }

      // Direct service execution -> execute silently without spoken or written feedback.
      if (res.intentType === 'direct_service_execution' && res.serviceAction) {
        keyboardOriginOverlayRef.current = 'none';
        setBriefStatusReply('');
        const targetConn = activeConnectors.find((c) => c.id === res.serviceAction?.connectorId);
        if (targetConn && !targetConn.connected) {
          setPendingAuthConnector(targetConn);
          setPendingUtteranceAfterAuth(originalUtterance);
          setOverlay('auth_modal');
          return;
        }
        if (settings.eyesFreeMode) {
          triggerHaptic([18]);
          void speakBrief(res.serviceAction.notificationText || res.serviceAction.title || 'Done.', { force: true });
        }
        spawnOrUpdateTask(res.serviceAction, activeConnectors);
        return;
      }

      if (res.intentType === 'foreground_surface') {
        keyboardOriginOverlayRef.current = 'none';
        setBriefStatusReply('');
        const match = findMatchingBackgroundTask(res.targetForegroundQuery || originalUtterance);
        if (match) {
          setForegroundTaskId(match.id);
          if (match.surfaceType === 'map') {
            const savedMode = String(match.payload.mapMode || 'place');
            setMapEmbedMode(
              savedMode === 'directions' || savedMode === 'search' ? savedMode : 'place'
            );
          }
          setOverlay('foreground_task');
        } else {
          setOverlay('none');
        }
        return;
      }

      if (res.intentType === 'category_customization' && res.categoryMutation) {
        keyboardOriginOverlayRef.current = 'none';
        setBriefStatusReply('');
        const { operation, verb, newVerb } = res.categoryMutation;
        if (operation === 'add' && verb) {
          setCategories((prev) => {
            if (prev.some((c) => c.verb.toLowerCase() === verb.toLowerCase())) return prev;
            return [
              ...prev,
              {
                id: verb.toLowerCase().replace(/\s+/g, '-'),
                verb,
                samplePrompts: [`Start ${verb.toLowerCase()} session`],
                isCustom: true,
              },
            ];
          });
          setOverlay('categories');
        } else if (operation === 'remove' && verb) {
          setCategories((prev) => prev.filter((c) => c.verb.toLowerCase() !== verb.toLowerCase()));
          setOverlay('categories');
        } else if (operation === 'rename' && verb && newVerb) {
          setCategories((prev) =>
            prev.map((c) => (c.verb.toLowerCase() === verb.toLowerCase() ? { ...c, verb: newVerb } : c))
          );
          setOverlay('categories');
        }
        return;
      }

      if (res.intentType === 'grounded_response' && res.groundedResponse) {
        keyboardOriginOverlayRef.current = 'none';
        setBriefStatusReply('');
        setGroundedResult(res.groundedResponse);
        setOverlay('grounded_result');
        if (settings.voiceReplies && res.spokenReply?.trim()) {
          void speakBrief(res.spokenReply.trim());
        }
        return;
      }

      if (res.intentType === 'compute_utility' && res.computeResult) {
        keyboardOriginOverlayRef.current = 'none';
        setBriefStatusReply('');
        setComputeResult(res.computeResult);
        setOverlay('compute_result');
        if ((settings.voiceReplies || settings.eyesFreeMode) && res.spokenReply?.trim()) {
          void speakBrief(res.spokenReply.trim(), { force: settings.eyesFreeMode });
        }
        return;
      }

      if (res.intentType === 'workspace_action' && res.workspaceAction) {
        keyboardOriginOverlayRef.current = 'none';
        setBriefStatusReply('');
        void runWorkspaceCommand(res.workspaceAction.utterance, {
          openOverlay: res.workspaceAction.openOverlay !== false,
        });
        return;
      }

      if (res.intentType === 'daemon_start' && res.daemonDirective) {
        keyboardOriginOverlayRef.current = 'none';
        setBriefStatusReply('');
        void startCloudDaemonTask(res.daemonDirective.prompt, res.daemonDirective.title);
        return;
      }

      if (res.intentType === 'connector_auth' && res.targetAuthConnectorId) {
        keyboardOriginOverlayRef.current = 'none';
        setBriefStatusReply('');
        const conn = activeConnectors.find((c) => c.id === res.targetAuthConnectorId);
        if (conn) {
          setPendingAuthConnector(conn);
          setPendingUtteranceAfterAuth(originalUtterance);
          setOverlay('auth_modal');
          return;
        }
      }

      // Pure informational / clarifying response when no direct action was returned
      if (res.spokenReply?.trim()) {
        const replyText = res.spokenReply.trim();
        setBriefStatusReply(replyText);
        if (settings.voiceReplies) {
          void speakBrief(replyText);
        }
        window.setTimeout(() => setBriefStatusReply(''), 5500);
      } else {
        setBriefStatusReply('');
      }
      if (!keepCurrentOverlay) {
        setOverlay(consumeKeyboardReturnOverlay());
      }
    },
    [
      addMemoryItem,
      ambiguityOptions.length,
      applySettingMutation,
      backgroundTasks,
      cameraDirective,
      cancelCloudDaemonTask,
      connectors,
      executeMacroSteps,
      findMatchingBackgroundTask,
      groundedResult,
      memoryVault,
      pauseForManualEdit,
      pendingAuthConnector,
      recordTelemetry,
      runWorkspaceCommand,
      settings.eyesFreeMode,
      settings.voiceReplies,
      spawnOrUpdateTask,
      speakBrief,
      startCloudDaemonTask,
      triggerEphemeralHUD,
      triggerHaptic,
    ]
  );

  const executePrompt = useCallback(
    async (
      utterance: string,
      opts?: {
        keepCurrentOverlay?: boolean;
        connectorsOverride?: ConnectorProfile[];
        resetInteractionChain?: boolean;
      }
    ) => {
      const trimmed = utterance.trim();
      if (!trimmed) return;
      const keepCurrentOverlay = Boolean(opts?.keepCurrentOverlay);
      const effectiveConnectors = opts?.connectorsOverride ?? connectors;
      const effectivePreviousInteractionId = opts?.resetInteractionChain
        ? undefined
        : previousInteractionId;

      cancelCapture();
      abortInFlightRequest();
      const mySeq = ++requestSeqRef.current;
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const clientTimeoutId = window.setTimeout(() => controller.abort(), 25000);

      const startedAt = performance.now();

      // Hybrid Offline Local Kernel Fallback (< 15ms) when browser is offline
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const offlineRes = resolveOfflineCommand(trimmed, settings, memoryVault);
        if (offlineRes) {
          recordTelemetry({
            utterance: trimmed,
            endpoint: 'offline-local-kernel',
            decisionRoute: offlineRes.decisionRoute,
            confidence: 1,
            latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
            zeroOutputTokenSaved: true,
            offlineHandled: true,
          });
          handleApplyResult(offlineRes, trimmed, keepCurrentOverlay, effectiveConnectors);
          return;
        }
      }

      setResolvingUtterance(trimmed);
      setTextDraft(trimmed);
      setIsProcessing(true);
      setShowOnScreenKeyboard(false);
      if (!keepCurrentOverlay) {
        setOverlay('live_chat');
      }

      try {
        // On-Device Privacy Shield: tokenize sensitive PII locally before outbound Gemini API call
        const maskedUtterance = maskSensitiveText(trimmed);
        let totalMasked = maskedUtterance.maskedCount;
        const maskedMemoryVault = memoryVault.map((item) => {
          const mt = maskSensitiveText(item.title);
          const mc = maskSensitiveText(item.content);
          totalMasked += mt.maskedCount + mc.maskedCount;
          return { ...item, title: mt.sanitizedText, content: mc.sanitizedText };
        });

        const response = await fetch('/api/os/interpret', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            utterance: maskedUtterance.sanitizedText,
            previousInteractionId: effectivePreviousInteractionId,
            osContext: {
              volume,
              brightness,
              backgroundColor,
              dnd,
              settings,
              battery,
              userLocation: userLocation ?? undefined,
              homeAddress: DEFAULT_HOME_ADDRESS,
              categories,
              connectors: effectiveConnectors,
              contacts: DEFAULT_CONTACTS,
              activeTasks: backgroundTasks.map(({ id, connectorId, serviceName, title, surfaceType }) => ({
                id,
                connectorId,
                serviceName,
                title,
                surfaceType,
              })),
              mediaCatalog: DEFAULT_MEDIA_CATALOG,
              memoryVault: maskedMemoryVault,
            },
          }),
        });

        if (mySeq !== requestSeqRef.current) return;

        if (!response.ok) {
          const errData = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(errData.error || `HTTP ${response.status}`);
        }
        const rawData = (await response.json()) as OSInterpretationResult;
        if (mySeq !== requestSeqRef.current) return;

        const data = rehydrateObjectStrings(rawData);

        const route = data.decisionRoute || '';
        const zeroTokenSaved =
          route.startsWith('gemini-decision-2') &&
          !route.includes('->gemini-3.5') &&
          !route.includes('->gemini-helium');

        recordTelemetry({
          utterance: trimmed,
          endpoint: '/api/os/interpret',
          decisionRoute: route || data.intentType,
          confidence: data.decisionConfidence,
          interactionId: data.interactionId,
          latencyMs: Math.round(performance.now() - startedAt),
          zeroOutputTokenSaved: zeroTokenSaved,
          offlineHandled: false,
          privacyMaskedCount: totalMasked,
        });

        handleApplyResult(data, trimmed, keepCurrentOverlay, effectiveConnectors);
      } catch (err: unknown) {
        if (mySeq !== requestSeqRef.current) return;
        const isAbort = (err as { name?: string })?.name === 'AbortError';

        // Seamless Hybrid Offline Kernel fallback on network/fetch outage
        if (!isAbort) {
          const offlineRes = resolveOfflineCommand(trimmed, settings, memoryVault);
          if (offlineRes) {
            recordTelemetry({
              utterance: trimmed,
              endpoint: 'offline-local-kernel',
              decisionRoute: offlineRes.decisionRoute,
              confidence: 1,
              latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
              zeroOutputTokenSaved: true,
              offlineHandled: true,
            });
            handleApplyResult(offlineRes, trimmed, keepCurrentOverlay, effectiveConnectors);
            return;
          }
        }

        if (settings.eyesFreeMode) {
          triggerHaptic([45, 70, 45]);
        }
        if (isAbort) {
          setBriefStatusReply('Request cancelled or timed out');
          window.setTimeout(() => setBriefStatusReply(''), 3000);
        } else {
          const msg = err instanceof Error ? err.message : 'Connection error';
          setBriefStatusReply(msg);
          window.setTimeout(() => setBriefStatusReply(''), 3500);
        }
        if (!keepCurrentOverlay) {
          setOverlay('none');
        }
      } finally {
        window.clearTimeout(clientTimeoutId);
        if (mySeq === requestSeqRef.current) {
          abortControllerRef.current = null;
          setIsProcessing(false);
          setResolvingUtterance('');
          setTextDraft('');
          setLiveTranscript('');
        }
      }
    },
    [
      abortInFlightRequest,
      backgroundColor,
      backgroundTasks,
      battery,
      brightness,
      cancelCapture,
      categories,
      connectors,
      dnd,
      handleApplyResult,
      memoryVault,
      previousInteractionId,
      recordTelemetry,
      setLiveTranscript,
      settings,
      triggerHaptic,
      userLocation,
      volume,
    ]
  );

  executePromptRef.current = executePrompt;

  // Web Share Target intake: route incoming shared_url / shared_text / shared_title on initial mount
  useEffect(() => {
    if (shareTargetHandledRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sharedUrl = (params.get('shared_url') || '').trim();
    const sharedText = (params.get('shared_text') || '').trim();
    const sharedTitle = (params.get('shared_title') || '').trim();
    if (!sharedUrl && !sharedText && !sharedTitle) return;

    shareTargetHandledRef.current = true;
    const cleanUrl = `${window.location.pathname}${window.location.hash}`;
    window.history.replaceState({}, document.title, cleanUrl);

    const embeddedUrlMatch = sharedText.match(/https?:\/\/[^\s<>"]+/i);
    const resolvedUrl = sharedUrl || (embeddedUrlMatch ? embeddedUrlMatch[0] : '');

    if (resolvedUrl) {
      void executePromptRef.current(`Summarize shared link: ${resolvedUrl}`);
      return;
    }

    const noteTitle = sharedTitle || sharedText.split(/\s+/).slice(0, 5).join(' ') || 'Shared Note';
    const noteContent =
      sharedTitle && sharedText ? `${sharedTitle} — ${sharedText}` : sharedText || sharedTitle;
    addMemoryItem(noteTitle, noteContent, 'voice');
    setBriefStatusReply(`Saved shared note to Memory Vault: ${noteTitle}`);
    window.setTimeout(() => setBriefStatusReply(''), 3500);
    setOverlay('memory_vault');
  }, [addMemoryItem]);

  // Global tap-only ambient voice listener: keeps idle microphone hardware strictly OFF
  // until an explicit non-interactive tap (zero wheel, scroll, or swipe mic triggers).
  useEffect(() => {
    let downPos: { x: number; y: number } | null = null;

    const activateAmbientVoiceOnTap = (target: HTMLElement | null) => {
      if (overlay === 'live_chat' || settings.flashlight || isProcessing || isTranscribingAudio) {
        return;
      }
      if (document.querySelector('[data-mic-busy="true"]')) {
        return;
      }
      if (
        target?.closest(
          'button, a, input, textarea, select, label, [role="button"], [data-no-ambient-voice="true"]'
        )
      ) {
        return;
      }

      if (isCapturingCommand && isAmbientCapture) {
        if (!liveTranscript.trim()) {
          extendAmbientWindow(3000);
        }
        return;
      }
      if (isCapturingCommand) {
        return;
      }

      startManualCapture({ ambientWindowMs: 3000, silentFallback: true });
    };

    const onPointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerCancel = () => {
      downPos = null;
    };

    const onClick = (e: MouseEvent) => {
      if (downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 12) {
        downPos = null;
        return;
      }
      downPos = null;
      activateAmbientVoiceOnTap(e.target instanceof HTMLElement ? e.target : null);
    };

    document.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
    document.addEventListener('pointercancel', onPointerCancel, { capture: true, passive: true });
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, { capture: true });
      document.removeEventListener('pointercancel', onPointerCancel, { capture: true });
      document.removeEventListener('click', onClick);
    };
  }, [
    extendAmbientWindow,
    isAmbientCapture,
    isCapturingCommand,
    isProcessing,
    isTranscribingAudio,
    liveTranscript,
    overlay,
    settings.flashlight,
    startManualCapture,
  ]);

  // Tap on Live Transcript (from main screen OR the floating bar inside any running app)
  // -> stops mic/pending timer immediately and opens the borderless On-Screen Keyboard
  const handleTapTranscriptToEdit = () => {
    if (isProcessing || isTranscribingAudio) {
      abortInFlightRequest();
    }
    if (overlayRef.current !== 'live_chat') {
      keyboardOriginOverlayRef.current = overlayRef.current;
    }
    pauseForManualEdit();
    setTextDraft(liveTranscript || resolvingUtterance || textDraft);
    setShowOnScreenKeyboard(true);
    setOverlay('live_chat');
    window.setTimeout(() => inputRef.current?.focus(), 40);
  };

  const closeLiveChatOverlay = () => {
    abortInFlightRequest();
    cancelCapture();
    setShowOnScreenKeyboard(false);
    const origin = keyboardOriginOverlayRef.current;
    keyboardOriginOverlayRef.current = 'none';
    const canRestoreOrigin =
      origin !== 'none' &&
      origin !== 'live_chat' &&
      (origin !== 'foreground_task' ||
        backgroundTasks.some((t) => t.id === foregroundTaskIdRef.current)) &&
      (origin !== 'grounded_result' || Boolean(groundedResult)) &&
      (origin !== 'camera' || Boolean(cameraDirective)) &&
      (origin !== 'ambiguity' || ambiguityOptions.length > 0) &&
      (origin !== 'auth_modal' || Boolean(pendingAuthConnector));
    setOverlay(canRestoreOrigin ? origin : 'none');
  };

  const activeForegroundTask = useMemo(
    () => backgroundTasks.find((t) => t.id === foregroundTaskId) || null,
    [backgroundTasks, foregroundTaskId]
  );

  // Programmatic full-screen video playback with muted fallback when browser autoplay gesture expired
  useEffect(() => {
    if (overlay === 'foreground_task' && activeForegroundTask?.surfaceType === 'video' && videoRef.current) {
      const vid = videoRef.current;
      vid.volume = Math.min(1, Math.max(0, volume / 100));
      vid.muted = false;
      const playPromise = vid.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            setIsVideoPlaying(true);
            setIsVideoMutedFallback(false);
          })
          .catch(() => {
            vid.muted = true;
            setIsVideoMutedFallback(true);
            vid
              .play()
              .then(() => setIsVideoPlaying(true))
              .catch(() => setIsVideoPlaying(false));
          });
      }
    }
  }, [activeForegroundTask, overlay, volume]);

  const mapsApiKey = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_GOOGLE_MAPS_API_KEY;

  const listeningStatusLabel = isProcessing
    ? 'Resolving...'
    : isTranscribingAudio
      ? 'Transcribing voice...'
      : showOnScreenKeyboard
        ? 'Edit intent'
        : isUsingRecorderFallback
          ? 'Recording voice...'
          : isCapturingCommand
            ? ''
            : 'Tap Listen or type';

  const canvasFilter = [
    `brightness(${brightness}%)`,
    settings.highContrast ? 'contrast(1.18)' : '',
    settings.grayscale ? 'grayscale(100%)' : '',
    settings.nightShift ? 'sepia(22%) saturate(112%)' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const pauseSecondsLabel = (settings.speechPauseMs / 1000).toFixed(1).replace(/\.0$/, '');
  const isLightCanvas = isLightColor(backgroundColor);

  return (
    <>
      {/* Full-Screen High-Luminance Screen Flashlight / Torch */}
      {settings.flashlight && (
        <button
          type="button"
          onClick={() => applySettingMutation({ setting: 'flashlight', booleanValue: false })}
          aria-label="Turn off flashlight"
          className="fixed inset-0 z-[80] bg-white text-neutral-900 flex flex-col items-center justify-end pb-12 cursor-pointer"
        >
          <span className="text-xs font-light tracking-widest uppercase text-neutral-400">
            Tap anywhere to turn off flashlight
          </span>
        </button>
      )}

      <div
        data-theme={isLightCanvas ? 'light' : 'dark'}
        data-reduce-motion={settings.reduceMotion ? 'true' : undefined}
        style={{
          backgroundColor,
          backgroundImage: ambientGradient || 'none',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          filter: canvasFilter,
          ['--armonia-pause-ms' as string]: `${settings.speechPauseMs}ms`,
          ['--armonia-ambient-ms' as string]: '3000ms',
        }}
        className="h-[100dvh] w-full flex flex-col items-center justify-center transition-colors duration-700 select-none overflow-hidden"
      >
        {/* Warm Night Shift Atmospheric Screen Tint */}
        {settings.nightShift && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-[60] bg-amber-500/[0.08] mix-blend-screen"
          />
        )}

        {/* Discrete Boundaryless Ambient Live Voice Indicator (icon-only until speech arrives) */}
        {overlay !== 'live_chat' &&
          (isAmbientCapture ||
            isCapturingCommand ||
            isTranscribingAudio ||
            isReviewingTranscript ||
            isProcessing) &&
          (() => {
            const transcriptText = isProcessing
              ? resolvingUtterance || 'Resolving...'
              : isTranscribingAudio
                ? liveTranscript.trim() || 'Transcribing...'
                : liveTranscript.trim();
            const hasText = Boolean(transcriptText);
            return (
              <div
                className={`pointer-events-none fixed top-0 left-0 right-0 z-[70] pt-[max(0.75rem,env(safe-area-inset-top))] px-5 transition animate-fade-up ${
                  hasText
                    ? isLightCanvas
                      ? 'pb-3 bg-gradient-to-b from-[#f4f3ef]/92 via-[#f4f3ef]/65 to-transparent backdrop-blur-sm'
                      : 'pb-3 bg-gradient-to-b from-[#0b0e18]/85 via-[#0b0e18]/50 to-transparent backdrop-blur-sm'
                    : ''
                }`}
              >
                <div className="max-w-[440px] mx-auto flex items-center">
                  <div
                    data-no-ambient-voice="true"
                    role="button"
                    tabIndex={0}
                    aria-label={
                      hasText
                        ? 'Live voice transcript. Touch to open keyboard input.'
                        : 'Voice listening active. Touch to open keyboard input.'
                    }
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={handleTapTranscriptToEdit}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleTapTranscriptToEdit();
                      }
                    }}
                    className={`pointer-events-auto flex items-center gap-2.5 py-1.5 cursor-text transition ${
                      hasText ? 'w-full' : 'px-1'
                    }`}
                  >
                    {isProcessing || isTranscribingAudio ? (
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full bg-sky-200 animate-pulse shrink-0"
                      />
                    ) : isReviewingTranscript ? (
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full bg-sky-200/90 shrink-0"
                      />
                    ) : (
                      <span aria-hidden="true" className="flex items-center gap-0.5 h-3.5 shrink-0">
                        <span className="w-0.5 h-full rounded-full bg-sky-200/90 animate-armonia-eq" />
                        <span
                          className="w-0.5 h-full rounded-full bg-sky-200/90 animate-armonia-eq"
                          style={{ animationDelay: '0.16s' }}
                        />
                        <span
                          className="w-0.5 h-full rounded-full bg-sky-200/90 animate-armonia-eq"
                          style={{ animationDelay: '0.32s' }}
                        />
                      </span>
                    )}

                    {hasText && (
                      <span className="flex-1 min-w-0 text-left text-xs sm:text-sm font-light leading-snug text-white/95 break-words">
                        {transcriptText}
                      </span>
                    )}

                    {!isProcessing &&
                      !isTranscribingAudio &&
                      !isReviewingTranscript &&
                      isUsingRecorderFallback && (
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            finishRecorderCaptureNow();
                          }}
                          className="px-1.5 py-0.5 text-[11px] font-light uppercase tracking-widest text-white/80 hover:text-white shrink-0 transition"
                        >
                          Done
                        </button>
                      )}

                    {!isProcessing && !isTranscribingAudio && liveTranscript.trim() && (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          void executePrompt(liveTranscript, { keepCurrentOverlay: true });
                        }}
                        aria-label="Send voice command"
                        className="p-1 text-white/85 hover:text-white flex items-center justify-center shrink-0 transition"
                      >
                        <ArrowUp className="w-4 h-4 stroke-[2]" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

        {mapsQuotaExceeded && (
          <div className="bg-white/[0.06] text-white/80 backdrop-blur-md px-4 py-2 text-xs md:text-sm text-center shrink-0 z-50 w-full">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-normal text-white hover:text-white/90"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}
        {/* Borderless OS Canvas Container (fits exact visible viewport height without cropping) */}
        <div className="relative flex flex-col justify-between w-full flex-1 min-h-0 max-w-[480px] px-5 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-hidden">
          {/* Ephemeral Auto-Fading Settings HUD (Completely borderless, fades after 3.5s) */}
          {ephemeralHUD && (
            <EphemeralSettingHUD
              hudKind={ephemeralHUD}
              settings={settings}
              battery={battery}
              wakeLockActive={wakeLockActive}
              isOverlayOpen={overlay !== 'none'}
              onRefreshTimer={triggerEphemeralHUD}
              onApplyMutation={handleDirectSettingChange}
              onOpenCatalog={() => {
                triggerEphemeralHUD(null);
                setOverlay('settings_catalog');
              }}
            />
          )}

          {/* HOME SCREEN: Hidden cleanly when any overlay is active so clock numerals never bleed through */}
          <div
            className={`flex-1 min-h-0 flex flex-col justify-between overflow-y-auto no-scrollbar transition-opacity duration-200 ${
              overlay === 'none' ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            {/* Quiet Optional Home Top Strip (Hidden whenever any overlay is active so battery never overlaps X buttons) */}
            <div className={`min-h-6 items-center justify-between px-1 ${overlay !== 'none' ? 'hidden' : 'flex'}`}>
              <div className="flex items-center gap-2.5 text-white/45">
                {settings.showStatusIndicators && (
                  <>
                    {settings.airplaneMode ? (
                      <Plane className="w-3.5 h-3.5" aria-label="Airplane mode on" />
                    ) : (
                      !settings.wifi && <WifiOff className="w-3.5 h-3.5" aria-label="Wi-Fi off" />
                    )}
                    {settings.bluetooth && !settings.airplaneMode && (
                      <Bluetooth className="w-3 h-3 opacity-70" aria-label="Bluetooth on" />
                    )}
                    {settings.dnd && <BellOff className="w-3.5 h-3.5" aria-label="Do Not Disturb on" />}
                    {settings.nightShift && <Moon className="w-3.5 h-3.5 text-amber-200/70" aria-label="Night Shift on" />}
                    {settings.keepScreenAwake && <Zap className="w-3 h-3 text-sky-200/70" aria-label="Screen wake lock on" />}
                  </>
                )}
              </div>

              {settings.showBatteryOnHome && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    triggerEphemeralHUD('check_battery');
                  }}
                  aria-label={`Battery ${battery.level}%${battery.charging ? ', charging' : ''}`}
                  className="flex items-center gap-1.5 text-xs font-light tabular-nums text-white/55 hover:text-white/90 transition"
                >
                  <span>{battery.level}%</span>
                  {battery.charging ? (
                    <BatteryCharging className="w-4 h-4 text-emerald-300/85" />
                  ) : (
                    <Battery
                      className={`w-4 h-4 ${
                        battery.level <= 20
                          ? 'text-rose-300/90'
                          : settings.batterySaver
                            ? 'text-amber-300/85'
                            : 'text-white/60'
                      }`}
                    />
                  )}
                </button>
              )}
            </div>

            {/* Clock + Futuristic Orbital Action Button directly below clock + Background Service Notifications */}
            <div className="flex flex-col items-center justify-center text-center my-auto">
              <LiveClock
                clockFormat={settings.clockFormat}
                showSeconds={settings.showSeconds}
                showDate={settings.showDate}
              />

              {/* Whisper-Quiet 1-Line Proactive Routine (only when confidence >= 0.82 and !dnd) */}
              {!dnd &&
                proactiveWhisper?.shouldSuggest &&
                proactiveWhisper.confidence >= 0.82 &&
                proactiveWhisper.label && (
                  <div className="mt-3 flex items-center justify-center gap-2 max-w-xs animate-fade-up">
                    <button
                      type="button"
                      onClick={() => {
                        const whisper = proactiveWhisper;
                        setProactiveWhisper(null);
                        triggerHaptic([18]);
                        if (whisper.routineId === 'resume_active_ride') {
                          setOverlay('running_actions');
                        } else if (whisper.macroSteps?.length) {
                          executeMacroSteps(whisper.macroSteps, connectors);
                        }
                      }}
                      className="text-xs font-light text-white/48 hover:text-white/90 truncate transition"
                    >
                      {proactiveWhisper.label}
                    </button>
                    <button
                      type="button"
                      onClick={() => setProactiveWhisper(null)}
                      aria-label="Dismiss routine suggestion"
                      className="p-0.5 text-white/25 hover:text-white/70 transition shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}

              {/* FUTURISTIC HARMONIC ACTION BUTTON: Placed directly below the clock (zero borders / zero rings) */}
              <div className="mt-10 flex flex-col items-center justify-center">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(12);
                    setShowOnScreenKeyboard(false);
                    setTextDraft('');
                    setOverlay('live_chat');
                    startManualCapture();
                  }}
                  aria-label="Activate Armonía"
                  className="group relative w-24 h-24 rounded-full flex items-center justify-center outline-none transition-transform duration-300 hover:scale-105 active:scale-95"
                >
                {/* Expanding harmonic wave ripple inviting interaction */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full bg-sky-200/[0.07] animate-armonia-ripple"
                />

                {/* Ambient soft lunar core luminescence */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-2 rounded-full bg-gradient-to-tr from-sky-300/15 via-white/10 to-indigo-300/15 blur-xl animate-armonia-breathe"
                />

                {/* Precision rotating specular orbital ring */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 120 120"
                  className="pointer-events-none absolute -inset-1.5 w-[calc(100%+12px)] h-[calc(100%+12px)] animate-armonia-orbit"
                >
                  <defs>
                    <linearGradient id="armoniaOrbitalGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop
                        offset="0%"
                        stopColor={isLightCanvas ? 'rgba(2, 132, 199, 0.85)' : 'rgba(186, 230, 253, 0.9)'}
                      />
                      <stop
                        offset="45%"
                        stopColor={isLightCanvas ? 'rgba(15, 23, 42, 0.3)' : 'rgba(255, 255, 255, 0.25)'}
                      />
                      <stop
                        offset="100%"
                        stopColor={isLightCanvas ? 'rgba(2, 132, 199, 0)' : 'rgba(186, 230, 253, 0)'}
                      />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="60"
                    cy="60"
                    r="55"
                    fill="none"
                    stroke={isLightCanvas ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.08)'}
                    strokeWidth="1"
                  />
                  <path
                    d="M 60 5 A 55 55 0 0 1 115 60"
                    fill="none"
                    stroke="url(#armoniaOrbitalGrad)"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 60 115 A 55 55 0 0 1 16 92"
                    fill="none"
                    stroke={isLightCanvas ? 'rgba(15, 23, 42, 0.35)' : 'rgba(255, 255, 255, 0.35)'}
                    strokeWidth="1.2"
                    strokeLinecap="round"
                  />
                </svg>

                {/* Translucent glass portal core */}
                <span
                  aria-hidden="true"
                  className={`relative w-full h-full rounded-full backdrop-blur-2xl transition-all duration-300 ${
                    isLightCanvas
                      ? 'bg-gradient-to-b from-slate-900/[0.08] via-slate-900/[0.04] to-slate-900/[0.02] shadow-[0_8px_28px_rgba(15,23,42,0.14),0_0_24px_rgba(2,132,199,0.12)] group-hover:shadow-[0_10px_32px_rgba(15,23,42,0.2),0_0_28px_rgba(2,132,199,0.22)]'
                      : 'bg-gradient-to-b from-white/[0.11] via-white/[0.04] to-white/[0.02] shadow-[0_8px_32px_rgba(0,0,0,0.45),0_0_28px_rgba(148,210,255,0.16)] group-hover:shadow-[0_8px_36px_rgba(0,0,0,0.5),0_0_34px_rgba(186,230,253,0.28)]'
                  }`}
                />
              </button>
            </div>

            {briefStatusReply && (
              <div className="mt-7 max-w-xs text-xs font-light leading-relaxed text-white/80 animate-fade-up">
                {briefStatusReply}
              </div>
            )}

            {!dnd && backgroundTasks.length > 0 && (
              <div className="mt-9 w-full space-y-3.5 max-h-44 overflow-y-auto no-scrollbar px-1">
                {backgroundTasks.map((task) => {
                  const isDaemon = task.connectorId === 'cloud-daemon';
                  const isDaemonRunning = isDaemon && task.daemonStatus === 'in_progress';
                  const isDaemonReady = isDaemon && task.daemonStatus === 'completed';

                  return (
                    <div
                      key={task.id}
                      className={`flex items-center justify-between gap-3 py-1 text-left transition animate-fade-up ${
                        isDaemonRunning ? 'animate-pulse' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (isDaemon) {
                            if (isDaemonReady && task.daemonResultSummary) {
                              setGroundedResult({
                                kind: 'search',
                                title: task.title,
                                summary: task.daemonResultSummary,
                                sources: task.daemonSources,
                              });
                              setOverlay('grounded_result');
                            } else if (isDaemonRunning) {
                              setBriefStatusReply('Cloud Daemon is still researching in the background...');
                              window.setTimeout(() => setBriefStatusReply(''), 3000);
                            }
                            return;
                          }
                          setForegroundTaskId(task.id);
                          if (task.surfaceType === 'map') {
                            const savedMode = String(task.payload.mapMode || 'place');
                            setMapEmbedMode(
                              savedMode === 'directions' || savedMode === 'search' ? savedMode : 'place'
                            );
                          }
                          setOverlay('foreground_task');
                        }}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left group"
                      >
                        <span className="shrink-0 text-white/55 group-hover:text-white/90 transition">
                          {isDaemon && (
                            <Sparkles
                              className={`w-4 h-4 ${
                                isDaemonReady ? 'text-emerald-200/90' : 'text-sky-200/85'
                              }`}
                            />
                          )}
                          {!isDaemon && task.surfaceType === 'map' && <Navigation className="w-4 h-4" />}
                          {!isDaemon && task.surfaceType === 'ride' && <Car className="w-4 h-4" />}
                          {!isDaemon && task.surfaceType === 'message' && (
                            <MessageSquare className="w-4 h-4" />
                          )}
                          {!isDaemon && task.surfaceType === 'video' && <Play className="w-4 h-4" />}
                        </span>
                        <span className="min-w-0 block">
                          <span className="block text-[10px] text-white/38 uppercase tracking-widest">
                            {task.serviceName}
                          </span>
                          <span className="block text-sm font-light text-white/85 group-hover:text-white truncate transition">
                            {task.statusText}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (isDaemon) {
                            void cancelCloudDaemonTask(task.id);
                          } else {
                            setBackgroundTasks((prev) => prev.filter((t) => t.id !== task.id));
                          }
                        }}
                        className="p-1.5 text-white/30 hover:text-white/80 transition"
                        aria-label={isDaemon ? `Cancel ${task.title}` : 'Dismiss notification'}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="h-4" />
        </div>

        {/* OVERLAY 1: LISTENING INTERFACE & TAP-TO-EDIT BORDERLESS KEYBOARD */}
        {overlay === 'live_chat' && (
          <div
            style={{ backgroundColor }}
            className="absolute inset-0 z-30 flex flex-col justify-between min-h-0 px-5 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-hidden animate-fade-up"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                {isCapturingCommand && !showOnScreenKeyboard && (
                  <span aria-hidden="true" className="flex items-center gap-0.5 h-3.5">
                    <span className="w-0.5 h-full rounded-full bg-sky-200/80 animate-armonia-eq" />
                    <span
                      className="w-0.5 h-full rounded-full bg-sky-200/80 animate-armonia-eq"
                      style={{ animationDelay: '0.18s' }}
                    />
                    <span
                      className="w-0.5 h-full rounded-full bg-sky-200/80 animate-armonia-eq"
                      style={{ animationDelay: '0.36s' }}
                    />
                  </span>
                )}
                <span className="text-xs font-light tracking-wider text-white/50">
                  {listeningStatusLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={closeLiveChatOverlay}
                className="p-2 text-white/45 hover:text-white/90 transition"
                aria-label="Close listening view"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Center Content */}
            <div className="my-auto px-1">
              {isProcessing || isTranscribingAudio ? (
                <div className="flex flex-col items-center text-center space-y-6 animate-fade-up">
                  <div className="text-white/75 animate-pulse">
                    <ArmoniaLogoMark className="w-12 h-12" />
                  </div>
                  <p className="text-2xl font-extralight text-white/90 max-w-xs leading-relaxed">
                    {isTranscribingAudio
                      ? liveTranscript.trim() || 'Transcribing audio...'
                      : resolvingUtterance}
                  </p>
                  <button
                    type="button"
                    onClick={closeLiveChatOverlay}
                    className="px-4 py-2 text-xs font-light tracking-widest uppercase text-white/40 hover:text-white/80 transition"
                  >
                    Cancel
                  </button>
                </div>
              ) : !showOnScreenKeyboard ? (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={handleTapTranscriptToEdit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleTapTranscriptToEdit();
                    }
                  }}
                  aria-label="Live transcription. Tap to edit with keyboard."
                  className="cursor-text py-6 outline-none transition"
                >
                  <p className="text-2xl sm:text-3xl font-extralight leading-relaxed text-white/95 min-h-[88px]">
                    {liveTranscript ||
                      textDraft ||
                      (isUsingRecorderFallback
                        ? 'Speak now, then tap Done below...'
                        : isCapturingCommand
                          ? 'Listening — speak naturally...'
                          : 'Tap Listen below to speak, or tap here to type...')}
                  </p>

                  {pauseCountdownKey > 0 && (liveTranscript || textDraft) && (
                    <div className="mt-4 h-[1.5px] w-full bg-white/10 overflow-hidden">
                      <div
                        key={pauseCountdownKey}
                        className="h-full w-full bg-sky-200/75 animate-armonia-pause"
                      />
                    </div>
                  )}

                  <p className="mt-3.5 text-xs font-light text-white/38">
                    {liveTranscript || textDraft
                      ? `Tap text to edit · pauses ${pauseSecondsLabel}s to run`
                      : 'Tap anywhere here to type'}
                  </p>
                </div>
              ) : (
                <div className="space-y-6 animate-fade-up">
                  <div className="relative flex items-center gap-3">
                    <input
                      ref={inputRef}
                      type="text"
                      value={textDraft}
                      onChange={(e) => setTextDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void executePrompt(textDraft);
                      }}
                      placeholder="Type intent..."
                      autoFocus
                      className="w-full py-2 bg-transparent border-0 ring-0 outline-none focus:outline-none focus:ring-0 caret-white text-2xl sm:text-3xl font-extralight text-white placeholder:text-white/22"
                    />
                    <button
                      type="button"
                      onClick={() => void executePrompt(textDraft)}
                      disabled={!textDraft.trim()}
                      aria-label="Send intent"
                      className="shrink-0 p-2 text-white hover:text-sky-200 disabled:text-white/20 flex items-center justify-center transition active:scale-95"
                    >
                      <ArrowUp className="w-5 h-5 stroke-[1.75]" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    {[
                      'Split a $148.60 dinner with 15% tip 4 ways',
                      'Show my workspace agenda',
                      'What gate is my flight?',
                      'Start visual co-pilot',
                      'Run a background research daemon on solid-state batteries in 2027',
                      'Show kernel telemetry',
                    ].map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => {
                          setTextDraft(suggestion);
                          void executePrompt(suggestion);
                        }}
                        className="text-xs font-light text-white/38 hover:text-white/85 transition text-left"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Section: Boundaryless On-Screen Keyboard OR Quiet Monochromatic Navigation */}
            {!isProcessing &&
              !isTranscribingAudio &&
              (showOnScreenKeyboard ? (
                <div className="space-y-1.5 pt-2 select-none animate-fade-up">
                  {showNumbersRow && (
                    <div className="flex justify-center gap-0.5 pb-0.5">
                      {KEYBOARD_NUMBERS.map((numChar) => (
                        <button
                          key={numChar}
                          type="button"
                          onClick={() => {
                            setTextDraft((prev) => prev + numChar);
                            inputRef.current?.focus();
                          }}
                          className="h-10 flex-1 max-w-[36px] text-sm font-light text-white/75 hover:text-white active:scale-90 transition"
                        >
                          {numChar}
                        </button>
                      ))}
                    </div>
                  )}
                  {KEYBOARD_ROWS.map((row, idx) => (
                    <div key={idx} className="flex justify-center gap-0.5">
                      {row.map((keyChar) => (
                        <button
                          key={keyChar}
                          type="button"
                          onClick={() => {
                            setTextDraft((prev) => prev + keyChar);
                            inputRef.current?.focus();
                          }}
                          className="h-10 flex-1 max-w-[36px] text-base font-light text-white/82 hover:text-white active:scale-90 transition"
                        >
                          {keyChar}
                        </button>
                      ))}
                    </div>
                  ))}
                  <div className="flex justify-center items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowNumbersRow((s) => !s)}
                      className={`h-10 px-3 text-xs font-light tracking-wider transition ${
                        showNumbersRow ? 'text-white' : 'text-white/45 hover:text-white/85'
                      }`}
                    >
                      123
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTextDraft((prev) => prev + ' ');
                        inputRef.current?.focus();
                      }}
                      className="h-10 flex-1 text-xs font-light tracking-widest uppercase text-white/40 hover:text-white/80 transition"
                    >
                      space
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTextDraft((prev) => prev.slice(0, -1));
                        inputRef.current?.focus();
                      }}
                      className="h-10 px-3 text-white/55 hover:text-white flex items-center transition"
                      aria-label="Backspace"
                    >
                      <Delete className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void executePrompt(textDraft)}
                      disabled={!textDraft.trim()}
                      aria-label="Send intent"
                      className="h-10 px-3 text-white hover:text-sky-200 disabled:text-white/20 flex items-center justify-center transition active:scale-95"
                    >
                      <ArrowUp className="w-4 h-4 stroke-[2]" />
                    </button>
                  </div>
                  <div className="pt-2 flex items-center justify-between px-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowOnScreenKeyboard(false);
                        startManualCapture();
                      }}
                      className="py-1.5 text-xs font-light tracking-widest uppercase text-white/35 hover:text-white/75 transition"
                    >
                      Listen
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        cancelCapture();
                        setShowOnScreenKeyboard(false);
                        setOverlay('categories');
                      }}
                      className="py-1.5 text-xs font-light tracking-widest uppercase text-white/35 hover:text-white/75 transition"
                    >
                      Categories
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      cancelCapture();
                      setOverlay('categories');
                    }}
                    className="py-2 text-xs font-light tracking-widest uppercase text-white/40 hover:text-white/85 transition"
                  >
                    Categories
                  </button>

                  {isUsingRecorderFallback ? (
                    <button
                      type="button"
                      onClick={finishRecorderCaptureNow}
                      className="py-2 text-xs font-light tracking-widest uppercase text-white/85 hover:text-white transition"
                    >
                      Done speaking
                    </button>
                  ) : liveTranscript || textDraft ? (
                    <button
                      type="button"
                      onClick={() => void executePrompt(liveTranscript || textDraft)}
                      aria-label="Send intent"
                      className="p-2 text-white hover:text-sky-200 flex items-center justify-center transition active:scale-95"
                    >
                      <ArrowUp className="w-5 h-5 stroke-[1.75]" />
                    </button>
                  ) : !isCapturingCommand ? (
                    <button
                      type="button"
                      onClick={() => startManualCapture()}
                      className="py-2 text-xs font-light tracking-widest uppercase text-white/75 hover:text-white transition"
                    >
                      Listen
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleTapTranscriptToEdit}
                      className="py-2 text-xs font-light tracking-widest uppercase text-white/40 hover:text-white/85 transition"
                    >
                      Keyboard
                    </button>
                  )}
                </div>
              ))}
          </div>
        )}

        {/* OVERLAY 2: CATEGORIES — Pure monochromatic titles + dimmed possible actions, zero borders, zero colors */}
        {overlay === 'categories' && (
          <div
            style={{ backgroundColor }}
            className="absolute inset-0 z-30 flex flex-col justify-between min-h-0 px-5 sm:px-7 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-hidden animate-fade-up"
          >
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setShowOnScreenKeyboard(false);
                  setOverlay('live_chat');
                  startManualCapture();
                }}
                className="text-xs font-light tracking-widest uppercase text-white/40 hover:text-white/85 transition"
              >
                Listen
              </button>
              <button
                type="button"
                onClick={() => setOverlay('none')}
                className="p-2 text-white/45 hover:text-white/90 transition"
                aria-label="Close categories"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="my-auto py-6 space-y-7 overflow-y-auto no-scrollbar">
              {categories.map((cat) => (
                <div key={cat.id} className="space-y-1.5">
                  <div className="text-xl font-light tracking-wide text-white/90">{cat.verb}</div>
                  <div className="flex flex-col items-start space-y-1">
                    {cat.samplePrompts.map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => void executePrompt(sample)}
                        className="text-sm font-light text-white/38 hover:text-white/85 text-left transition"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setOverlay('live_chat');
                  pauseForManualEdit();
                  setShowOnScreenKeyboard(true);
                }}
                className="py-2 text-xs font-light tracking-widest uppercase text-white/40 hover:text-white/85 transition"
              >
                Type
              </button>
              <button
                type="button"
                onClick={() => setOverlay('running_actions')}
                className="py-2 text-xs font-light tracking-widest uppercase text-white/40 hover:text-white/85 transition"
              >
                Running{backgroundTasks.length > 0 ? ` (${backgroundTasks.length})` : ''}
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  setCameraDirective({
                    mode: 'photo',
                    facingMode: 'environment',
                    autoCapture: false,
                  });
                  setOverlay('camera');
                }}
                className="py-2 text-xs font-light tracking-widest uppercase text-white/40 hover:text-white/85 transition"
              >
                Camera
              </button>
              <button
                type="button"
                onClick={() => {
                  setMemoryInitialQuery('');
                  setMemoryInitialResult(null);
                  setOverlay('memory_vault');
                }}
                className="py-2 text-xs font-light tracking-widest uppercase text-white/40 hover:text-white/85 transition"
              >
                Memory
              </button>
              <button
                type="button"
                onClick={() => setOverlay('settings_catalog')}
                className="py-2 text-xs font-light tracking-widest uppercase text-white/40 hover:text-white/85 transition"
              >
                Settings
              </button>
              {!isPWAInstalled && (isPWAInstallable || isIOSDevice) && (
                <button
                  type="button"
                  onClick={() => {
                    if (isPWAInstallable) {
                      void installPWA();
                    } else {
                      setShowIOSInstallHint((prev) => !prev);
                    }
                  }}
                  className="py-2 text-xs font-light tracking-widest uppercase text-white/40 hover:text-white/85 transition"
                >
                  Install
                </button>
              )}
            </div>
            {showIOSInstallHint && isIOSDevice && !isPWAInstalled && (
              <div className="pt-2 text-center text-[11px] font-light text-white/45">
                Tap Safari Share · Add to Home Screen
              </div>
            )}
          </div>
        )}

        {/* OVERLAY 2A-BIS: RUNNING ACTIONS / OS TASK SWITCHER */}
        {overlay === 'running_actions' && (
          <div
            style={{ background: backgroundColor }}
            className="absolute inset-0 z-30 flex flex-col justify-between min-h-0 px-5 sm:px-7 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-hidden animate-fade-up"
          >
            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-baseline gap-2.5">
                <span className="text-xs font-light tracking-widest uppercase text-white/55">
                  Running Actions
                </span>
                <span className="text-xs font-light text-white/30">
                  {backgroundTasks.length === 0
                    ? 'None active'
                    : `${backgroundTasks.length} active`}
                </span>
              </div>
              <div className="flex items-center gap-3">
                {backgroundTasks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(12);
                      setBackgroundTasks([]);
                      setForegroundTaskId(null);
                      setOverlay('none');
                    }}
                    className="text-xs font-light tracking-widest uppercase text-white/40 hover:text-white/85 transition"
                  >
                    End all
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOverlay('none')}
                  className="p-2 text-white/45 hover:text-white/90 transition"
                  aria-label="Close running actions"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar py-6">
              {backgroundTasks.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-5 px-4">
                  <div className="space-y-1.5">
                    <p className="text-lg font-light text-white/75">No running actions</p>
                    <p className="text-xs font-light text-white/38 max-w-xs leading-relaxed">
                      Active routes, rides, media streams, and messages appear here so you can switch or exit anytime.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
                    <button
                      type="button"
                      onClick={() => void executePrompt('Drive home')}
                      className="text-xs font-light tracking-wide text-white/50 hover:text-white/90 transition"
                    >
                      Drive home
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCameraDirective({
                          mode: 'photo',
                          facingMode: 'environment',
                          autoCapture: false,
                        });
                        setOverlay('camera');
                      }}
                      className="text-xs font-light tracking-wide text-white/50 hover:text-white/90 transition"
                    >
                      Open camera
                    </button>
                    <button
                      type="button"
                      onClick={() => setOverlay('categories')}
                      className="text-xs font-light tracking-wide text-white/50 hover:text-white/90 transition"
                    >
                      Categories
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  {backgroundTasks.map((task) => {
                    const isLastForeground = task.id === foregroundTaskId;
                    const isDaemon = task.connectorId === 'cloud-daemon';
                    const isDaemonReady = isDaemon && task.daemonStatus === 'completed';
                    return (
                      <div
                        key={task.id}
                        className="flex items-center justify-between gap-3 py-1 transition"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(8);
                            if (isDaemon) {
                              if (isDaemonReady && task.daemonResultSummary) {
                                setGroundedResult({
                                  kind: 'search',
                                  title: task.title,
                                  summary: task.daemonResultSummary,
                                  sources: task.daemonSources,
                                });
                                setOverlay('grounded_result');
                              } else {
                                setOverlay('none');
                              }
                              return;
                            }
                            setForegroundTaskId(task.id);
                            if (task.surfaceType === 'map') {
                              const savedMode = String(task.payload.mapMode || 'place');
                              setMapEmbedMode(
                                savedMode === 'directions' || savedMode === 'search'
                                  ? savedMode
                                  : 'place'
                              );
                            }
                            setOverlay('foreground_task');
                          }}
                          className="flex items-center gap-3.5 min-w-0 flex-1 text-left group"
                        >
                          <span className="shrink-0 text-white/55 group-hover:text-white transition">
                            {isDaemon && (
                              <Sparkles
                                className={`w-4 h-4 ${
                                  isDaemonReady ? 'text-emerald-200/90' : 'text-sky-200/85 animate-pulse'
                                }`}
                              />
                            )}
                            {!isDaemon && task.surfaceType === 'map' && <Navigation className="w-4 h-4" />}
                            {!isDaemon && task.surfaceType === 'ride' && <Car className="w-4 h-4" />}
                            {!isDaemon && task.surfaceType === 'message' && (
                              <MessageSquare className="w-4 h-4" />
                            )}
                            {!isDaemon && task.surfaceType === 'video' && <Play className="w-4 h-4" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] uppercase tracking-widest text-white/38 truncate">
                                {task.serviceName}
                              </span>
                              {isLastForeground && (
                                <span className="text-[10px] tracking-wide text-white/45">
                                  · Recent
                                </span>
                              )}
                            </div>
                            <div className="text-base font-light text-white/90 group-hover:text-white truncate mt-0.5 transition">
                              {task.title}
                            </div>
                            <div className="text-xs font-light text-white/40 truncate mt-0.5">
                              {task.statusText}
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(10);
                            if (isDaemon) {
                              void cancelCloudDaemonTask(task.id);
                            } else {
                              setBackgroundTasks((prev) => prev.filter((t) => t.id !== task.id));
                            }
                            if (foregroundTaskId === task.id) {
                              setForegroundTaskId(null);
                            }
                          }}
                          className="shrink-0 py-1.5 px-2 text-xs font-light tracking-wider uppercase text-white/38 hover:text-white transition"
                          aria-label={isDaemon ? `Cancel ${task.title}` : `Exit ${task.title}`}
                        >
                          {isDaemon ? 'Cancel' : 'Exit'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-2 shrink-0 flex items-center justify-between gap-3">
              <span className="text-[11px] font-light text-white/32 truncate">
                Say: “Exit” · “Background” · “Switch to map” · “Close all”
              </span>
              <button
                type="button"
                onClick={() => setOverlay('none')}
                className="shrink-0 py-1.5 text-xs font-light tracking-widest uppercase text-white/45 hover:text-white/85 transition"
              >
                Home
              </button>
            </div>
          </div>
        )}

        {/* OVERLAY 2B: COMPREHENSIVE VOICE & TEXT SETTINGS CATALOG */}
        {overlay === 'settings_catalog' && (
          <SettingsCatalogOverlay
            settings={settings}
            battery={battery}
            onApplyMutation={handleDirectSettingChange}
            onRunVoiceCommand={(cmd) => void executePrompt(cmd)}
            onClose={() => setOverlay('none')}
          />
        )}

        {/* OVERLAY 2C: GROUNDED GOOGLE SEARCH, MAPS DISCOVERY, URL CONTEXT & YOUTUBE */}
        {overlay === 'grounded_result' && groundedResult && (
          <GroundedResultOverlay
            backgroundColor={backgroundColor}
            payload={groundedResult}
            onOpenPlaceOnMap={(placeName, mode = 'place') =>
              spawnOrUpdateTask({
                connectorId: 'google-maps',
                categoryVerb: 'Move',
                surfaceType: 'map',
                openInForeground: true,
                title: mode === 'directions' ? `Directions to ${placeName}` : placeName,
                notificationText: `${placeName} • Active on Google Maps`,
                destination: placeName,
                mapMode: mode,
              })
            }
            onClose={() => setOverlay('none')}
          />
        )}

        {/* OVERLAY 2D: CAMERA, VIDEO CAPTURE, SCENE Q&A & LIVE IMAGE TRANSLATION */}
        {overlay === 'camera' && cameraDirective && (
          <CameraOverlay
            launchDirective={cameraDirective}
            speechLanguage={settings.speechLanguage}
            eyesFreeMode={settings.eyesFreeMode}
            contacts={DEFAULT_CONTACTS}
            onTriggerHaptic={triggerHaptic}
            onSpeakText={(text) => speakBrief(text, { force: true })}
            onSaveToMemory={(title, content) => addMemoryItem(title, content, 'camera')}
            onOpenComputeResult={(result, prompt, latencyMs, privacyMaskedCount) => {
              recordTelemetry({
                utterance: prompt,
                endpoint: '/api/os/compute',
                decisionRoute: result.model,
                latencyMs,
                zeroOutputTokenSaved: false,
                offlineHandled: false,
                privacyMaskedCount,
              });
              setComputeResult(result);
              setCameraDirective(null);
              setOverlay('compute_result');
            }}
            onLaunchLiveCoPilot={(src) => {
              setCameraDirective(null);
              setLiveCoPilotSource(src || 'camera');
              setOverlay('live_copilot');
            }}
            onClose={() => {
              setCameraDirective(null);
              setOverlay('none');
            }}
          />
        )}

        {/* OVERLAY 2H: INVISIBLE OS QUANTITATIVE UTILITY (PYTHON CODE_EXECUTION) */}
        {overlay === 'compute_result' && computeResult && (
          <ComputeResultOverlay
            backgroundColor={backgroundColor}
            result={computeResult}
            onSaveToMemory={(title, content) => addMemoryItem(title, content, 'voice')}
            onSpeakResult={(text) => speakBrief(text, { force: true })}
            onExecuteServiceAction={(action) => spawnOrUpdateTask(action, connectors)}
            onClose={() => setOverlay('none')}
          />
        )}

        {/* OVERLAY 2I: DUAL-MODE GOOGLE WORKSPACE FABRIC (DIGITAL TWIN + OPT-IN OAUTH) */}
        {overlay === 'workspace' && (
          <WorkspaceOverlay
            backgroundColor={backgroundColor}
            snapshot={workspaceSnapshot}
            isSyncing={isWorkspaceSyncing}
            lastSummary={workspaceLastSummary}
            lastMutations={workspaceLastMutations}
            onRunCommand={(cmd) => runWorkspaceCommand(cmd)}
            onToggleTask={(taskId) => {
              setWorkspaceSnapshot((prev) => ({
                ...prev,
                tasks: prev.tasks.map((t) =>
                  t.id === taskId
                    ? {
                        ...t,
                        completed: !t.completed,
                        dueLabel: !t.completed ? 'Completed' : 'Today',
                      }
                    : t
                ),
              }));
            }}
            onGoogleTokenAcquired={async (accessToken) => {
              setGoogleAccessToken(accessToken);
              await runWorkspaceCommand('__sync_workspace__', { tokenOverride: accessToken });
            }}
            onDisconnectGoogle={() => {
              setGoogleAccessToken(null);
              setWorkspaceLastSummary('');
              setWorkspaceLastMutations([]);
              setWorkspaceSnapshot(createDefaultWorkspaceSnapshot());
            }}
            onResetTwin={() => {
              setWorkspaceLastSummary('');
              setWorkspaceLastMutations([]);
              setWorkspaceSnapshot(createDefaultWorkspaceSnapshot());
            }}
            onClose={() => setOverlay('none')}
          />
        )}

        {/* OVERLAY 2E: PERSONAL MEMORY VAULT (GEMINI EMBEDDING 2 SEMANTIC RECALL) */}
        {overlay === 'memory_vault' && (
          <MemoryVaultOverlay
            items={memoryVault}
            contacts={DEFAULT_CONTACTS}
            backgroundColor={backgroundColor}
            initialQuery={memoryInitialQuery}
            initialResult={memoryInitialResult}
            onAddItem={addMemoryItem}
            onDeleteItem={deleteMemoryItem}
            onQueryLogged={(q, res, latencyMs, privacyMaskedCount) =>
              recordTelemetry({
                utterance: q,
                endpoint: '/api/os/memory/query',
                decisionRoute: res.model,
                latencyMs,
                zeroOutputTokenSaved: false,
                offlineHandled: false,
                privacyMaskedCount,
              })
            }
            onExecuteServiceAction={(action) => spawnOrUpdateTask(action, connectors)}
            onClose={() => {
              setMemoryInitialQuery('');
              setMemoryInitialResult(null);
              setOverlay('none');
            }}
          />
        )}

        {/* OVERLAY 2F: GEMINI LIVE VOICE & BILINGUAL INTERPRETER */}
        {overlay === 'live_interpreter' && (
          <LiveInterpreterOverlay
            backgroundColor={backgroundColor}
            initialSourceLang={liveDirective?.sourceLanguage || 'English'}
            initialTargetLang={liveDirective?.targetLanguage || 'Spanish'}
            onRecordTelemetry={recordTelemetry}
            onClose={() => {
              setLiveDirective(null);
              setOverlay('none');
            }}
          />
        )}

        {/* OVERLAY 2J: SEE-AND-SPEAK LIVE VISUAL CO-PILOT (CAMERA LENS & SCREEN CO-WORKER) */}
        {overlay === 'live_copilot' && (
          <LiveCoPilotOverlay
            backgroundColor={backgroundColor}
            initialSource={liveCoPilotSource}
            eyesFreeMode={settings.eyesFreeMode}
            onSaveToMemory={(title, content) => addMemoryItem(title, content, 'camera')}
            onSpeakText={(text) => speakBrief(text, { force: true })}
            onRecordTelemetry={recordTelemetry}
            onTriggerHaptic={triggerHaptic}
            onClose={() => setOverlay('none')}
          />
        )}

        {/* OVERLAY 2G: VOICE-SUMMONED KERNEL TELEMETRY OVERLAY */}
        {overlay === 'telemetry' && (
          <KernelTelemetryOverlay
            backgroundColor={backgroundColor}
            entries={telemetryLog}
            activeInteractionId={previousInteractionId}
            onClose={() => setOverlay('none')}
          />
        )}

        {/* OVERLAY 3: DISAMBIGUATION SHEET (Borderless monochromatic choices) */}
        {overlay === 'ambiguity' && (
          <div
            style={{ backgroundColor }}
            className="absolute inset-0 z-30 flex flex-col justify-between min-h-0 px-5 sm:px-7 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-hidden animate-fade-up"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-light tracking-wider text-white/45">
                Clarification
              </span>
              <button
                type="button"
                onClick={() => setOverlay('none')}
                className="p-2 text-white/45 hover:text-white/90 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="my-auto space-y-6">
              {ambiguityPrompt && (
                <p className="text-xl font-extralight text-white/95 leading-snug">
                  {ambiguityPrompt}
                </p>
              )}
              <div className="space-y-5">
                {ambiguityOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    spawnOrUpdateTask({
                      connectorId: opt.connectorId,
                      categoryVerb: opt.categoryVerb,
                      surfaceType: opt.surfaceType,
                      openInForeground: opt.openInForeground,
                      title: opt.label,
                      notificationText: `${opt.label} • Active`,
                      destination: opt.destination || DEFAULT_HOME_ADDRESS,
                      mapMode: opt.mapMode || (opt.surfaceType === 'map' ? 'directions' : undefined),
                      mediaTitle: opt.mediaTitle,
                      mediaStreamUrl: opt.mediaStreamUrl,
                    })
                  }
                  className="w-full py-1 text-left transition block group"
                >
                  <div className="text-lg font-light text-white/88 group-hover:text-white transition">{opt.label}</div>
                  <div className="text-xs font-light text-white/40 mt-0.5">{opt.description}</div>
                </button>
              ))}
              </div>
            </div>

            <p className="text-xs font-light text-center text-white/32">
              Runs silently in background once chosen
            </p>
          </div>
        )}

        {/* OVERLAY 4: FOREGROUND SERVICE VIEW (Full-Screen Cinema OR Summoned Ride / Map) */}
        {overlay === 'foreground_task' && activeForegroundTask && (
          <div
            data-force-dark="true"
            className="fixed inset-0 h-[100dvh] z-50 bg-[#0b0e18] text-white flex flex-col justify-between overflow-hidden animate-fade-up"
          >
            {activeForegroundTask.surfaceType === 'video' ? (
              <div
                onClick={() => setShowVideoControls((s) => !s)}
                className="relative w-full h-full min-h-0 flex items-center justify-center bg-black cursor-pointer"
              >
                <video
                  ref={videoRef}
                  src={sanitizeMediaStreamUrl(String(activeForegroundTask.payload.mediaStreamUrl || ''))}
                  playsInline
                  preload="auto"
                  onLoadedMetadata={(e) => {
                    if (e.currentTarget.currentTime < 1.8) {
                      e.currentTarget.currentTime = 2.0;
                    }
                  }}
                  onPlay={() => setIsVideoPlaying(true)}
                  onPause={() => setIsVideoPlaying(false)}
                  className="w-full h-full object-contain"
                />

                {isVideoMutedFallback && !showVideoControls && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (videoRef.current) {
                        videoRef.current.muted = false;
                        videoRef.current.volume = Math.min(1, Math.max(0, volume / 100));
                        void videoRef.current.play();
                      }
                      setIsVideoMutedFallback(false);
                    }}
                    className="absolute bottom-[max(1.5rem,env(safe-area-inset-bottom))] px-4 py-2 rounded-full bg-black/65 backdrop-blur-md text-xs font-light text-white/90 flex items-center gap-2"
                  >
                    <VolumeX className="w-3.5 h-3.5" />
                    <span>Tap to unmute</span>
                  </button>
                )}

                {showVideoControls && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/75 flex flex-col justify-between px-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] animate-fade-up"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] uppercase tracking-widest text-white/45">
                          {activeForegroundTask.serviceName}
                        </div>
                        <div className="text-base font-light text-white/95 truncate">
                          {String(activeForegroundTask.payload.mediaTitle)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setOverlay('none')}
                        className="py-2 text-xs font-light tracking-widest uppercase text-white/75 hover:text-white shrink-0 transition"
                      >
                        Background
                      </button>
                    </div>

                    <div className="flex items-center justify-center">
                      <button
                        type="button"
                        onClick={() => {
                          if (!videoRef.current) return;
                          if (videoRef.current.paused) {
                            videoRef.current.muted = false;
                            setIsVideoMutedFallback(false);
                            void videoRef.current.play();
                          } else {
                            videoRef.current.pause();
                          }
                        }}
                        className="p-4 text-white/90 hover:text-white transition active:scale-95"
                      >
                        {isVideoPlaying ? <Pause className="w-8 h-8" /> : <Play className="w-8 h-8" />}
                      </button>
                    </div>

                    <div className="flex items-center gap-4 max-w-md mx-auto w-full">
                      <Volume2 className="w-4 h-4 text-white/65" />
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={volume}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          applySettingMutation({ setting: 'volume', numericValue: v });
                          if (videoRef.current) {
                            videoRef.current.muted = false;
                            setIsVideoMutedFallback(false);
                            videoRef.current.volume = v / 100;
                          }
                        }}
                        className="flex-1"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setBackgroundTasks((prev) => prev.filter((t) => t.id !== activeForegroundTask.id));
                          setOverlay('none');
                        }}
                        className="text-xs font-light tracking-widest uppercase text-white/60 hover:text-white px-2 py-1.5"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 min-h-0 h-full max-w-[520px] w-full mx-auto px-5 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col justify-between overflow-hidden">
                <div className="flex items-center justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <div className="text-[11px] uppercase tracking-widest text-white/40">
                      {activeForegroundTask.serviceName}
                    </div>
                    <h3 className="text-base sm:text-lg font-light text-white/95 truncate">
                      {activeForegroundTask.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOverlay('none')}
                    className="py-1.5 text-xs font-light tracking-widest uppercase text-white/55 hover:text-white transition shrink-0"
                  >
                    Background
                  </button>
                </div>

                {activeForegroundTask.surfaceType === 'map' ? (
                  mapsApiKey ? (
                    <GoogleMapsView
                      apiKey={mapsApiKey}
                      destination={String(activeForegroundTask.payload.destination || DEFAULT_HOME_ADDRESS)}
                      defaultHomeAddress={DEFAULT_HOME_ADDRESS}
                      mode={mapEmbedMode}
                      userLocation={userLocation}
                      onModeChange={setMapEmbedMode}
                    />
                  ) : (
                    <div className="my-3 flex-1 min-h-0 flex flex-col overflow-hidden">
                      <iframe
                        title="Google Maps Route Preview"
                        className="w-full flex-1 border-0"
                        loading="lazy"
                        src={`https://maps.google.com/maps?q=${encodeURIComponent(
                          String(activeForegroundTask.payload.destination)
                        )}&t=&z=14&ie=UTF8&iwloc=&output=embed`}
                      />
                      <div className="pt-3 text-xs font-light text-white/75 flex items-center justify-between gap-3">
                        <span className="truncate">{String(activeForegroundTask.payload.destination)}</span>
                        <span className="text-white/95 shrink-0">Google Maps</span>
                      </div>
                    </div>
                  )
                ) : activeForegroundTask.surfaceType === 'ride' ? (
                  <div className="my-auto py-6 space-y-5">
                    <div className="flex items-center justify-between text-xs font-light text-white/55">
                      <span>Driver Mateo · Electric Sedan</span>
                      <span className="text-white/90">4 min away</span>
                    </div>
                    <div className="text-2xl sm:text-3xl font-extralight text-white/95 leading-snug">
                      Heading to {String(activeForegroundTask.payload.destination)}
                    </div>
                    <div className="w-full bg-white/10 h-[1.5px] overflow-hidden">
                      <div className="bg-white/80 h-full w-2/3 animate-pulse" />
                    </div>
                  </div>
                ) : activeForegroundTask.surfaceType === 'message' ? (
                  <div className="my-auto py-6 space-y-4">
                    <div className="flex items-center justify-between text-xs font-light text-white/50">
                      <span>To {String(activeForegroundTask.payload.recipientName || 'Contact')}</span>
                      <span className="text-emerald-200/80">Delivered</span>
                    </div>
                    <div className="text-2xl font-extralight text-white/95 leading-relaxed">
                      &ldquo;{String(activeForegroundTask.payload.messageBody || activeForegroundTask.statusText)}&rdquo;
                    </div>
                    <div className="text-[11px] font-light text-white/38">
                      Sent silently via {activeForegroundTask.serviceName}
                    </div>
                  </div>
                ) : (
                  <div className="my-auto py-6">
                    <div className="text-base font-light text-white/80">{activeForegroundTask.statusText}</div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setBackgroundTasks((prev) => prev.filter((t) => t.id !== activeForegroundTask.id));
                    setOverlay('none');
                  }}
                  className="shrink-0 w-full py-2.5 text-xs font-light uppercase tracking-widest text-white/45 hover:text-white transition"
                >
                  End Service
                </button>
              </div>
            )}
          </div>
        )}

        {/* OVERLAY 5: BORDERLESS ONE-TIME CONNECTOR AUTHORIZATION */}
        {overlay === 'auth_modal' && pendingAuthConnector && (
          <div
            style={{ backgroundColor }}
            className="absolute inset-0 z-40 flex flex-col justify-between min-h-0 px-5 sm:px-7 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-hidden animate-fade-up"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-light tracking-widest uppercase text-white/40">
                One-time authorization
              </span>
              <button
                type="button"
                onClick={() => {
                  setPendingAuthConnector(null);
                  setPendingUtteranceAfterAuth('');
                  setOverlay('none');
                }}
                className="p-2 text-white/45 hover:text-white/90"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="my-auto space-y-6 text-center px-2">
              <h3 className="text-2xl font-extralight text-white/95">
                Connect {pendingAuthConnector.name}
              </h3>
              <p className="text-sm font-light text-white/50 leading-relaxed">
                Armonía links each service once and executes future requests silently in the background.
              </p>
              <button
                type="button"
                onClick={() => {
                  const nextAction = pendingUtteranceAfterAuth;
                  const updatedConnectors = connectors.map((c) =>
                    c.id === pendingAuthConnector.id ? { ...c, connected: true } : c
                  );
                  setConnectors(updatedConnectors);
                  setPreviousInteractionId(undefined);
                  setBriefStatusReply('');
                  setPendingAuthConnector(null);
                  setPendingUtteranceAfterAuth('');
                  if (nextAction) {
                    void executePrompt(nextAction, {
                      connectorsOverride: updatedConnectors,
                      resetInteractionChain: true,
                    });
                  } else {
                    setOverlay('none');
                  }
                }}
                className="py-3 text-sm font-light tracking-widest uppercase text-white hover:text-sky-200 underline underline-offset-8 decoration-white/30 transition"
              >
                Authorize Once
              </button>
            </div>

            <div className="h-4" />
          </div>
        )}
      </div>
    </div>
    </>
  );
}