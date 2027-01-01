import React, { useMemo, useState } from 'react';
import { Battery, BatteryCharging, RotateCcw, Search, Sparkles, X } from 'lucide-react';
import {
  OS_SETTINGS_CATALOG,
  SETTING_CATEGORIES,
  type SettingCategoryId,
  type SettingsCatalogEntry,
} from '../../shared/settingsCatalog';
import type {
  BatteryTelemetry,
  EphemeralSettingMutation,
  OSSettingsState,
  SemanticSettingMatch,
} from '../../shared/types';
import { formatBatteryDuration } from '../hooks/useOSSettings';
import { isLightColor } from '../utils/themeLuminance';
import { AMBIENT_SWATCHES } from './EphemeralSettingHUD';

interface SettingsCatalogOverlayProps {
  settings: OSSettingsState;
  battery: BatteryTelemetry;
  onApplyMutation: (mutation: EphemeralSettingMutation, ambientGradient?: string) => void;
  onRunVoiceCommand: (command: string) => void;
  onClose: () => void;
}

function getBooleanSettingValue(settings: OSSettingsState, key: SettingsCatalogEntry['key']): boolean {
  switch (key) {
    case 'dnd':
      return settings.dnd;
    case 'voice_replies':
      return settings.voiceReplies;
    case 'haptics':
      return settings.haptics;
    case 'night_shift':
      return settings.nightShift;
    case 'high_contrast':
      return settings.highContrast;
    case 'grayscale':
      return settings.grayscale;
    case 'reduce_motion':
      return settings.reduceMotion;
    case 'show_battery_on_home':
      return settings.showBatteryOnHome;
    case 'battery_saver':
      return settings.batterySaver;
    case 'keep_screen_awake':
      return settings.keepScreenAwake;
    case 'show_seconds':
      return settings.showSeconds;
    case 'show_date':
      return settings.showDate;
    case 'show_status_indicators':
      return settings.showStatusIndicators;
    case 'wifi':
      return settings.wifi;
    case 'bluetooth':
      return settings.bluetooth;
    case 'airplane_mode':
      return settings.airplaneMode;
    case 'mobile_data':
      return settings.mobileData;
    case 'location_services':
      return settings.locationServices;
    case 'keyboard_numbers_row':
      return settings.keyboardNumbersRow;
    case 'flashlight':
      return settings.flashlight;
    case 'eyes_free_mode':
      return settings.eyesFreeMode;
    default:
      return false;
  }
}

function getSliderSettingValue(settings: OSSettingsState, key: SettingsCatalogEntry['key']): number {
  if (key === 'volume') return settings.volume;
  if (key === 'brightness') return settings.brightness;
  if (key === 'speech_pause_ms') return settings.speechPauseMs;
  return 0;
}

function getChoiceSettingValue(settings: OSSettingsState, key: SettingsCatalogEntry['key']): string {
  if (key === 'text_scale') return settings.textScale;
  if (key === 'clock_format') return settings.clockFormat;
  if (key === 'speech_language') return settings.speechLanguage;
  return '';
}

export const SettingsCatalogOverlay: React.FC<SettingsCatalogOverlayProps> = ({
  settings,
  battery,
  onApplyMutation,
  onRunVoiceCommand,
  onClose,
}) => {
  const [activeCategory, setActiveCategory] = useState<SettingCategoryId | 'all'>('all');
  const [query, setQuery] = useState('');
  const [semanticMatches, setSemanticMatches] = useState<SemanticSettingMatch[] | null>(null);
  const [isSearchingSemantic, setIsSearchingSemantic] = useState(false);
  const [semanticError, setSemanticError] = useState('');

  const runSemanticSearch = async () => {
    const trimmed = query.trim();
    if (!trimmed || isSearchingSemantic) return;
    setIsSearchingSemantic(true);
    setSemanticError('');
    try {
      const response = await fetch('/api/os/semantic-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: trimmed }),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = (await response.json()) as { matches?: SemanticSettingMatch[] };
      setActiveCategory('all');
      setSemanticMatches(Array.isArray(data.matches) ? data.matches : []);
    } catch {
      setSemanticError('Smart Match is temporarily unavailable.');
    } finally {
      setIsSearchingSemantic(false);
    }
  };

  const filteredEntries = useMemo(() => {
    if (semanticMatches) {
      const orderMap = new Map(semanticMatches.map((m, idx) => [m.settingKey, idx]));
      return OS_SETTINGS_CATALOG.filter((entry) => orderMap.has(entry.key)).sort(
        (a, b) => (orderMap.get(a.key) ?? 99) - (orderMap.get(b.key) ?? 99)
      );
    }

    const q = query.trim().toLowerCase();
    return OS_SETTINGS_CATALOG.filter((entry) => {
      if (activeCategory !== 'all' && entry.category !== activeCategory) return false;
      if (!q) return true;
      return (
        entry.label.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q) ||
        entry.exampleCommands.some((cmd) => cmd.toLowerCase().includes(q))
      );
    });
  }, [activeCategory, query, semanticMatches]);

  const groupedEntries = useMemo(() => {
    if (semanticMatches) {
      return filteredEntries.length > 0
        ? [
            {
              meta: {
                id: 'system' as SettingCategoryId,
                title: 'Semantic Match',
                subtitle: 'Closest controls ranked by meaning via Gemini Embedding 2',
              },
              entries: filteredEntries,
            },
          ]
        : [];
    }

    const map = new Map<SettingCategoryId, SettingsCatalogEntry[]>();
    for (const entry of filteredEntries) {
      const list = map.get(entry.category) || [];
      list.push(entry);
      map.set(entry.category, list);
    }
    return SETTING_CATEGORIES.filter((cat) => map.has(cat.id)).map((cat) => ({
      meta: cat,
      entries: map.get(cat.id) || [],
    }));
  }, [filteredEntries, semanticMatches]);

  const batteryEta = battery.charging
    ? formatBatteryDuration(battery.chargingTimeSec)
    : formatBatteryDuration(battery.dischargingTimeSec);

  return (
    <div
      style={{ backgroundColor: settings.backgroundColor }}
      className="absolute inset-0 z-30 flex flex-col min-h-0 px-5 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-hidden animate-fade-up"
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <span className="text-xs font-light tracking-widest uppercase text-white/45">
            Settings Catalog
          </span>
          <div className="text-[11px] font-light text-white/35 mt-0.5">
            {OS_SETTINGS_CATALOG.length} voice &amp; text controls · tap any phrase to run
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 text-white/45 hover:text-white/90 transition"
          aria-label="Close settings catalog"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Boundaryless Search Input with Gemini Embedding 2 Smart Match */}
      <div className="relative mt-4 flex items-center gap-2.5">
        <Search className="w-4 h-4 text-white/32 shrink-0 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (semanticMatches) setSemanticMatches(null);
            if (semanticError) setSemanticError('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && query.trim()) {
              void runSemanticSearch();
            }
          }}
          placeholder="Search or describe a setting..."
          className="flex-1 py-1.5 bg-transparent border-0 ring-0 outline-none focus:outline-none focus:ring-0 caret-white text-base font-light text-white placeholder:text-white/25"
        />
        {query.trim() && (
          <button
            type="button"
            onClick={() => void runSemanticSearch()}
            disabled={isSearchingSemantic}
            className="flex items-center gap-1.5 py-1.5 disabled:opacity-50 text-xs font-light text-sky-200/85 hover:text-white shrink-0 transition"
            title="Find matching settings by meaning using Gemini Embedding 2"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isSearchingSemantic ? 'Matching...' : 'Smart Match'}</span>
          </button>
        )}
      </div>

      {semanticMatches && (
        <div className="mt-2 flex items-center justify-between text-[11px] font-light text-sky-200/80">
          <span>Showing top semantic matches for &ldquo;{query.trim()}&rdquo;</span>
          <button
            type="button"
            onClick={() => {
              setSemanticMatches(null);
              setQuery('');
            }}
            className="text-white/50 hover:text-white underline underline-offset-4 transition"
          >
            Clear
          </button>
        </div>
      )}

      {semanticError && (
        <div className="mt-2 text-[11px] font-light text-amber-200/80">{semanticError}</div>
      )}

      {/* Boundaryless Category Filter Links */}
      <div className="flex items-center gap-4 overflow-x-auto no-scrollbar mt-4 pb-1">
        <button
          type="button"
          onClick={() => {
            setSemanticMatches(null);
            setActiveCategory('all');
          }}
          className={`text-xs font-light whitespace-nowrap py-1 transition ${
            activeCategory === 'all' && !semanticMatches
              ? 'text-white'
              : 'text-white/35 hover:text-white/75'
          }`}
        >
          All
        </button>
        {SETTING_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => {
              setSemanticMatches(null);
              setActiveCategory(cat.id);
            }}
            className={`text-xs font-light whitespace-nowrap py-1 transition ${
              activeCategory === cat.id && !semanticMatches
                ? 'text-white'
                : 'text-white/35 hover:text-white/75'
            }`}
          >
            {cat.title}
          </button>
        ))}
      </div>

      {/* Scrollable Boundaryless Catalog List */}
      <div className="flex-1 overflow-y-auto no-scrollbar py-5 space-y-8">
        {groupedEntries.length === 0 ? (
          <div className="text-center py-10 space-y-3">
            <p className="text-sm font-light text-white/40">No exact keyword matches found.</p>
            {query.trim() && !semanticMatches && (
              <button
                type="button"
                onClick={() => void runSemanticSearch()}
                disabled={isSearchingSemantic}
                className="inline-flex items-center gap-1.5 py-2 text-xs font-light text-sky-200/85 hover:text-white transition"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isSearchingSemantic ? 'Matching by meaning...' : 'Try Smart Match'}</span>
              </button>
            )}
          </div>
        ) : (
          groupedEntries.map(({ meta, entries }) => (
            <section key={meta.id} className="space-y-4">
              <div>
                <h3 className="text-xs font-normal tracking-widest uppercase text-white/45">{meta.title}</h3>
                <p className="text-[11px] font-light text-white/28">{meta.subtitle}</p>
              </div>

              <div className="space-y-5">
                {entries.map((entry) => {
                  const boolVal = getBooleanSettingValue(settings, entry.key);
                  const sliderVal = getSliderSettingValue(settings, entry.key);
                  const choiceVal = getChoiceSettingValue(settings, entry.key);

                  return (
                    <div key={entry.key} className="space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-light text-white/95">{entry.label}</div>
                          <div className="text-[11px] font-light text-white/38 mt-0.5 leading-snug">
                            {entry.description}
                          </div>
                        </div>

                        {/* Interactive Direct Control */}
                        {entry.controlKind === 'toggle' && (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={boolVal}
                            aria-label={`Toggle ${entry.label}`}
                            onClick={() =>
                              onApplyMutation({ setting: entry.key, booleanValue: !boolVal })
                            }
                            className={`text-xs font-light tracking-widest uppercase shrink-0 py-0.5 transition ${
                              boolVal ? 'text-white' : 'text-white/35 hover:text-white/70'
                            }`}
                          >
                            {boolVal ? 'On' : 'Off'}
                          </button>
                        )}

                        {entry.controlKind === 'action' && entry.key === 'check_battery' && (
                          <button
                            type="button"
                            onClick={() => {
                              onApplyMutation({ setting: 'check_battery' });
                              onClose();
                            }}
                            className="flex items-center gap-1.5 py-0.5 text-xs font-light text-white/85 hover:text-white shrink-0 transition"
                          >
                            {battery.charging ? (
                              <BatteryCharging className="w-3.5 h-3.5 text-emerald-300" />
                            ) : (
                              <Battery className="w-3.5 h-3.5 text-white/75" />
                            )}
                            <span className="tabular-nums">{battery.level}%</span>
                          </button>
                        )}

                        {entry.controlKind === 'action' && entry.key === 'reset_settings' && (
                          <button
                            type="button"
                            onClick={() => onApplyMutation({ setting: 'reset_settings' })}
                            className="flex items-center gap-1 py-0.5 text-xs font-light text-white/60 hover:text-white shrink-0 transition"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset</span>
                          </button>
                        )}
                      </div>

                      {/* Live Battery Sub-Readout */}
                      {entry.key === 'check_battery' && (
                        <div className="text-[11px] font-light text-white/45 tabular-nums">
                          {battery.charging ? 'Charging' : 'On battery'}
                          {batteryEta ? ` · ${battery.charging ? `${batteryEta} to full` : `~${batteryEta} left`}` : ''}
                        </div>
                      )}

                      {/* Slider Control */}
                      {entry.controlKind === 'slider' && (
                        <div className="flex items-center gap-3 pt-0.5">
                          <input
                            type="range"
                            min={entry.min ?? 0}
                            max={entry.max ?? 100}
                            step={entry.step ?? 1}
                            value={sliderVal}
                            onChange={(e) =>
                              onApplyMutation({
                                setting: entry.key,
                                numericValue: Number(e.target.value),
                              })
                            }
                            className="w-full cursor-pointer"
                          />
                          <span className="text-xs font-light tabular-nums text-white/75 w-11 text-right">
                            {entry.unit === 'ms' ? `${(sliderVal / 1000).toFixed(1)}s` : `${sliderVal}${entry.unit || ''}`}
                          </span>
                        </div>
                      )}

                      {/* Unboxed Choice Control */}
                      {entry.controlKind === 'choice' && entry.choices && (
                        <div className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5">
                          {entry.choices.map((ch) => (
                            <button
                              key={ch.value}
                              type="button"
                              onClick={() =>
                                onApplyMutation({ setting: entry.key, stringValue: ch.value })
                              }
                              className={`text-xs font-light transition ${
                                choiceVal === ch.value
                                  ? 'text-white underline underline-offset-4'
                                  : 'text-white/38 hover:text-white/80'
                              }`}
                            >
                              {ch.label}
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Ambient Canvas Swatches */}
                      {entry.controlKind === 'color' && (
                        <div className="flex items-center gap-3 pt-0.5">
                          {AMBIENT_SWATCHES.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              onClick={() =>
                                onApplyMutation({ setting: 'background_color', stringValue: hex })
                              }
                              style={{ backgroundColor: hex }}
                              className={`w-5 h-5 rounded-full transition-transform ${
                                settings.backgroundColor === hex
                                  ? isLightColor(settings.backgroundColor)
                                    ? 'scale-125 shadow-[0_0_12px_rgba(15,23,42,0.45)]'
                                    : 'scale-125 shadow-[0_0_12px_rgba(255,255,255,0.55)]'
                                  : isLightColor(settings.backgroundColor)
                                    ? 'opacity-85 hover:opacity-100 shadow-[0_1px_4px_rgba(15,23,42,0.22)]'
                                    : 'opacity-70 hover:opacity-100'
                              }`}
                              aria-label={`Canvas ${hex}`}
                            />
                          ))}
                        </div>
                      )}

                      {/* Voice/Text Example Phrases */}
                      <div className="flex flex-wrap gap-x-3 gap-y-1">
                        {entry.exampleCommands.map((phrase) => (
                          <button
                            key={phrase}
                            type="button"
                            onClick={() => onRunVoiceCommand(phrase)}
                            className="text-[11px] font-light text-white/30 hover:text-sky-200/90 transition text-left"
                          >
                            &ldquo;{phrase}&rdquo;
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
};
