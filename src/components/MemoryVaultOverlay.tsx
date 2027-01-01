import React, { useEffect, useState } from 'react';
import { Plus, Search, Send, Sparkles, Trash2, X } from 'lucide-react';
import type {
  ContactAffinity,
  MemoryQueryResponse,
  MemoryVaultItem,
  ServiceExecutionDirective,
} from '../../shared/types';
import { maskSensitiveText, rehydrateObjectStrings } from '../utils/privacyShield';

interface MemoryVaultOverlayProps {
  items: MemoryVaultItem[];
  contacts: ContactAffinity[];
  backgroundColor: string;
  initialQuery?: string;
  initialResult?: MemoryQueryResponse | null;
  onAddItem: (title: string, content: string, source: 'voice' | 'camera' | 'preset') => void;
  onDeleteItem: (id: string) => void;
  onQueryLogged?: (
    query: string,
    res: MemoryQueryResponse,
    latencyMs: number,
    privacyMaskedCount: number
  ) => void;
  onExecuteServiceAction: (action: ServiceExecutionDirective) => void;
  onClose: () => void;
}

export const MemoryVaultOverlay: React.FC<MemoryVaultOverlayProps> = ({
  items,
  contacts,
  backgroundColor,
  initialQuery = '',
  initialResult = null,
  onAddItem,
  onDeleteItem,
  onQueryLogged,
  onExecuteServiceAction,
  onClose,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [answer, setAnswer] = useState<MemoryQueryResponse | null>(initialResult);
  const [isQuerying, setIsQuerying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');

  useEffect(() => {
    if (initialResult) {
      setAnswer(initialResult);
    }
    if (initialQuery) {
      setQuery(initialQuery);
    }
  }, [initialQuery, initialResult]);

  const runSemanticQuery = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? query).trim();
    if (!q || isQuerying) return;
    setIsQuerying(true);
    setErrorMsg('');
    const started = performance.now();
    try {
      const maskedQuery = maskSensitiveText(q);
      let totalMasked = maskedQuery.maskedCount;
      const maskedItems = items.map((item) => {
        const mt = maskSensitiveText(item.title);
        const mc = maskSensitiveText(item.content);
        totalMasked += mt.maskedCount + mc.maskedCount;
        return { ...item, title: mt.sanitizedText, content: mc.sanitizedText };
      });

      const response = await fetch('/api/os/memory/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: maskedQuery.sanitizedText, items: maskedItems, contacts }),
      });
      const rawData = (await response.json()) as MemoryQueryResponse & { error?: string };
      if (!response.ok) {
        throw new Error(rawData.error || `HTTP ${response.status}`);
      }
      const data = rehydrateObjectStrings(rawData);
      setAnswer(data);
      onQueryLogged?.(q, data, Math.round(performance.now() - started), totalMasked);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to query Memory Vault.');
    } finally {
      setIsQuerying(false);
    }
  };

  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedContent = newContent.trim();
    if (!trimmedContent) return;
    const trimmedTitle =
      newTitle.trim() || trimmedContent.split(/\s+/).slice(0, 5).join(' ') || 'Saved Memory';
    onAddItem(trimmedTitle, trimmedContent, 'voice');
    setNewTitle('');
    setNewContent('');
    setIsAdding(false);
  };

  const matchedSet = new Set(answer?.matchedItemIds ?? []);

  return (
    <div
      style={{ backgroundColor }}
      className="absolute inset-0 z-30 flex flex-col min-h-0 px-5 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-hidden animate-fade-up"
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <span className="text-xs font-light tracking-widest uppercase text-white/45">
            Personal Memory Vault
          </span>
          <div className="text-[11px] font-light text-white/35 mt-0.5">
            {items.length} saved {items.length === 1 ? 'memory' : 'memories'} · semantic recall
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setIsAdding((prev) => !prev)}
            className="p-2 text-white/50 hover:text-white transition"
            aria-label="Add memory"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-white/45 hover:text-white/90 transition"
            aria-label="Close memory vault"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Borderless Semantic Recall Input */}
      <div className="mt-4 flex items-center gap-2.5">
        <Search className="w-4 h-4 text-white/32 shrink-0 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (errorMsg) setErrorMsg('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && query.trim()) {
              void runSemanticQuery();
            }
          }}
          placeholder="Ask about your saved memories..."
          className="flex-1 py-1.5 bg-transparent border-0 outline-none focus:outline-none caret-white text-base font-light text-white placeholder:text-white/25"
        />
        {query.trim() && (
          <button
            type="button"
            onClick={() => void runSemanticQuery()}
            disabled={isQuerying}
            className="flex items-center gap-1.5 py-1.5 text-xs font-light text-sky-200/90 hover:text-white disabled:opacity-45 shrink-0 transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isQuerying ? 'Recalling...' : 'Recall'}</span>
          </button>
        )}
      </div>

      {/* Quick Borderless Sample Queries */}
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {[
          'What gate is my flight?',
          'What is the Wi-Fi password?',
          'Text Carlos the Wi-Fi code from my memory',
        ].map((sample) => (
          <button
            key={sample}
            type="button"
            onClick={() => {
              setQuery(sample);
              void runSemanticQuery(sample);
            }}
            className="text-[11px] font-light text-white/32 hover:text-white/80 transition text-left"
          >
            &ldquo;{sample}&rdquo;
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="mt-3 text-xs font-light text-amber-200/85">{errorMsg}</div>
      )}

      {/* Grounded Memory Answer Block */}
      {answer && (
        <div className="mt-4 px-4 py-3.5 rounded-2xl bg-white/[0.04] space-y-2.5 animate-fade-up">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-light tracking-widest uppercase text-sky-200/75">
              Grounded Recall · {answer.model}
            </span>
            <button
              type="button"
              onClick={() => setAnswer(null)}
              className="text-[11px] font-light text-white/40 hover:text-white/80 transition"
            >
              Clear
            </button>
          </div>
          <p className="text-sm font-light leading-relaxed text-white/95">{answer.answer}</p>

          {answer.suggestedServiceAction && (
            <button
              type="button"
              onClick={() => {
                onExecuteServiceAction(answer.suggestedServiceAction!);
                onClose();
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-light text-white transition"
            >
              <Send className="w-3.5 h-3.5 text-sky-200" />
              <span>
                {answer.suggestedServiceAction.title ||
                  `Send to ${answer.suggestedServiceAction.recipientName || 'Contact'}`}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Optional Inline Add Memory Form */}
      {isAdding && (
        <form onSubmit={handleSaveManual} className="mt-4 px-4 py-3.5 rounded-2xl bg-white/[0.04] space-y-2.5">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Title (optional)"
            className="w-full bg-transparent border-0 outline-none caret-white text-sm font-light text-white placeholder:text-white/30"
          />
          <textarea
            rows={2}
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="Type a fact, code, gate number, or note to remember..."
            className="w-full bg-transparent border-0 outline-none caret-white text-sm font-light text-white/90 placeholder:text-white/25 resize-none"
          />
          <div className="flex items-center justify-end gap-4">
            <button
              type="button"
              onClick={() => setIsAdding(false)}
              className="text-xs font-light text-white/40 hover:text-white/80 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!newContent.trim()}
              className="text-xs font-light text-sky-200 hover:text-white disabled:opacity-35 transition"
            >
              Save Memory
            </button>
          </div>
        </form>
      )}

      {/* Scrollable Borderless Memory Items */}
      <div className="flex-1 overflow-y-auto no-scrollbar py-5 space-y-5">
        {items.length === 0 ? (
          <div className="py-12 text-center text-sm font-light text-white/35">
            No saved memories yet. Say &ldquo;Remember that...&rdquo; or save any camera scan.
          </div>
        ) : (
          items.map((item) => {
            const isHighlighted = matchedSet.has(item.id);
            return (
              <div
                key={item.id}
                className={`group flex items-start justify-between gap-3 rounded-2xl transition ${
                  isHighlighted ? 'px-3.5 py-3 bg-white/[0.06]' : 'py-1'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-light text-white/95 truncate">{item.title}</span>
                    <span className="text-[10px] font-light uppercase tracking-widest text-white/30">
                      {item.source}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-light leading-relaxed text-white/65 break-words">
                    {item.content}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteItem(item.id)}
                  className="p-1.5 text-white/25 hover:text-rose-300 transition shrink-0"
                  aria-label={`Delete ${item.title}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
