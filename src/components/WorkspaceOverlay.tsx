import React, { useMemo, useState } from 'react';
import {
  ArrowUp,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  FileText,
  Mail,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  WorkspaceMutationAction,
  WorkspaceStateSnapshot,
} from '../../shared/types';

interface WorkspaceOverlayProps {
  backgroundColor: string;
  snapshot: WorkspaceStateSnapshot;
  isSyncing: boolean;
  lastSummary: string;
  lastMutations: WorkspaceMutationAction[];
  onRunCommand: (utterance: string) => Promise<void>;
  onToggleTask: (taskId: string) => void;
  onGoogleTokenAcquired: (accessToken: string) => Promise<void>;
  onDisconnectGoogle: () => void;
  onResetTwin: () => void;
  onClose: () => void;
}

type WorkspaceTab = 'agenda' | 'mail' | 'tasks' | 'briefs';

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: { access_token?: string; error?: string }) => void;
    error_callback?: () => void;
  }) => GoogleTokenClient;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleAccountsOAuth2;
      };
    };
  }
}

const WORKSPACE_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

let gsiScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Browser required'));
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gsiScriptPromise) return gsiScriptPromise;

  gsiScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Could not load Google Sign-In script.')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gsiScriptPromise = null;
      reject(new Error('Could not load Google Identity Services.'));
    };
    document.head.appendChild(script);
  });

  return gsiScriptPromise;
}

function formatEventWindow(startIso: string, endIso: string): { dayLabel: string; timeRange: string } {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime())) {
    return { dayLabel: 'Upcoming', timeRange: '' };
  }
  const now = new Date();
  const todayKey = now.toDateString();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const tomorrowKey = tomorrow.toDateString();

  const dayLabel =
    start.toDateString() === todayKey
      ? 'Today'
      : start.toDateString() === tomorrowKey
        ? 'Tomorrow'
        : start.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

  const startTime = start.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const endTime = Number.isNaN(end.getTime())
    ? ''
    : end.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  return {
    dayLabel,
    timeRange: endTime ? `${startTime} – ${endTime}` : startTime,
  };
}

function formatEmailAge(timestamp: number): string {
  const diffMin = Math.max(1, Math.round((Date.now() - timestamp) / 60000));
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const WorkspaceOverlay: React.FC<WorkspaceOverlayProps> = ({
  backgroundColor,
  snapshot,
  isSyncing,
  lastSummary,
  lastMutations,
  onRunCommand,
  onToggleTask,
  onGoogleTokenAcquired,
  onDisconnectGoogle,
  onResetTwin,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('agenda');
  const [draftPrompt, setDraftPrompt] = useState('');
  const [oauthNotice, setOauthNotice] = useState('');
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);

  const openTasksCount = useMemo(
    () => snapshot.tasks.filter((t) => !t.completed).length,
    [snapshot.tasks]
  );

  const handleConnectGoogle = async () => {
    const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
    if (!clientId) {
      setOauthNotice(
        'Sandbox Twin Mode is active — configure VITE_GOOGLE_CLIENT_ID to connect a live Google account.'
      );
      return;
    }

    setIsConnectingGoogle(true);
    setOauthNotice('');
    try {
      await loadGoogleIdentityScript();
      const oauth2 = window.google?.accounts?.oauth2;
      if (!oauth2) {
        throw new Error('Google Identity Services unavailable in this browser.');
      }

      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: WORKSPACE_OAUTH_SCOPES,
        callback: (response) => {
          setIsConnectingGoogle(false);
          if (response.error || !response.access_token) {
            setOauthNotice('Google sign-in was cancelled. Sandbox Twin Mode remains active.');
            return;
          }
          setOauthNotice('');
          void onGoogleTokenAcquired(response.access_token);
        },
        error_callback: () => {
          setIsConnectingGoogle(false);
          setOauthNotice('Google sign-in popup was blocked or closed. Sandbox Twin Mode remains active.');
        },
      });
      tokenClient.requestAccessToken({ prompt: 'consent' });
    } catch (err: unknown) {
      setIsConnectingGoogle(false);
      setOauthNotice(
        err instanceof Error
          ? err.message
          : 'Unable to connect Google Account. Sandbox Twin Mode remains active.'
      );
    }
  };

  const handleSubmitCommand = async (text?: string) => {
    const command = (text ?? draftPrompt).trim();
    if (!command || isSyncing) return;
    if (!text) setDraftPrompt('');
    await onRunCommand(command);
  };

  return (
    <div
      style={{ backgroundColor }}
      className="absolute inset-0 z-30 flex flex-col justify-between min-h-0 px-5 sm:px-7 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-hidden animate-fade-up"
    >
      {/* Top Fabric Mode Header */}
      <div className="shrink-0 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-light tracking-widest uppercase text-sky-200/80">
              {snapshot.mode === 'google_oauth'
                ? 'Live Google Workspace'
                : 'Digital Twin · Zero-Login Sandbox'}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              {snapshot.mode === 'google_oauth' ? (
                <>
                  <span className="text-xs font-light text-white/60 truncate">
                    {snapshot.connectedEmail || 'Connected via OAuth 2.0 (in-memory)'}
                  </span>
                  <button
                    type="button"
                    onClick={onDisconnectGoogle}
                    className="text-[11px] font-light text-white/42 hover:text-white transition"
                  >
                    Return to Twin
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void handleConnectGoogle()}
                    disabled={isConnectingGoogle || isSyncing}
                    className="text-xs font-light text-sky-200/85 hover:text-white underline underline-offset-4 decoration-white/25 transition disabled:opacity-45"
                  >
                    {isConnectingGoogle ? 'Connecting Google...' : 'Connect Live Google Account'}
                  </button>
                  <button
                    type="button"
                    onClick={onResetTwin}
                    className="inline-flex items-center gap-1 text-[11px] font-light text-white/35 hover:text-white/75 transition"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Reset Twin</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-white/45 hover:text-white/95 transition shrink-0"
            aria-label="Close Workspace"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {oauthNotice && (
          <p className="text-xs font-light text-white/58 leading-relaxed animate-fade-up">
            {oauthNotice}
          </p>
        )}

        {/* Monochromatic Borderless View Switcher */}
        <div className="flex items-center gap-5 pt-1">
          {(
            [
              { id: 'agenda', label: 'Agenda', count: snapshot.events.length, icon: Calendar },
              { id: 'mail', label: 'Mail', count: snapshot.emails.length, icon: Mail },
              { id: 'tasks', label: 'Tasks', count: openTasksCount, icon: CheckCircle2 },
              { id: 'briefs', label: 'Briefs', count: snapshot.docs.length, icon: FileText },
            ] as const
          ).map(({ id, label, count }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`pb-1 text-xs font-light tracking-wider transition ${
                activeTab === id
                  ? 'text-white underline underline-offset-8 decoration-sky-200/75'
                  : 'text-white/42 hover:text-white/80'
              }`}
            >
              <span>{label}</span>
              <span className="ml-1.5 text-[10px] text-white/35 tabular-nums">{count}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Content Body */}
      <div className="flex-1 min-h-0 overflow-y-auto py-5 space-y-6 pr-1">
        {/* Live Orchestration Feedback */}
        {(isSyncing || lastSummary) && (
          <div className="rounded-2xl bg-white/[0.04] px-4 py-3.5 space-y-2.5 animate-fade-up">
            <div className="flex items-center gap-2 text-[10px] font-light tracking-widest uppercase text-sky-200/80">
              <Sparkles className={`w-3.5 h-3.5 ${isSyncing ? 'animate-pulse' : ''}`} />
              <span>{isSyncing ? 'Orchestrating Workspace...' : 'Workspace Fabric'}</span>
            </div>
            {!isSyncing && lastSummary && (
              <p className="text-sm font-light leading-relaxed text-white/90">{lastSummary}</p>
            )}
            {!isSyncing && lastMutations.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {lastMutations.map((mut, idx) => (
                  <div
                    key={`${mut.kind}-${idx}`}
                    className="flex items-start gap-2 text-xs font-light text-emerald-200/85"
                  >
                    <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{mut.summary}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 1: AGENDA */}
        {activeTab === 'agenda' && (
          <div className="space-y-3.5">
            {snapshot.events.length === 0 ? (
              <p className="text-sm font-light text-white/45 py-4">No upcoming events.</p>
            ) : (
              snapshot.events.map((ev) => {
                const { dayLabel, timeRange } = formatEventWindow(ev.startIso, ev.endIso);
                return (
                  <div
                    key={ev.id}
                    className="rounded-2xl bg-white/[0.03] px-4 py-3.5 space-y-1"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[11px] font-light tracking-wider uppercase text-sky-200/75">
                        {dayLabel}
                      </span>
                      <span className="text-[11px] font-light text-white/50 tabular-nums">
                        {timeRange}
                      </span>
                    </div>
                    <div className="text-base font-light text-white/95">{ev.title}</div>
                    {(ev.location || ev.attendees?.length) && (
                      <div className="text-xs font-light text-white/45 pt-0.5">
                        {[ev.location, ev.attendees?.join(', ')].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 2: MAIL */}
        {activeTab === 'mail' && (
          <div className="space-y-3.5">
            {snapshot.emails.length === 0 ? (
              <p className="text-sm font-light text-white/45 py-4">Inbox is clear.</p>
            ) : (
              snapshot.emails.map((mail) => (
                <div
                  key={mail.id}
                  className="rounded-2xl bg-white/[0.03] px-4 py-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-light text-white/55 truncate">
                      {mail.isDraft ? `Draft → ${mail.to || 'Recipient'}` : mail.from}
                    </span>
                    <span className="text-[10px] font-light text-white/38 shrink-0">
                      {mail.isDraft ? 'Draft' : formatEmailAge(mail.timestamp)}
                    </span>
                  </div>
                  <div className="text-sm font-normal text-white/92">{mail.subject}</div>
                  <p className="text-xs font-light text-white/58 leading-relaxed">{mail.snippet}</p>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 3: TASKS */}
        {activeTab === 'tasks' && (
          <div className="space-y-2.5">
            {snapshot.tasks.length === 0 ? (
              <p className="text-sm font-light text-white/45 py-4">No active tasks.</p>
            ) : (
              snapshot.tasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => onToggleTask(task.id)}
                  className="w-full flex items-start justify-between gap-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] px-4 py-3 text-left transition"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {task.completed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-300/85 shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-4 h-4 text-white/35 shrink-0 mt-0.5" />
                    )}
                    <span
                      className={`text-sm font-light leading-snug ${
                        task.completed ? 'text-white/38 line-through' : 'text-white/92'
                      }`}
                    >
                      {task.title}
                    </span>
                  </div>
                  {task.dueLabel && (
                    <span className="text-[11px] font-light text-white/40 shrink-0">
                      {task.dueLabel}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
        )}

        {/* TAB 4: BRIEFS */}
        {activeTab === 'briefs' && (
          <div className="space-y-3.5">
            {snapshot.docs.length === 0 ? (
              <p className="text-sm font-light text-white/45 py-4">No Drive briefs indexed.</p>
            ) : (
              snapshot.docs.map((doc) => (
                <div
                  key={doc.id}
                  className="rounded-2xl bg-white/[0.03] px-4 py-3.5 space-y-1.5"
                >
                  <div className="text-[10px] font-light tracking-wider uppercase text-white/38">
                    {doc.updatedLabel}
                  </div>
                  <div className="text-base font-light text-white/95">{doc.title}</div>
                  <p className="text-xs font-light text-white/62 leading-relaxed">{doc.summary}</p>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Bottom Cursor-Only Natural Language Orchestration Input */}
      <div className="shrink-0 pt-3 space-y-2.5">
        <div className="flex items-center gap-3">
          <input
            type="text"
            value={draftPrompt}
            onChange={(e) => setDraftPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                void handleSubmitCommand();
              }
            }}
            placeholder="Command Calendar, Gmail, Tasks, or Drive..."
            className="flex-1 bg-transparent outline-none caret-white text-sm font-light text-white placeholder:text-white/30 py-1.5"
          />
          <button
            type="button"
            disabled={!draftPrompt.trim() || isSyncing}
            onClick={() => void handleSubmitCommand()}
            aria-label="Run workspace command"
            className="p-2 text-white/85 hover:text-sky-200 disabled:text-white/20 transition"
          >
            <ArrowUp className="w-4 h-4 stroke-[2]" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={isSyncing}
            onClick={() =>
              void handleSubmitCommand(
                'Move my 3pm review to tomorrow at 4pm, draft an email to Sofia with the update, and add prepare deck to my tasks'
              )
            }
            className="text-[11px] font-light text-white/40 hover:text-sky-200/90 text-left truncate transition disabled:opacity-40"
          >
            Try: “Move 3pm review to tomorrow 4pm, draft email to Sofia, add prepare deck”
          </button>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 py-1 text-xs font-light tracking-widest uppercase text-white/45 hover:text-white/90 transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
