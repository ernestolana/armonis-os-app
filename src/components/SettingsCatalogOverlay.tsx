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

      {/* Search Bar with Explicit Gemini Embedding 2 Smart Match */}
      <div className="relative mt-4 flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-white/35 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
            className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-white/[0.05] text-sm font-light text-white placeholder:text-white/30 outline-none focus:ring-1 focus:ring-white/20"
          />
        </div>
        {query.trim() && (
          <button
            type="button"
            onClick={() => void runSemanticSearch()}
            disabled={isSearchingSemantic}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-white/[0.09] hover:bg-white/[0.16] disabled:opacity-50 text-xs font-light text-white/90 shrink-0 transition"
            title="Find matching settings by meaning using Gemini Embedding 2"
          >
            <Sparkles className="w-3.5 h-3.5 text-sky-200/85" />
            <span>{isSearchingSemantic ? 'Matching...' : 'Smart Match'}</span>
          </button>
        )}
      </div>

      {semanticMatches && (
        <div className="mt-2.5 flex items-center justify-between text-[11px] font-light text-sky-200/80 px-1">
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
        <div className="mt-2 text-[11px] font-light text-amber-200/80 px-1">{semanticError}</div>
      )}

      {/* Quiet Category Filter Tabs */}
      <div className="flex items-center gap-4 overflow-x-auto no-scrollbar mt-3.5 pb-1.5 border-b border-white/[0.07]">
        <button
          type="button"
          onClick={() => {
            setSemanticMatches(null);
            setActiveCategory('all');
          }}
          className={`text-xs font-light whitespace-nowrap pb-1 transition ${
            activeCategory === 'all' && !semanticMatches
              ? 'text-white border-b border-white/80'
              : 'text-white/40 hover:text-white/75'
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
            className={`text-xs font-light whitespace-nowrap pb-1 transition ${
              activeCategory === cat.id && !semanticMatches
                ? 'text-white border-b border-white/80'
                : 'text-white/40 hover:text-white/75'
            }`}
          >
            {cat.title}
          </button>
        ))}
      </div>

      {/* Scrollable Catalog List */}
      <div className="flex-1 overflow-y-auto no-scrollbar py-4 space-y-6">
        {groupedEntries.length === 0 ? (
          <div className="text-center py-10 space-y-3">
            <p className="text-sm font-light text-white/40">No exact keyword matches found.</p>
            {query.trim() && !semanticMatches && (
              <button
                type="button"
                onClick={() => void runSemanticSearch()}
                disabled={isSearchingSemantic}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-xs font-light text-white/90 transition"
              >
                <Sparkles className="w-3.5 h-3.5 text-sky-200/85" />
                <span>{isSearchingSemantic ? 'Matching by meaning...' : 'Try Smart Match'}</span>
              </button>
            )}
          </div>
        ) : (
          groupedEntries.map(({ meta, entries }) => (
            <section key={meta.id} className="space-y-3">
              <div>
                <h3 className="text-xs font-normal tracking-widest uppercase text-white/50">{meta.title}</h3>
                <p className="text-[11px] font-light text-white/30">{meta.subtitle}</p>
              </div>

              <div className="space-y-2.5">
                {entries.map((entry) => {
                  const boolVal = getBooleanSettingValue(settings, entry.key);
                  const sliderVal = getSliderSettingValue(settings, entry.key);
                  const choiceVal = getChoiceSettingValue(settings, entry.key);

                  return (
                    <div
                      key={entry.key}
                      className="rounded-2xl bg-white/[0.035] px-4 py-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-light text-white/95">{entry.label}</div>
                          <div className="text-[11px] font-light text-white/40 mt-0.5 leading-snug">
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
                            className={`relative w-10 h-5 rounded-full transition-colors shrink-0 mt-0.5 ${
                              boolVal ? 'bg-white/85' : 'bg-white/15'
                            }`}
                          >
                            <span
                              className={`block w-3.5 h-3.5 rounded-full transition-transform ${
                                boolVal
                                  ? 'translate-x-[22px] bg-[#0b0e18]'
                                  : 'translate-x-[3px] bg-white/80'
                              }`}
                            />
                          </button>
                        )}

                        {entry.controlKind === 'action' && entry.key === 'check_battery' && (
                          <button
                            type="button"
                            onClick={() => {
                              onApplyMutation({ setting: 'check_battery' });
                              onClose();
                            }}
                            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-light text-white/90 shrink-0 transition"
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
                            className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-light text-white/85 shrink-0 transition"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset</span>
                          </button>
                        )}
                      </div>

                      {/* Live Battery Sub-Readout */}
                      {entry.key === 'check_battery' && (
                        <div className="text-[11px] font-light text-white/50 tabular-nums">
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

                      {/* Segmented Choice Control */}
                      {entry.controlKind === 'choice' && entry.choices && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {entry.choices.map((ch) => (
                            <button
                              key={ch.value}
                              type="button"
                              onClick={() =>
                                onApplyMutation({ setting: entry.key, stringValue: ch.value })
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-light transition ${
                                choiceVal === ch.value
                                  ? 'bg-white text-[#0b0e18]'
                                  : 'bg-white/[0.06] text-white/60 hover:bg-white/[0.12] hover:text-white/90'
                              }`}
                            >
                              {ch.label}
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Ambient Canvas Swatches */}
                      {entry.controlKind === 'color' && (
                        <div className="flex items-center gap-2.5 pt-0.5">
                          {AMBIENT_SWATCHES.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              onClick={() =>
                                onApplyMutation({ setting: 'background_color', stringValue: hex })
                              }
                              style={{ backgroundColor: hex }}
                              className={`w-6 h-6 rounded-full ring-1 ring-white/25 transition-transform ${
                                settings.backgroundColor === hex
                                  ? 'scale-115 ring-white/85'
                                  : 'opacity-75 hover:opacity-100'
                              }`}
                              aria-label={`Canvas ${hex}`}
                            />
                          ))}
                        </div>
                      )}

                      {/* Voice/Text Example Phrases (tap to run directly through Gemini OS interpreter) */}
                      <div className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5">
                        {entry.exampleCommands.map((phrase) => (
                          <button
                            key={phrase}
                            type="button"
                            onClick={() => onRunVoiceCommand(phrase)}
                            className="text-[11px] font-light text-white/35 hover:text-sky-200/90 transition text-left"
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
