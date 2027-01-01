import React, { useMemo } from 'react';
import { X } from 'lucide-react';
import type { KernelTelemetryEntry } from '../../shared/types';
import { getSessionProtectedTokenCount } from '../utils/privacyShield';

interface KernelTelemetryOverlayProps {
  backgroundColor: string;
  entries: KernelTelemetryEntry[];
  activeInteractionId?: string;
  onClose: () => void;
}

const FREE_TIER_STACK = [
  { id: 'gemini-decision-2', role: 'Zero-Token Router & Routines' },
  { id: 'gemini-3.5-flash-lite', role: 'Primary Kernel, Vision & Grounding' },
  { id: 'gemini-helium', role: 'Reasoning Escalation Fallback' },
  { id: 'gemini-transcribe-1', role: 'Speech Transcription (v1beta)' },
  { id: 'gemini-3.8-flash-lite-tts', role: 'Brief Voice Synthesis (v1beta)' },
  { id: 'gemini-embedding-2', role: 'Semantic Settings & Memory Recall' },
  { id: 'gemini-live-1', role: 'Ephemeral-Token Live Voice & Vision' },
  { id: 'gemini-live-duplex-1', role: 'Live Visual Co-Pilot Duplex' },
];

export const KernelTelemetryOverlay: React.FC<KernelTelemetryOverlayProps> = ({
  backgroundColor,
  entries,
  activeInteractionId,
  onClose,
}) => {
  const stats = useMemo(() => {
    const total = entries.length;
    const zeroTokenSaved = entries.filter((e) => e.zeroOutputTokenSaved).length;
    const offlineCount = entries.filter((e) => e.offlineHandled).length;
    const avgLatency =
      total > 0
        ? Math.round(entries.reduce((acc, e) => acc + e.latencyMs, 0) / total)
        : 0;
    const totalMaskedInLog = entries.reduce((acc, e) => acc + (e.privacyMaskedCount ?? 0), 0);
    const protectedTokens = Math.max(getSessionProtectedTokenCount(), totalMaskedInLog);
    return { total, zeroTokenSaved, offlineCount, avgLatency, protectedTokens };
  }, [entries]);

  return (
    <div
      style={{ backgroundColor }}
      className="absolute inset-0 z-30 flex flex-col min-h-0 px-5 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-hidden animate-fade-up"
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <span className="text-xs font-light tracking-widest uppercase text-white/45">
            Kernel Telemetry
          </span>
          <div className="text-[11px] font-light text-white/35 mt-0.5">
            100% Free-Tier Gemini Stack · rolling 15-call buffer
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 text-white/45 hover:text-white/90 transition"
          aria-label="Close kernel telemetry"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar py-5 space-y-6">
        {/* Aggregate Metrics (2x2 borderless tonal grid including On-Device Privacy Shield) */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-white/[0.04] px-3.5 py-3">
            <div className="text-[10px] font-light uppercase tracking-widest text-white/35">
              Zero-Token Saved
            </div>
            <div className="text-xl font-extralight text-white tabular-nums mt-1">
              {stats.zeroTokenSaved}
              <span className="text-xs text-white/35"> / {stats.total}</span>
            </div>
          </div>
          <div className="rounded-2xl bg-white/[0.04] px-3.5 py-3">
            <div className="text-[10px] font-light uppercase tracking-widest text-white/35">
              Avg Latency
            </div>
            <div className="text-xl font-extralight text-white tabular-nums mt-1">
              {stats.avgLatency}
              <span className="text-xs text-white/35"> ms</span>
            </div>
          </div>
          <div className="rounded-2xl bg-white/[0.04] px-3.5 py-3">
            <div className="text-[10px] font-light uppercase tracking-widest text-white/35">
              Offline Local
            </div>
            <div className="text-xl font-extralight text-white tabular-nums mt-1">
              {stats.offlineCount}
            </div>
          </div>
          <div className="rounded-2xl bg-white/[0.04] px-3.5 py-3">
            <div className="text-[10px] font-light uppercase tracking-widest text-white/35">
              Privacy Shield
            </div>
            <div className="text-xl font-extralight text-white tabular-nums mt-1">
              {stats.protectedTokens}
              <span className="text-xs text-white/35"> local PII</span>
            </div>
          </div>
        </div>

        {/* Active Chained Interaction ID */}
        <div className="rounded-2xl bg-white/[0.04] px-4 py-3 space-y-1">
          <div className="text-[10px] font-light uppercase tracking-widest text-white/38">
            Active previous_interaction_id
          </div>
          <div className="text-xs font-mono font-light text-white/80 break-all">
            {activeInteractionId || 'none (stateless or fresh session)'}
          </div>
        </div>

        {/* 8-Model Free-Tier Status Strip */}
        <section className="space-y-2.5">
          <div className="text-[11px] font-light uppercase tracking-widest text-white/40">
            8-Model Free-Tier Stack
          </div>
          <div className="space-y-2">
            {FREE_TIER_STACK.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.03] px-3.5 py-2"
              >
                <span className="text-xs font-mono font-light text-white/90">{m.id}</span>
                <span className="text-[11px] font-light text-white/45 text-right">{m.role}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Chronological Call Log */}
        <section className="space-y-2.5">
          <div className="text-[11px] font-light uppercase tracking-widest text-white/40">
            Recent Kernel Calls ({entries.length})
          </div>
          {entries.length === 0 ? (
            <div className="text-xs font-light text-white/35 py-4">
              Run any voice or text command to populate live routing telemetry.
            </div>
          ) : (
            <div className="space-y-2.5">
              {[...entries].reverse().map((entry, idx) => (
                <div
                  key={`${entry.timestamp}-${idx}`}
                  className="rounded-2xl bg-white/[0.04] px-3.5 py-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-light text-white/92 truncate">
                      &ldquo;{entry.utterance}&rdquo;
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-white/55 shrink-0">
                      {entry.latencyMs} ms
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-white/45">
                    <span>{entry.endpoint}</span>
                    {entry.decisionRoute && <span>{entry.decisionRoute}</span>}
                    {typeof entry.confidence === 'number' && (
                      <span>conf {(entry.confidence * 100).toFixed(0)}%</span>
                    )}
                    {entry.zeroOutputTokenSaved && (
                      <span className="text-emerald-300/85">0-token saved</span>
                    )}
                    {entry.offlineHandled && (
                      <span className="text-amber-200/85">offline kernel</span>
                    )}
                    {(entry.privacyMaskedCount ?? 0) > 0 && (
                      <span className="text-sky-200/85">
                        Privacy Shield · {entry.privacyMaskedCount} masked
                      </span>
                    )}
                  </div>
                  {entry.interactionId && (
                    <div className="text-[10px] font-mono text-white/30 truncate">
                      id: {entry.interactionId}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
