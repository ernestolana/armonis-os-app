import React, { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Send,
  Terminal,
  Volume2,
  X,
} from 'lucide-react';
import type { ComputeUtilityResponse, ServiceExecutionDirective } from '../../shared/types';
import { isLightColor } from '../utils/themeLuminance';

interface ComputeResultOverlayProps {
  backgroundColor: string;
  result: ComputeUtilityResponse;
  onSaveToMemory: (title: string, content: string) => void;
  onSpeakResult: (text: string) => Promise<void>;
  onExecuteServiceAction: (action: ServiceExecutionDirective) => void;
  onClose: () => void;
}

function formatPlotValue(value: number, unit?: string): string {
  const abs = Math.abs(value);
  const formatted = Number.isInteger(value)
    ? value.toLocaleString()
    : abs >= 100
      ? value.toLocaleString(undefined, { maximumFractionDigits: 1 })
      : value.toLocaleString(undefined, { maximumFractionDigits: 2 });

  if (!unit) return formatted;
  const trimmed = unit.trim();
  if (trimmed === '$' || trimmed === '€' || trimmed === '£' || trimmed === '¥') {
    return value < 0 ? `-${trimmed}${formatted.replace(/^-/, '')}` : `${trimmed}${formatted}`;
  }
  return `${formatted}${trimmed.length === 1 ? trimmed : ` ${trimmed}`}`;
}

function truncateLabel(label: string, maxChars: number): string {
  return label.length > maxChars ? `${label.slice(0, maxChars - 1).trim()}…` : label;
}

export const ComputeResultOverlay: React.FC<ComputeResultOverlayProps> = ({
  backgroundColor,
  result,
  onSaveToMemory,
  onSpeakResult,
  onExecuteServiceAction,
  onClose,
}) => {
  const [showPython, setShowPython] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [dispatchedFlag, setDispatchedFlag] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const isLightCanvas = isLightColor(backgroundColor);

  const hasPythonDetails = Boolean(result.executedPython || result.executionOutput);

  const chartMetrics = useMemo(() => {
    const series = result.plotSeries;
    if (!series || series.length < 2) return null;
    const items = series.slice(0, 8);
    const maxAbs = Math.max(...items.map((pt) => Math.abs(pt.value)), 0.0001);
    const maxVal = Math.max(...items.map((pt) => pt.value));
    const count = items.length;
    const topPad = 14;
    const bottomPad = 14;
    const availableH = 200 - topPad - bottomPad;
    const rowStep = availableH / count;
    const barHeight = Math.min(14, Math.max(7, rowStep * 0.44));
    const labelX = 4;
    const barStartX = 118;
    const barMaxW = 210;
    const valueX = 416;

    return {
      items,
      maxAbs,
      maxVal,
      topPad,
      rowStep,
      barHeight,
      labelX,
      barStartX,
      barMaxW,
      valueX,
    };
  }, [result.plotSeries]);

  const handleSave = () => {
    const breakdownText = result.lineItems?.length
      ? `\n${result.lineItems
          .map((it) => `${it.label}${it.assignee ? ` (${it.assignee})` : ''}: ${it.amount}`)
          .join(' · ')}`
      : '';
    onSaveToMemory(result.title, `${result.answer}${breakdownText}`);
    setSavedFlag(true);
    window.setTimeout(() => setSavedFlag(false), 2200);
  };

  const handleSpeak = async () => {
    if (isSpeaking) return;
    setIsSpeaking(true);
    try {
      await onSpeakResult(`${result.title}. ${result.answer}`);
    } finally {
      setIsSpeaking(false);
    }
  };

  const handleDispatchService = () => {
    if (!result.suggestedServiceAction) return;
    onExecuteServiceAction(result.suggestedServiceAction);
    setDispatchedFlag(true);
    window.setTimeout(() => setDispatchedFlag(false), 2200);
  };

  return (
    <div
      style={{ backgroundColor }}
      className="absolute inset-0 z-30 flex flex-col justify-between min-h-0 px-5 sm:px-7 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-hidden animate-fade-up"
    >
      {/* Top Header */}
      <div className="flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div className="text-[11px] font-light tracking-widest uppercase text-sky-200/75">
            Quantitative Utility
          </div>
          <div className="text-[11px] font-light text-white/35 truncate mt-0.5">
            {result.model}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 text-white/45 hover:text-white/95 transition"
          aria-label="Close quantitative result"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Scrollable Main Content */}
      <div className="flex-1 min-h-0 overflow-y-auto py-6 space-y-8 pr-1">
        {/* Title & Crisp Answer */}
        <div className="space-y-3">
          <h2 className="text-2xl sm:text-3xl font-extralight tracking-tight text-white/95 leading-snug">
            {result.title}
          </h2>
          <p className="text-base sm:text-lg font-light leading-relaxed text-white/85 whitespace-pre-line">
            {result.answer}
          </p>
        </div>

        {/* Open Borderless Two-Column Breakdown */}
        {result.lineItems && result.lineItems.length > 0 && (
          <div className="space-y-3">
            <div className="text-[10px] font-light tracking-widest uppercase text-white/38">
              Breakdown
            </div>
            <div className="space-y-2.5">
              {result.lineItems.map((item, idx) => (
                <div
                  key={`${item.label}-${idx}`}
                  className="flex items-baseline justify-between gap-4 py-1.5 px-3 rounded-xl bg-white/[0.03]"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-light text-white/88 truncate">{item.label}</div>
                    {item.assignee && (
                      <div className="text-[11px] font-light text-white/42 mt-0.5">
                        {item.assignee}
                      </div>
                    )}
                  </div>
                  <div className="text-sm font-normal text-white/95 tabular-nums shrink-0">
                    {item.amount}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Minimalist Monochrome SVG Horizontal Bar Chart */}
        {chartMetrics && (
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <div className="text-[10px] font-light tracking-widest uppercase text-white/38">
                {result.plotTitle || 'Comparison'}
              </div>
              {result.plotUnit && (
                <div className="text-[10px] font-light text-white/35">{result.plotUnit}</div>
              )}
            </div>
            <div className="rounded-2xl bg-white/[0.03] px-3 py-2.5">
              <svg
                viewBox="0 0 420 200"
                className="w-full h-auto block"
                role="img"
                aria-label={result.plotTitle || 'Quantitative data comparison chart'}
              >
                {chartMetrics.items.map((pt, idx) => {
                  const centerY =
                    chartMetrics.topPad + idx * chartMetrics.rowStep + chartMetrics.rowStep / 2;
                  const barY = centerY - chartMetrics.barHeight / 2;
                  const ratio = Math.max(0.03, Math.abs(pt.value) / chartMetrics.maxAbs);
                  const barW = Math.round(ratio * chartMetrics.barMaxW);
                  const isPeak = pt.value === chartMetrics.maxVal;

                  return (
                    <g key={`${pt.label}-${idx}`}>
                      <text
                        x={chartMetrics.labelX}
                        y={centerY + 4}
                        fill={isLightCanvas ? 'rgba(15,23,42,0.78)' : 'rgba(255,255,255,0.68)'}
                        fontSize="11"
                        fontWeight="300"
                      >
                        {truncateLabel(pt.label, 15)}
                      </text>
                      <rect
                        x={chartMetrics.barStartX}
                        y={barY}
                        width={chartMetrics.barMaxW}
                        height={chartMetrics.barHeight}
                        rx={chartMetrics.barHeight / 2}
                        fill={isLightCanvas ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.06)'}
                      />
                      <rect
                        x={chartMetrics.barStartX}
                        y={barY}
                        width={barW}
                        height={chartMetrics.barHeight}
                        rx={chartMetrics.barHeight / 2}
                        fill={
                          isPeak
                            ? isLightCanvas
                              ? 'rgba(2,132,199,0.88)'
                              : 'rgba(186,230,253,0.88)'
                            : isLightCanvas
                              ? 'rgba(15,23,42,0.34)'
                              : 'rgba(255,255,255,0.38)'
                        }
                      />
                      <text
                        x={chartMetrics.valueX}
                        y={centerY + 4}
                        textAnchor="end"
                        fill={
                          isPeak
                            ? isLightCanvas
                              ? '#0369a1'
                              : 'rgba(224,242,254,0.96)'
                            : isLightCanvas
                              ? '#0f172a'
                              : 'rgba(255,255,255,0.82)'
                        }
                        fontSize="11"
                        fontWeight="400"
                        style={{ fontVariantNumeric: 'tabular-nums' }}
                      >
                        {formatPlotValue(pt.value, result.plotUnit)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        )}

        {/* Collapsible Verified Python Execution Inspector */}
        {hasPythonDetails && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setShowPython((prev) => !prev)}
              className="inline-flex items-center gap-2 text-xs font-light text-white/55 hover:text-white/90 transition"
            >
              <Terminal className="w-3.5 h-3.5 text-sky-200/75" />
              <span>View verified Python execution</span>
              {showPython ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {showPython && (
              <div className="space-y-4 rounded-2xl bg-white/[0.04] p-4 animate-fade-up">
                {result.executedPython && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-light tracking-widest uppercase text-white/38">
                      Python
                    </div>
                    <pre className="text-[11px] font-mono leading-relaxed text-sky-100/80 whitespace-pre-wrap break-words overflow-x-auto">
                      {result.executedPython}
                    </pre>
                  </div>
                )}
                {result.executionOutput && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-light tracking-widest uppercase text-white/38">
                      Verified Output
                    </div>
                    <pre className="text-[11px] font-mono leading-relaxed text-emerald-200/80 whitespace-pre-wrap break-words overflow-x-auto">
                      {result.executionOutput}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Grounded Sources (when live FX or reference values were fetched) */}
        {result.sources && result.sources.length > 0 && (
          <div className="space-y-2.5">
            <div className="text-[10px] font-light tracking-widest uppercase text-white/38">
              Live Sources
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {result.sources.map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-light text-white/55 hover:text-white transition"
                >
                  <span className="truncate max-w-[200px]">{src.title}</span>
                  <ExternalLink className="w-3 h-3 shrink-0 opacity-65" />
                </a>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Borderless Bottom One-Tap Actions */}
      <div className="shrink-0 pt-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.05] hover:bg-white/[0.11] text-xs font-light text-white/85 hover:text-white transition"
          >
            {savedFlag ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-300" />
                <span>Saved</span>
              </>
            ) : (
              <>
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>Save to Memory</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleSpeak()}
            disabled={isSpeaking}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.05] hover:bg-white/[0.11] text-xs font-light text-white/85 hover:text-white disabled:opacity-45 transition"
          >
            <Volume2 className="w-3.5 h-3.5 text-sky-200" />
            <span>{isSpeaking ? 'Speaking...' : 'Speak Result'}</span>
          </button>

          {result.suggestedServiceAction && (
            <button
              type="button"
              onClick={handleDispatchService}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-sky-300/15 hover:bg-sky-300/25 text-xs font-light text-sky-100 hover:text-white transition"
            >
              {dispatchedFlag ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                  <span>Sent</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5 text-sky-200" />
                  <span>{result.suggestedServiceAction.title}</span>
                </>
              )}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="py-2 text-xs font-light tracking-widest uppercase text-white/45 hover:text-white/90 transition"
        >
          Done
        </button>
      </div>
    </div>
  );
};
