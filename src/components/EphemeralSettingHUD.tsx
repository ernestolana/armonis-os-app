import React from 'react';
import {
  Battery,
  BatteryCharging,
  BellOff,
  Bluetooth,
  Clock,
  Contrast,
  Eye,
  Flashlight,
  Globe,
  Hash,
  MapPin,
  Moon,
  Plane,
  RotateCcw,
  Signal,
  Sparkles,
  Sun,
  Timer,
  Type,
  Vibrate,
  Volume2,
  VolumeX,
  Wifi,
  Zap,
} from 'lucide-react';
import type {
  BatteryTelemetry,
  ClockFormatMode,
  EphemeralSettingMutation,
  OSSettingKey,
  OSSettingsState,
  SpeechLanguageCode,
  TextScaleMode,
} from '../../shared/types';
import { formatBatteryDuration } from '../hooks/useOSSettings';
import { isLightColor } from '../utils/themeLuminance';

export const AMBIENT_SWATCHES = ['#0b0e18', '#0d2238', '#0d2621', '#1a142e', '#2e1616', '#f4f3ef'];

const LANGUAGE_LABELS: Record<SpeechLanguageCode, string> = {
  'en-US': 'English',
  'es-ES': 'Español',
  'fr-FR': 'Français',
  'de-DE': 'Deutsch',
  'pt-BR': 'Português',
  'it-IT': 'Italiano',
};

interface EphemeralSettingHUDProps {
  hudKind: OSSettingKey;
  settings: OSSettingsState;
  battery: BatteryTelemetry;
  wakeLockActive: boolean;
  isOverlayOpen?: boolean;
  onRefreshTimer: (kind: OSSettingKey) => void;
  onApplyMutation: (mutation: EphemeralSettingMutation, ambientGradient?: string) => void;
  onOpenCatalog: () => void;
}

export const EphemeralSettingHUD: React.FC<EphemeralSettingHUDProps> = ({
  hudKind,
  settings,
  battery,
  wakeLockActive,
  isOverlayOpen = false,
  onRefreshTimer,
  onApplyMutation,
  onOpenCatalog,
}) => {
  const durationLabel = battery.charging
    ? formatBatteryDuration(battery.chargingTimeSec)
    : formatBatteryDuration(battery.dischargingTimeSec);

  const renderToggleRow = (
    icon: React.ReactNode,
    label: string,
    active: boolean,
    settingKey: OSSettingKey,
    subtitle?: string
  ) => (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <span className="text-white/75 shrink-0">{icon}</span>
        <div className="min-w-0">
          <div className="text-xs font-light text-white/90 truncate">{label}</div>
          {subtitle && <div className="text-[11px] font-light text-white/45 truncate">{subtitle}</div>}
        </div>
      </div>
      <button
        type="button"
        onClick={() => {
          onApplyMutation({ setting: settingKey, booleanValue: !active });
          onRefreshTimer(hudKind);
        }}
        className={`py-1 text-xs font-light tracking-widest uppercase transition shrink-0 ${
          active ? 'text-white' : 'text-white/38 hover:text-white/75'
        }`}
      >
        {active ? 'On' : 'Off'}
      </button>
    </div>
  );

  const isLightCanvas = isLightColor(settings.backgroundColor);

  return (
    <div
      onPointerDown={() => onRefreshTimer(hudKind)}
      className={
        isOverlayOpen
          ? `fixed bottom-0 left-0 right-0 z-50 bg-gradient-to-t ${
              isLightCanvas
                ? 'from-[#f4f3ef]/95 via-[#f4f3ef]/80'
                : 'from-[#0b0e18]/95 via-[#0b0e18]/75'
            } to-transparent backdrop-blur-md pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-6 px-6 animate-fade-up`
          : `fixed top-0 left-0 right-0 z-50 bg-gradient-to-b ${
              isLightCanvas
                ? 'from-[#f4f3ef]/95 via-[#f4f3ef]/75'
                : 'from-[#0b0e18]/92 via-[#0b0e18]/65'
            } to-transparent backdrop-blur-md pt-[max(1rem,env(safe-area-inset-top))] pb-6 px-6 animate-fade-up`
      }
    >
      <div className="max-w-[440px] mx-auto">
      {/* Volume */}
      {(hudKind === 'volume' || hudKind === 'mute') && (
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={() => {
              onApplyMutation({ setting: 'mute', booleanValue: settings.volume > 0 });
              onRefreshTimer('volume');
            }}
            className="text-white/75 hover:text-white transition shrink-0"
            aria-label={settings.volume === 0 ? 'Unmute' : 'Mute'}
          >
            {settings.volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            value={settings.volume}
            onChange={(e) => {
              onApplyMutation({ setting: 'volume', numericValue: Number(e.target.value) });
              onRefreshTimer('volume');
            }}
            className="w-full cursor-pointer"
          />
          <span className="text-xs font-light tabular-nums w-9 text-right text-white/85">{settings.volume}%</span>
        </div>
      )}

      {/* Brightness */}
      {hudKind === 'brightness' && (
        <div className="flex items-center gap-3.5">
          <Sun className="w-4 h-4 text-white/75 shrink-0" />
          <input
            type="range"
            min={20}
            max={100}
            value={settings.brightness}
            onChange={(e) => {
              onApplyMutation({ setting: 'brightness', numericValue: Number(e.target.value) });
              onRefreshTimer('brightness');
            }}
            className="w-full cursor-pointer"
          />
          <span className="text-xs font-light tabular-nums w-9 text-right text-white/85">{settings.brightness}%</span>
        </div>
      )}

      {/* Ambient Canvas / Background */}
      {(hudKind === 'background_color' || hudKind === 'wallpaper_prompt') && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-light text-white/65">Canvas</span>
          <div className="flex items-center gap-3">
            {AMBIENT_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => {
                  onApplyMutation({ setting: 'background_color', stringValue: hex });
                  onRefreshTimer('background_color');
                }}
                style={{ backgroundColor: hex }}
                className={`w-6 h-6 rounded-full transition-transform ${
                  settings.backgroundColor === hex
                    ? isLightCanvas
                      ? 'scale-125 shadow-[0_0_12px_rgba(15,23,42,0.45)]'
                      : 'scale-125 shadow-[0_0_12px_rgba(255,255,255,0.55)]'
                    : isLightCanvas
                      ? 'opacity-85 hover:opacity-100 shadow-[0_1px_4px_rgba(15,23,42,0.22)]'
                      : 'opacity-75 hover:opacity-100'
                }`}
                aria-label={`Select canvas ${hex}`}
              />
            ))}
          </div>
        </div>
      )}

      {/* Battery Telemetry + Home Screen State-of-Charge Control */}
      {(hudKind === 'check_battery' || hudKind === 'show_battery_on_home' || hudKind === 'battery_saver') && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {battery.charging ? (
                <BatteryCharging className="w-4 h-4 text-emerald-300 shrink-0" />
              ) : (
                <Battery
                  className={`w-4 h-4 shrink-0 ${
                    battery.level <= 20 ? 'text-rose-300' : settings.batterySaver ? 'text-amber-300' : 'text-white/80'
                  }`}
                />
              )}
              <div>
                <div className="text-xs font-light text-white/95 tabular-nums">
                  Battery {battery.level}%{' '}
                  <span className="text-white/45">
                    · {battery.charging ? 'Charging' : settings.batterySaver ? 'Battery Saver' : 'On battery'}
                  </span>
                </div>
                {durationLabel && (
                  <div className="text-[11px] font-light text-white/45">
                    {battery.charging ? `${durationLabel} until full` : `~${durationLabel} remaining`}
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onApplyMutation({ setting: 'show_battery_on_home', booleanValue: !settings.showBatteryOnHome });
                onRefreshTimer('show_battery_on_home');
              }}
              className={`py-1 text-[11px] font-light tracking-wide transition shrink-0 ${
                settings.showBatteryOnHome
                  ? 'text-white underline underline-offset-4'
                  : 'text-white/45 hover:text-white/85'
              }`}
            >
              {settings.showBatteryOnHome ? 'Shown on home' : 'Show on home'}
            </button>
          </div>
          <div className="h-[2px] w-full bg-white/10 overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${
                battery.charging
                  ? 'bg-emerald-300/90'
                  : battery.level <= 20
                    ? 'bg-rose-400/90'
                    : settings.batterySaver
                      ? 'bg-amber-300/90'
                      : 'bg-sky-200/85'
              }`}
              style={{ width: `${battery.level}%` }}
            />
          </div>
        </div>
      )}

      {/* Voice Pause Delay */}
      {hudKind === 'speech_pause_ms' && (
        <div className="flex items-center gap-3.5">
          <Timer className="w-4 h-4 text-white/75 shrink-0" />
          <input
            type="range"
            min={1500}
            max={4000}
            step={500}
            value={settings.speechPauseMs}
            onChange={(e) => {
              onApplyMutation({ setting: 'speech_pause_ms', numericValue: Number(e.target.value) });
              onRefreshTimer('speech_pause_ms');
            }}
            className="w-full cursor-pointer"
          />
          <span className="text-xs font-light tabular-nums w-10 text-right text-white/85">
            {(settings.speechPauseMs / 1000).toFixed(1)}s
          </span>
        </div>
      )}

      {/* Text Scale */}
      {hudKind === 'text_scale' && (
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Type className="w-4 h-4 text-white/75" />
            <span className="text-xs font-light text-white/85">Text Size</span>
          </div>
          <div className="flex items-center gap-3.5">
            {(['compact', 'standard', 'large'] as TextScaleMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  onApplyMutation({ setting: 'text_scale', stringValue: mode });
                  onRefreshTimer('text_scale');
                }}
                className={`text-xs font-light capitalize transition ${
                  settings.textScale === mode
                    ? 'text-white underline underline-offset-4'
                    : 'text-white/40 hover:text-white/80'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Clock Format */}
      {hudKind === 'clock_format' && (
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Clock className="w-4 h-4 text-white/75" />
            <span className="text-xs font-light text-white/85">Clock Format</span>
          </div>
          <div className="flex items-center gap-3.5">
            {(['24h', '12h'] as ClockFormatMode[]).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => {
                  onApplyMutation({ setting: 'clock_format', stringValue: fmt });
                  onRefreshTimer('clock_format');
                }}
                className={`text-xs font-light transition ${
                  settings.clockFormat === fmt
                    ? 'text-white underline underline-offset-4'
                    : 'text-white/40 hover:text-white/80'
                }`}
              >
                {fmt}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Speech Language */}
      {hudKind === 'speech_language' && (
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Globe className="w-4 h-4 text-white/75" />
            <span className="text-xs font-light text-white/85">Voice Language</span>
          </div>
          <button
            type="button"
            onClick={onOpenCatalog}
            className="text-xs font-light text-white/85 hover:text-white underline underline-offset-4 transition"
          >
            {LANGUAGE_LABELS[settings.speechLanguage]}
          </button>
        </div>
      )}

      {/* Boolean Settings */}
      {hudKind === 'dnd' &&
        renderToggleRow(
          <BellOff className="w-4 h-4" />,
          'Do Not Disturb',
          settings.dnd,
          'dnd',
          settings.dnd ? 'Notifications hidden' : 'Notifications visible'
        )}
      {hudKind === 'voice_replies' &&
        renderToggleRow(<Volume2 className="w-4 h-4" />, 'Spoken Clarifications', settings.voiceReplies, 'voice_replies')}
      {hudKind === 'haptics' &&
        renderToggleRow(<Vibrate className="w-4 h-4" />, 'Tactile Haptics', settings.haptics, 'haptics')}
      {hudKind === 'eyes_free_mode' &&
        renderToggleRow(
          <Eye className="w-4 h-4" />,
          'Eyes-Free Mode',
          settings.eyesFreeMode,
          'eyes_free_mode',
          settings.eyesFreeMode ? 'Large text, high contrast, voice & haptics active' : 'Standard mode'
        )}
      {hudKind === 'night_shift' &&
        renderToggleRow(
          <Moon className="w-4 h-4" />,
          'Night Shift',
          settings.nightShift,
          'night_shift',
          settings.nightShift ? 'Warm blue-light filter active' : 'Standard color temperature'
        )}
      {hudKind === 'high_contrast' &&
        renderToggleRow(<Contrast className="w-4 h-4" />, 'High Contrast', settings.highContrast, 'high_contrast')}
      {hudKind === 'grayscale' &&
        renderToggleRow(<Eye className="w-4 h-4" />, 'Grayscale Mode', settings.grayscale, 'grayscale')}
      {hudKind === 'reduce_motion' &&
        renderToggleRow(<Sparkles className="w-4 h-4" />, 'Reduce Motion', settings.reduceMotion, 'reduce_motion')}
      {hudKind === 'keep_screen_awake' &&
        renderToggleRow(
          <Zap className="w-4 h-4" />,
          'Keep Screen Awake',
          settings.keepScreenAwake,
          'keep_screen_awake',
          settings.keepScreenAwake ? (wakeLockActive ? 'Wake lock active' : 'Requested') : 'Normal display sleep'
        )}
      {hudKind === 'show_seconds' &&
        renderToggleRow(<Clock className="w-4 h-4" />, 'Clock Seconds', settings.showSeconds, 'show_seconds')}
      {hudKind === 'show_date' &&
        renderToggleRow(<Clock className="w-4 h-4" />, 'Home Screen Date', settings.showDate, 'show_date')}
      {hudKind === 'show_status_indicators' &&
        renderToggleRow(
          <Sparkles className="w-4 h-4" />,
          'Home Status Strip',
          settings.showStatusIndicators,
          'show_status_indicators'
        )}
      {hudKind === 'wifi' && renderToggleRow(<Wifi className="w-4 h-4" />, 'Wi-Fi', settings.wifi, 'wifi')}
      {hudKind === 'bluetooth' &&
        renderToggleRow(<Bluetooth className="w-4 h-4" />, 'Bluetooth', settings.bluetooth, 'bluetooth')}
      {hudKind === 'airplane_mode' &&
        renderToggleRow(
          <Plane className="w-4 h-4" />,
          'Airplane Mode',
          settings.airplaneMode,
          'airplane_mode',
          settings.airplaneMode ? 'All wireless radios suspended' : 'Radios restored'
        )}
      {hudKind === 'mobile_data' &&
        renderToggleRow(<Signal className="w-4 h-4" />, 'Mobile Data', settings.mobileData, 'mobile_data')}
      {hudKind === 'location_services' &&
        renderToggleRow(
          <MapPin className="w-4 h-4" />,
          'Location Services',
          settings.locationServices,
          'location_services'
        )}
      {hudKind === 'keyboard_numbers_row' &&
        renderToggleRow(
          <Hash className="w-4 h-4" />,
          'Keyboard Numbers Row',
          settings.keyboardNumbersRow,
          'keyboard_numbers_row'
        )}
      {hudKind === 'flashlight' &&
        renderToggleRow(<Flashlight className="w-4 h-4" />, 'Screen Flashlight', settings.flashlight, 'flashlight')}

      {hudKind === 'reset_settings' && (
        <div className="flex items-center gap-2.5 text-xs font-light text-white/85">
          <RotateCcw className="w-4 h-4 text-white/70" />
          <span>All settings restored to defaults</span>
        </div>
      )}
      </div>
    </div>
  );
};
