import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_OS_SETTINGS } from '../../shared/settingsCatalog';
import type {
  BatteryTelemetry,
  ClockFormatMode,
  EphemeralSettingMutation,
  OSSettingKey,
  OSSettingsState,
  SpeechLanguageCode,
  TextScaleMode,
} from '../../shared/types';

const STORAGE_KEY = 'armonia_os_settings_v1';
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SAFE_GRADIENT_RE = /^(radial|linear)-gradient\([0-9a-zA-Z#%,.\s-]+\)$/;

const VALID_TEXT_SCALES = new Set<TextScaleMode>(['compact', 'standard', 'large']);
const VALID_CLOCK_FORMATS = new Set<ClockFormatMode>(['24h', '12h']);
const VALID_SPEECH_LANGUAGES = new Set<SpeechLanguageCode>([
  'en-US',
  'es-ES',
  'fr-FR',
  'de-DE',
  'pt-BR',
  'it-IT',
]);

export function sanitizeHexColor(value?: string, fallback = '#0b0e18'): string {
  return value && HEX_COLOR_RE.test(value.trim()) ? value.trim() : fallback;
}

export function sanitizeAmbientGradient(value?: string | null): string | null {
  return value && SAFE_GRADIENT_RE.test(value.trim()) ? value.trim() : null;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(val)));
}

function loadPersistedSettings(): OSSettingsState {
  if (typeof window === 'undefined') return DEFAULT_OS_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_OS_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<OSSettingsState>;
    const merged: OSSettingsState = {
      ...DEFAULT_OS_SETTINGS,
      volume: typeof parsed.volume === 'number' ? clamp(parsed.volume, 0, 100) : DEFAULT_OS_SETTINGS.volume,
      lastNonZeroVolume:
        typeof parsed.lastNonZeroVolume === 'number'
          ? clamp(parsed.lastNonZeroVolume, 10, 100)
          : DEFAULT_OS_SETTINGS.lastNonZeroVolume,
      brightness:
        typeof parsed.brightness === 'number' ? clamp(parsed.brightness, 20, 100) : DEFAULT_OS_SETTINGS.brightness,
      backgroundColor: sanitizeHexColor(parsed.backgroundColor, DEFAULT_OS_SETTINGS.backgroundColor),
      ambientGradient: sanitizeAmbientGradient(parsed.ambientGradient),
      dnd: typeof parsed.dnd === 'boolean' ? parsed.dnd : DEFAULT_OS_SETTINGS.dnd,
      voiceReplies: typeof parsed.voiceReplies === 'boolean' ? parsed.voiceReplies : DEFAULT_OS_SETTINGS.voiceReplies,
      haptics: typeof parsed.haptics === 'boolean' ? parsed.haptics : DEFAULT_OS_SETTINGS.haptics,
      nightShift: typeof parsed.nightShift === 'boolean' ? parsed.nightShift : DEFAULT_OS_SETTINGS.nightShift,
      textScale:
        parsed.textScale && VALID_TEXT_SCALES.has(parsed.textScale)
          ? parsed.textScale
          : DEFAULT_OS_SETTINGS.textScale,
      highContrast: typeof parsed.highContrast === 'boolean' ? parsed.highContrast : DEFAULT_OS_SETTINGS.highContrast,
      reduceMotion: typeof parsed.reduceMotion === 'boolean' ? parsed.reduceMotion : DEFAULT_OS_SETTINGS.reduceMotion,
      grayscale: typeof parsed.grayscale === 'boolean' ? parsed.grayscale : DEFAULT_OS_SETTINGS.grayscale,
      showBatteryOnHome:
        typeof parsed.showBatteryOnHome === 'boolean'
          ? parsed.showBatteryOnHome
          : DEFAULT_OS_SETTINGS.showBatteryOnHome,
      batterySaver: typeof parsed.batterySaver === 'boolean' ? parsed.batterySaver : DEFAULT_OS_SETTINGS.batterySaver,
      keepScreenAwake:
        typeof parsed.keepScreenAwake === 'boolean' ? parsed.keepScreenAwake : DEFAULT_OS_SETTINGS.keepScreenAwake,
      clockFormat:
        parsed.clockFormat && VALID_CLOCK_FORMATS.has(parsed.clockFormat)
          ? parsed.clockFormat
          : DEFAULT_OS_SETTINGS.clockFormat,
      showSeconds: typeof parsed.showSeconds === 'boolean' ? parsed.showSeconds : DEFAULT_OS_SETTINGS.showSeconds,
      showDate: typeof parsed.showDate === 'boolean' ? parsed.showDate : DEFAULT_OS_SETTINGS.showDate,
      showStatusIndicators:
        typeof parsed.showStatusIndicators === 'boolean'
          ? parsed.showStatusIndicators
          : DEFAULT_OS_SETTINGS.showStatusIndicators,
      wifi: typeof parsed.wifi === 'boolean' ? parsed.wifi : DEFAULT_OS_SETTINGS.wifi,
      bluetooth: typeof parsed.bluetooth === 'boolean' ? parsed.bluetooth : DEFAULT_OS_SETTINGS.bluetooth,
      airplaneMode: typeof parsed.airplaneMode === 'boolean' ? parsed.airplaneMode : DEFAULT_OS_SETTINGS.airplaneMode,
      mobileData: typeof parsed.mobileData === 'boolean' ? parsed.mobileData : DEFAULT_OS_SETTINGS.mobileData,
      locationServices:
        typeof parsed.locationServices === 'boolean' ? parsed.locationServices : DEFAULT_OS_SETTINGS.locationServices,
      speechPauseMs:
        typeof parsed.speechPauseMs === 'number'
          ? clamp(parsed.speechPauseMs, 1500, 4000)
          : DEFAULT_OS_SETTINGS.speechPauseMs,
      speechLanguage:
        parsed.speechLanguage && VALID_SPEECH_LANGUAGES.has(parsed.speechLanguage)
          ? parsed.speechLanguage
          : DEFAULT_OS_SETTINGS.speechLanguage,
      keyboardNumbersRow:
        typeof parsed.keyboardNumbersRow === 'boolean'
          ? parsed.keyboardNumbersRow
          : DEFAULT_OS_SETTINGS.keyboardNumbersRow,
      eyesFreeMode:
        typeof parsed.eyesFreeMode === 'boolean' ? parsed.eyesFreeMode : DEFAULT_OS_SETTINGS.eyesFreeMode,
      // Always start with screen flashlight off so a reload never blinds the user
      flashlight: false,
    };
    return merged;
  } catch {
    return DEFAULT_OS_SETTINGS;
  }
}

interface BatteryManagerLike extends EventTarget {
  level: number;
  charging: boolean;
  chargingTime: number;
  dischargingTime: number;
}

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

export function formatBatteryDuration(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0 || seconds > 60 * 60 * 96) {
    return null;
  }
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

export type ActiveHUDKind = OSSettingKey | null;

export function useOSSettings() {
  const [settings, setSettings] = useState<OSSettingsState>(loadPersistedSettings);
  const [battery, setBattery] = useState<BatteryTelemetry>({
    level: 84,
    charging: false,
    chargingTimeSec: null,
    dischargingTimeSec: 24600, // ~6h 50m fallback estimate when hardware API unavailable
    source: 'simulated',
  });
  const [wakeLockActive, setWakeLockActive] = useState(false);

  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  // Persist user settings cleanly in localStorage
  useEffect(() => {
    try {
      const { flashlight: _ignored, ...persistable } = settings;
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }, [settings]);

  // Live hardware Battery Status API subscription (falls back gracefully when unsupported)
  useEffect(() => {
    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManagerLike> };
    if (typeof nav.getBattery !== 'function') return;

    let active = true;
    let batteryManager: BatteryManagerLike | null = null;

    const syncBattery = () => {
      if (!active || !batteryManager) return;
      const pct = clamp((batteryManager.level || 0) * 100, 0, 100);
      setBattery({
        level: pct,
        charging: Boolean(batteryManager.charging),
        chargingTimeSec: Number.isFinite(batteryManager.chargingTime) ? batteryManager.chargingTime : null,
        dischargingTimeSec: Number.isFinite(batteryManager.dischargingTime) ? batteryManager.dischargingTime : null,
        source: 'hardware',
      });
    };

    nav
      .getBattery()
      .then((bm) => {
        if (!active) return;
        batteryManager = bm;
        syncBattery();
        bm.addEventListener('levelchange', syncBattery);
        bm.addEventListener('chargingchange', syncBattery);
        bm.addEventListener('chargingtimechange', syncBattery);
        bm.addEventListener('dischargingtimechange', syncBattery);
      })
      .catch(() => {
        // Keep graceful simulated fallback
      });

    return () => {
      active = false;
      if (batteryManager) {
        batteryManager.removeEventListener('levelchange', syncBattery);
        batteryManager.removeEventListener('chargingchange', syncBattery);
        batteryManager.removeEventListener('chargingtimechange', syncBattery);
        batteryManager.removeEventListener('dischargingtimechange', syncBattery);
      }
    };
  }, []);

  // Live browser Screen Wake Lock API integration
  useEffect(() => {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };

    const releaseLock = async () => {
      if (wakeLockRef.current && !wakeLockRef.current.released) {
        try {
          await wakeLockRef.current.release();
        } catch {
          // Ignore release error
        }
      }
      wakeLockRef.current = null;
      setWakeLockActive(false);
    };

    const requestLock = async () => {
      if (!settings.keepScreenAwake || !nav.wakeLock) return;
      try {
        wakeLockRef.current = await nav.wakeLock.request('screen');
        setWakeLockActive(true);
      } catch {
        setWakeLockActive(false);
      }
    };

    if (settings.keepScreenAwake) {
      void requestLock();
    } else {
      void releaseLock();
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && settings.keepScreenAwake) {
        void requestLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      void releaseLock();
    };
  }, [settings.keepScreenAwake]);

  const triggerHaptic = useCallback(
    (pattern: number | number[] = 12) => {
      if (!settings.haptics && !settings.eyesFreeMode) return;
      try {
        if (typeof navigator.vibrate === 'function') {
          navigator.vibrate(pattern);
        }
      } catch {
        // Ignore unsupported vibration
      }
    },
    [settings.eyesFreeMode, settings.haptics]
  );

  const updateSettings = useCallback((updater: (prev: OSSettingsState) => OSSettingsState) => {
    setSettings((prev) => updater(prev));
  }, []);

  /**
   * Applies any EphemeralSettingMutation cleanly and returns the HUD kind or special directive.
   */
  const applySettingMutation = useCallback(
    (
      mutation: EphemeralSettingMutation,
      ambientGradient?: string
    ): { hudKind: ActiveHUDKind; openCatalog?: boolean } => {
      const { setting, numericValue, stringValue, booleanValue } = mutation;
      triggerHaptic(14);

      if (setting === 'open_settings_catalog') {
        return { hudKind: null, openCatalog: true };
      }

      if (setting === 'check_battery') {
        return { hudKind: 'check_battery' };
      }

      if (setting === 'reset_settings') {
        setSettings(DEFAULT_OS_SETTINGS);
        return { hudKind: 'reset_settings' };
      }

      setSettings((prev) => {
        switch (setting) {
          case 'volume': {
            const nextVol = typeof numericValue === 'number' ? clamp(numericValue, 0, 100) : prev.volume;
            return {
              ...prev,
              volume: nextVol,
              lastNonZeroVolume: nextVol > 0 ? nextVol : prev.lastNonZeroVolume,
            };
          }
          case 'mute': {
            const shouldMute = typeof booleanValue === 'boolean' ? booleanValue : prev.volume > 0;
            if (shouldMute) {
              return {
                ...prev,
                lastNonZeroVolume: prev.volume > 0 ? prev.volume : prev.lastNonZeroVolume,
                volume: 0,
              };
            }
            return {
              ...prev,
              volume: Math.max(35, prev.lastNonZeroVolume || 70),
            };
          }
          case 'brightness': {
            const nextBright = typeof numericValue === 'number' ? clamp(numericValue, 20, 100) : prev.brightness;
            return { ...prev, brightness: nextBright };
          }
          case 'background_color': {
            return {
              ...prev,
              backgroundColor: sanitizeHexColor(stringValue, prev.backgroundColor),
              ambientGradient: sanitizeAmbientGradient(ambientGradient),
            };
          }
          case 'wallpaper_prompt': {
            return {
              ...prev,
              backgroundColor: sanitizeHexColor(stringValue, '#0d2238'),
              ambientGradient:
                sanitizeAmbientGradient(ambientGradient) ||
                'radial-gradient(circle at 25% 20%, #193b5c 0%, #0d2238 52%, #0b0e18 100%)',
            };
          }
          case 'dnd':
            return { ...prev, dnd: typeof booleanValue === 'boolean' ? booleanValue : !prev.dnd };
          case 'voice_replies':
            return {
              ...prev,
              voiceReplies: typeof booleanValue === 'boolean' ? booleanValue : !prev.voiceReplies,
            };
          case 'haptics':
            return { ...prev, haptics: typeof booleanValue === 'boolean' ? booleanValue : !prev.haptics };
          case 'night_shift':
            return { ...prev, nightShift: typeof booleanValue === 'boolean' ? booleanValue : !prev.nightShift };
          case 'text_scale': {
            const raw = (stringValue || '').toLowerCase() as TextScaleMode;
            const nextScale: TextScaleMode = VALID_TEXT_SCALES.has(raw)
              ? raw
              : prev.textScale === 'compact'
                ? 'standard'
                : prev.textScale === 'standard'
                  ? 'large'
                  : 'compact';
            return { ...prev, textScale: nextScale };
          }
          case 'high_contrast':
            return { ...prev, highContrast: typeof booleanValue === 'boolean' ? booleanValue : !prev.highContrast };
          case 'reduce_motion':
            return { ...prev, reduceMotion: typeof booleanValue === 'boolean' ? booleanValue : !prev.reduceMotion };
          case 'grayscale':
            return { ...prev, grayscale: typeof booleanValue === 'boolean' ? booleanValue : !prev.grayscale };
          case 'show_battery_on_home':
            return {
              ...prev,
              showBatteryOnHome:
                typeof booleanValue === 'boolean' ? booleanValue : !prev.showBatteryOnHome,
            };
          case 'battery_saver': {
            const enable = typeof booleanValue === 'boolean' ? booleanValue : !prev.batterySaver;
            return {
              ...prev,
              batterySaver: enable,
              brightness: enable ? Math.min(prev.brightness, 60) : Math.max(prev.brightness, 90),
              reduceMotion: enable ? true : false,
            };
          }
          case 'keep_screen_awake':
            return {
              ...prev,
              keepScreenAwake: typeof booleanValue === 'boolean' ? booleanValue : !prev.keepScreenAwake,
            };
          case 'clock_format': {
            const raw = (stringValue || '').toLowerCase() as ClockFormatMode;
            const nextFmt: ClockFormatMode = VALID_CLOCK_FORMATS.has(raw)
              ? raw
              : prev.clockFormat === '24h'
                ? '12h'
                : '24h';
            return { ...prev, clockFormat: nextFmt };
          }
          case 'show_seconds':
            return { ...prev, showSeconds: typeof booleanValue === 'boolean' ? booleanValue : !prev.showSeconds };
          case 'show_date':
            return { ...prev, showDate: typeof booleanValue === 'boolean' ? booleanValue : !prev.showDate };
          case 'show_status_indicators':
            return {
              ...prev,
              showStatusIndicators:
                typeof booleanValue === 'boolean' ? booleanValue : !prev.showStatusIndicators,
            };
          case 'wifi': {
            const nextWifi = typeof booleanValue === 'boolean' ? booleanValue : !prev.wifi;
            return { ...prev, wifi: nextWifi, airplaneMode: nextWifi ? false : prev.airplaneMode };
          }
          case 'bluetooth': {
            const nextBt = typeof booleanValue === 'boolean' ? booleanValue : !prev.bluetooth;
            return { ...prev, bluetooth: nextBt };
          }
          case 'airplane_mode': {
            const enable = typeof booleanValue === 'boolean' ? booleanValue : !prev.airplaneMode;
            return {
              ...prev,
              airplaneMode: enable,
              wifi: enable ? false : true,
              bluetooth: enable ? false : prev.bluetooth,
              mobileData: enable ? false : true,
            };
          }
          case 'mobile_data': {
            const nextData = typeof booleanValue === 'boolean' ? booleanValue : !prev.mobileData;
            return { ...prev, mobileData: nextData, airplaneMode: nextData ? false : prev.airplaneMode };
          }
          case 'location_services':
            return {
              ...prev,
              locationServices: typeof booleanValue === 'boolean' ? booleanValue : !prev.locationServices,
            };
          case 'speech_pause_ms': {
            const nextMs =
              typeof numericValue === 'number'
                ? clamp(numericValue < 20 ? numericValue * 1000 : numericValue, 1500, 4000)
                : prev.speechPauseMs;
            return { ...prev, speechPauseMs: nextMs };
          }
          case 'speech_language': {
            const raw = (stringValue || '') as SpeechLanguageCode;
            return {
              ...prev,
              speechLanguage: VALID_SPEECH_LANGUAGES.has(raw) ? raw : prev.speechLanguage,
            };
          }
          case 'keyboard_numbers_row':
            return {
              ...prev,
              keyboardNumbersRow:
                typeof booleanValue === 'boolean' ? booleanValue : !prev.keyboardNumbersRow,
            };
          case 'flashlight':
            return { ...prev, flashlight: typeof booleanValue === 'boolean' ? booleanValue : !prev.flashlight };
          case 'eyes_free_mode': {
            const enable = typeof booleanValue === 'boolean' ? booleanValue : !prev.eyesFreeMode;
            if (enable) {
              return {
                ...prev,
                eyesFreeMode: true,
                textScale: 'large',
                highContrast: true,
                voiceReplies: true,
                haptics: true,
              };
            }
            return {
              ...prev,
              eyesFreeMode: false,
            };
          }
          default:
            return prev;
        }
      });

      const hudKey: ActiveHUDKind =
        setting === 'mute'
          ? 'volume'
          : setting === 'wallpaper_prompt'
            ? 'background_color'
            : setting === 'flashlight'
              ? null
              : setting;

      return { hudKind: hudKey };
    },
    [triggerHaptic]
  );

  return {
    settings,
    battery,
    wakeLockActive,
    updateSettings,
    applySettingMutation,
    triggerHaptic,
  };
}
