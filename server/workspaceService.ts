import type {
  WorkspaceDocBrief,
  WorkspaceEmail,
  WorkspaceEvent,
  WorkspaceMutationAction,
  WorkspaceOrchestrationResponse,
  WorkspaceStateSnapshot,
  WorkspaceTaskItem,
} from '../shared/types.js';
import { createDefaultWorkspaceSnapshot } from '../shared/workspaceSeed.js';
import {
  FREE_TIER_MODELS,
  createInteractionWithTimeout,
  getV1Client,
} from './geminiService.js';

export { createDefaultWorkspaceSnapshot };

const WORKSPACE_PLAN_SCHEMA = {
  type: 'object',
  properties: {
    spokenSummary: {
      type: 'string',
      description:
        'Concise 1-3 sentence plain-language summary of what was inspected or updated across Calendar, Gmail, Tasks, and Drive.',
    },
    actions: {
      type: 'array',
      maxItems: 4,
      items: {
        type: 'object',
        properties: {
          kind: {
            type: 'string',
            enum: [
              'reschedule_event',
              'create_event',
              'draft_email',
              'send_email',
              'add_task',
              'complete_task',
            ],
          },
          summary: {
            type: 'string',
            description: 'Short human-readable summary of this mutation step.',
          },
          targetId: {
            type: 'string',
            description:
              'Existing event id (for reschedule_event) or task id (for complete_task) from the current snapshot.',
          },
          title: {
            type: 'string',
            description: 'Event title or task title.',
          },
          startIso: {
            type: 'string',
            description: 'ISO-8601 timestamp for event start.',
          },
          endIso: {
            type: 'string',
            description: 'ISO-8601 timestamp for event end.',
          },
          recipient: {
            type: 'string',
            description: 'Recipient name or email address for draft_email or send_email.',
          },
          subject: {
            type: 'string',
            description: 'Email subject line.',
          },
          body: {
            type: 'string',
            description: 'Concise email body.',
          },
          dueLabel: {
            type: 'string',
            description: 'Short due label for add_task (e.g. Today, Tomorrow · 3:00 PM).',
          },
        },
        required: ['kind', 'summary'],
      },
    },
  },
  required: ['spokenSummary', 'actions'],
};

const VALID_BEARER_TOKEN_RE = /^[A-Za-z0-9._~+/=-]{16,4096}$/;

function sanitizeAccessToken(token?: string): string | undefined {
  if (typeof token !== 'string') return undefined;
  const trimmed = token.trim();
  if (!trimmed || !VALID_BEARER_TOKEN_RE.test(trimmed)) return undefined;
  return trimmed;
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function encodeBase64Url(input: string): string {
  return Buffer.from(input, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function fetchGoogleJson<T>(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7500);
  try {
    const resp = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers || {}),
      },
    });
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveGoogleSnapshot(
  baseSnapshot: WorkspaceStateSnapshot,
  accessToken: string
): Promise<WorkspaceStateSnapshot> {
  const nowIso = new Date().toISOString();

  const [userInfo, calendarData, gmailList, tasksData, driveData] = await Promise.all([
    fetchGoogleJson<{ email?: string }>(
      'https://www.googleapis.com/oauth2/v2/userinfo',
      accessToken
    ),
    fetchGoogleJson<{
      items?: Array<{
        id?: string;
        summary?: string;
        location?: string;
        start?: { dateTime?: string; date?: string };
        end?: { dateTime?: string; date?: string };
        attendees?: Array<{ displayName?: string; email?: string }>;
      }>;
    }>(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(
        nowIso
      )}&singleEvents=true&orderBy=startTime&maxResults=8`,
      accessToken
    ),
    fetchGoogleJson<{ messages?: Array<{ id?: string }> }>(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=5',
      accessToken
    ),
    fetchGoogleJson<{
      items?: Array<{ id?: string; title?: string; due?: string; status?: string }>;
    }>(
      'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?showCompleted=true&maxResults=10',
      accessToken
    ),
    fetchGoogleJson<{
      files?: Array<{
        id?: string;
        name?: string;
        modifiedTime?: string;
        description?: string;
        mimeType?: string;
      }>;
    }>(
      'https://www.googleapis.com/drive/v3/files?pageSize=6&orderBy=modifiedTime%20desc&fields=files(id,name,mimeType,modifiedTime,description)',
      accessToken
    ),
  ]);

  let events: WorkspaceEvent[] = baseSnapshot.events;
  if (calendarData && Array.isArray(calendarData.items)) {
    events = calendarData.items
      .filter((it) => typeof it.id === 'string')
      .map((it) => {
        const startIso = it.start?.dateTime || (it.start?.date ? `${it.start.date}T09:00:00.000Z` : nowIso);
        const endIso = it.end?.dateTime || (it.end?.date ? `${it.end.date}T10:00:00.000Z` : startIso);
        return {
          id: String(it.id),
          title: (it.summary || 'Untitled event').trim(),
          startIso,
          endIso,
          ...(it.location ? { location: it.location.trim() } : {}),
          ...(Array.isArray(it.attendees) && it.attendees.length
            ? {
                attendees: it.attendees
                  .map((a) => (a.displayName || a.email || '').trim())
                  .filter(Boolean)
                  .slice(0, 6),
              }
            : {}),
        };
      });
  }

  let emails: WorkspaceEmail[] = baseSnapshot.emails;
  if (gmailList && Array.isArray(gmailList.messages)) {
    const detailed = await Promise.all(
      gmailList.messages.slice(0, 5).map(async (m) => {
        if (!m.id) return null;
        return fetchGoogleJson<{
          id?: string;
          snippet?: string;
          internalDate?: string;
          payload?: { headers?: Array<{ name?: string; value?: string }> };
        }>(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
            m.id
          )}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject`,
          accessToken
        );
      })
    );
    const parsedEmails: WorkspaceEmail[] = [];
    for (const msg of detailed) {
      if (!msg?.id) continue;
      const headers = msg.payload?.headers || [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value?.trim() || '';
      parsedEmails.push({
        id: msg.id,
        from: getHeader('From') || 'Unknown sender',
        ...(getHeader('To') ? { to: getHeader('To') } : {}),
        subject: getHeader('Subject') || '(No subject)',
        snippet: (msg.snippet || '').trim(),
        timestamp: msg.internalDate ? Number(msg.internalDate) || Date.now() : Date.now(),
      });
    }
    if (parsedEmails.length > 0 || gmailList.messages.length === 0) {
      emails = parsedEmails;
    }
  }

  let tasks: WorkspaceTaskItem[] = baseSnapshot.tasks;
  if (tasksData && Array.isArray(tasksData.items)) {
    tasks = tasksData.items
      .filter((t) => typeof t.id === 'string' && typeof t.title === 'string' && t.title.trim())
      .map((t) => ({
        id: String(t.id),
        title: String(t.title).trim(),
        dueLabel: t.due ? new Date(t.due).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : undefined,
        completed: t.status === 'completed',
      }));
  }

  let docs: WorkspaceDocBrief[] = baseSnapshot.docs;
  if (driveData && Array.isArray(driveData.files)) {
    docs = driveData.files
      .filter((f) => typeof f.id === 'string' && typeof f.name === 'string')
      .map((f) => ({
        id: String(f.id),
        title: String(f.name).trim(),
        summary: (f.description || 'Live Google Drive document synced for context.').trim(),
        updatedLabel: f.modifiedTime
          ? `Updated ${new Date(f.modifiedTime).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
            })}`
          : 'Google Drive',
      }));
  }

  return {
    mode: 'google_oauth',
    connectedEmail: userInfo?.email || baseSnapshot.connectedEmail,
    events,
    emails,
    tasks,
    docs,
  };
}

function normalizeIsoPair(
  startIso?: string,
  endIso?: string,
  fallbackDurationMs = 60 * 60 * 1000
): { startIso: string; endIso: string } {
  const parsedStart = startIso ? Date.parse(startIso) : NaN;
  const startMs = Number.isFinite(parsedStart) ? parsedStart : Date.now() + 60 * 60 * 1000;
  const parsedEnd = endIso ? Date.parse(endIso) : NaN;
  const endMs =
    Number.isFinite(parsedEnd) && parsedEnd > startMs ? parsedEnd : startMs + fallbackDurationMs;
  return {
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
  };
}

async function applyLiveGoogleMutation(
  action: WorkspaceMutationAction,
  accessToken: string,
  snapshot: WorkspaceStateSnapshot
): Promise<string | undefined> {
  if (action.kind === 'reschedule_event' && action.targetId) {
    const existing = snapshot.events.find((e) => e.id === action.targetId);
    const { startIso, endIso } = normalizeIsoPair(
      action.startIso || existing?.startIso,
      action.endIso || existing?.endIso
    );
    await fetchGoogleJson(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
        action.targetId
      )}`,
      accessToken,
      {
        method: 'PATCH',
        body: JSON.stringify({
          ...(action.title ? { summary: action.title } : {}),
          start: { dateTime: startIso },
          end: { dateTime: endIso },
        }),
      }
    );
    return action.targetId;
  }

  if (action.kind === 'create_event') {
    const { startIso, endIso } = normalizeIsoPair(action.startIso, action.endIso);
    const created = await fetchGoogleJson<{ id?: string }>(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events',
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          summary: action.title || 'Scheduled Meeting',
          start: { dateTime: startIso },
          end: { dateTime: endIso },
        }),
      }
    );
    return created?.id;
  }

  if (action.kind === 'draft_email' || action.kind === 'send_email') {
    // Always use Gmail drafts.create for live OAuth safety so emails are staged cleanly in Drafts
    const toHeader = sanitizeHeaderValue(action.recipient || 'colleague@example.com');
    const subjectHeader = sanitizeHeaderValue(action.subject || 'Schedule Update');
    const bodyText = (action.body || action.summary || '').trim();
    const mime = `To: ${toHeader}\r\nSubject: ${subjectHeader}\r\nContent-Type: text/plain; charset="UTF-8"\r\n\r\n${bodyText}`;
    const created = await fetchGoogleJson<{ id?: string }>(
      'https://gmail.googleapis.com/gmail/v1/users/me/drafts',
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          message: { raw: encodeBase64Url(mime) },
        }),
      }
    );
    return created?.id;
  }

  if (action.kind === 'add_task') {
    const created = await fetchGoogleJson<{ id?: string }>(
      'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks',
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          title: action.title || action.summary,
          status: 'needsAction',
        }),
      }
    );
    return created?.id;
  }

  if (action.kind === 'complete_task' && action.targetId) {
    await fetchGoogleJson(
      `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks/${encodeURIComponent(
        action.targetId
      )}`,
      accessToken,
      {
        method: 'PATCH',
        body: JSON.stringify({ status: 'completed' }),
      }
    );
    return action.targetId;
  }

  return undefined;
}

function applyMutationToSnapshot(
  snapshot: WorkspaceStateSnapshot,
  action: WorkspaceMutationAction,
  remoteId?: string
): WorkspaceStateSnapshot {
  const next: WorkspaceStateSnapshot = {
    ...snapshot,
    events: [...snapshot.events],
    emails: [...snapshot.emails],
    tasks: [...snapshot.tasks],
    docs: [...snapshot.docs],
  };

  if (action.kind === 'reschedule_event') {
    const targetIdx = next.events.findIndex(
      (ev) =>
        (action.targetId && ev.id === action.targetId) ||
        (action.title && ev.title.toLowerCase().includes(action.title.toLowerCase()))
    );
    if (targetIdx >= 0) {
      const existing = next.events[targetIdx];
      const existingDur = Math.max(
        30 * 60 * 1000,
        Date.parse(existing.endIso) - Date.parse(existing.startIso) || 60 * 60 * 1000
      );
      const { startIso, endIso } = normalizeIsoPair(
        action.startIso || existing.startIso,
        action.endIso,
        existingDur
      );
      next.events[targetIdx] = {
        ...existing,
        title: action.title?.trim() || existing.title,
        startIso,
        endIso,
      };
      next.events.sort((a, b) => Date.parse(a.startIso) - Date.parse(b.startIso));
    }
    return next;
  }

  if (action.kind === 'create_event') {
    const { startIso, endIso } = normalizeIsoPair(action.startIso, action.endIso);
    next.events.push({
      id: remoteId || `evt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: action.title?.trim() || 'New Meeting',
      startIso,
      endIso,
      location: 'Google Meet',
    });
    next.events.sort((a, b) => Date.parse(a.startIso) - Date.parse(b.startIso));
    return next;
  }

  if (action.kind === 'draft_email' || action.kind === 'send_email') {
    const recipient = action.recipient?.trim() || 'Recipient';
    const isLiveDraftOnly = snapshot.mode === 'google_oauth' || action.kind === 'draft_email';
    next.emails.unshift({
      id: remoteId || `mail-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      from: snapshot.connectedEmail || 'me (Armonía Twin)',
      to: recipient,
      subject: action.subject?.trim() || 'Update',
      snippet: (action.body || action.summary).trim(),
      isDraft: isLiveDraftOnly,
      timestamp: Date.now(),
    });
    return next;
  }

  if (action.kind === 'add_task') {
    next.tasks.unshift({
      id: remoteId || `task-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: action.title?.trim() || action.summary,
      dueLabel: action.dueLabel?.trim() || 'Today',
      completed: false,
    });
    return next;
  }

  if (action.kind === 'complete_task') {
    const idx = next.tasks.findIndex(
      (t) =>
        (action.targetId && t.id === action.targetId) ||
        (action.title && t.title.toLowerCase().includes(action.title.toLowerCase()))
    );
    if (idx >= 0) {
      next.tasks[idx] = { ...next.tasks[idx], completed: true, dueLabel: 'Completed' };
    }
    return next;
  }

  return next;
}

export function sanitizeWorkspaceSnapshot(raw: unknown): WorkspaceStateSnapshot {
  const fallback = createDefaultWorkspaceSnapshot();
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Partial<WorkspaceStateSnapshot>;

  const events: WorkspaceEvent[] = Array.isArray(obj.events)
    ? obj.events
        .slice(0, 25)
        .filter((e): e is WorkspaceEvent => Boolean(e && typeof e.id === 'string' && typeof e.title === 'string'))
        .map((e) => ({
          id: e.id.slice(0, 80),
          title: e.title.slice(0, 140),
          startIso: typeof e.startIso === 'string' ? e.startIso : new Date().toISOString(),
          endIso: typeof e.endIso === 'string' ? e.endIso : new Date().toISOString(),
          ...(typeof e.location === 'string' ? { location: e.location.slice(0, 120) } : {}),
          ...(Array.isArray(e.attendees)
            ? { attendees: e.attendees.filter((a): a is string => typeof a === 'string').slice(0, 8) }
            : {}),
        }))
    : fallback.events;

  const emails: WorkspaceEmail[] = Array.isArray(obj.emails)
    ? obj.emails
        .slice(0, 25)
        .filter((m): m is WorkspaceEmail => Boolean(m && typeof m.id === 'string' && typeof m.subject === 'string'))
        .map((m) => ({
          id: m.id.slice(0, 80),
          from: typeof m.from === 'string' ? m.from.slice(0, 120) : 'Unknown',
          ...(typeof m.to === 'string' ? { to: m.to.slice(0, 120) } : {}),
          subject: m.subject.slice(0, 160),
          snippet: typeof m.snippet === 'string' ? m.snippet.slice(0, 400) : '',
          ...(typeof m.isDraft === 'boolean' ? { isDraft: m.isDraft } : {}),
          timestamp: typeof m.timestamp === 'number' && Number.isFinite(m.timestamp) ? m.timestamp : Date.now(),
        }))
    : fallback.emails;

  const tasks: WorkspaceTaskItem[] = Array.isArray(obj.tasks)
    ? obj.tasks
        .slice(0, 30)
        .filter((t): t is WorkspaceTaskItem => Boolean(t && typeof t.id === 'string' && typeof t.title === 'string'))
        .map((t) => ({
          id: t.id.slice(0, 80),
          title: t.title.slice(0, 160),
          ...(typeof t.dueLabel === 'string' ? { dueLabel: t.dueLabel.slice(0, 60) } : {}),
          completed: Boolean(t.completed),
        }))
    : fallback.tasks;

  const docs: WorkspaceDocBrief[] = Array.isArray(obj.docs)
    ? obj.docs
        .slice(0, 20)
        .filter((d): d is WorkspaceDocBrief => Boolean(d && typeof d.id === 'string' && typeof d.title === 'string'))
        .map((d) => ({
          id: d.id.slice(0, 80),
          title: d.title.slice(0, 160),
          summary: typeof d.summary === 'string' ? d.summary.slice(0, 500) : '',
          updatedLabel: typeof d.updatedLabel === 'string' ? d.updatedLabel.slice(0, 60) : 'Google Drive',
        }))
    : fallback.docs;

  return {
    mode: obj.mode === 'google_oauth' ? 'google_oauth' : 'twin',
    ...(typeof obj.connectedEmail === 'string' ? { connectedEmail: obj.connectedEmail.slice(0, 120) } : {}),
    events,
    emails,
    tasks,
    docs,
  };
}

/**
 * Dual-Mode Google Workspace Fabric orchestrator:
 * - Zero-login Digital Twin mode by default (full stateful Calendar/Gmail/Tasks/Drive mutations).
 * - Live Google OAuth 2.0 mode when a request-scoped Bearer token is supplied (never stored beyond request).
 * - Uses Gemini 3.5 Flash-Lite Interactions API with strict JSON Schema to plan 0..4 concrete actions.
 */
export async function orchestrateWorkspaceIntent(params: {
  utterance: string;
  snapshot?: WorkspaceStateSnapshot;
  googleAccessToken?: string;
}): Promise<WorkspaceOrchestrationResponse> {
  const cleanUtterance = params.utterance.trim().slice(0, 800);
  const accessToken = sanitizeAccessToken(params.googleAccessToken);
  const baseSnapshot = sanitizeWorkspaceSnapshot(params.snapshot);

  let workingSnapshot = accessToken
    ? await fetchLiveGoogleSnapshot(baseSnapshot, accessToken)
    : { ...baseSnapshot, mode: 'twin' as const };

  // Pure sync/refresh request (e.g., right after connecting Google Account)
  if (/^__sync_workspace__$/i.test(cleanUtterance)) {
    return {
      spokenSummary:
        workingSnapshot.mode === 'google_oauth'
          ? `Connected to ${workingSnapshot.connectedEmail || 'Google Workspace'}. Synced ${workingSnapshot.events.length} events, ${workingSnapshot.emails.length} messages, and ${workingSnapshot.tasks.length} tasks.`
          : 'Personal Digital Twin workspace ready.',
      appliedMutations: [],
      updatedSnapshot: workingSnapshot,
      model: 'workspace-sync',
    };
  }

  const nowIso = new Date().toISOString();
  const systemInstruction = `You are the Armonía OS Dual-Mode Google Workspace Fabric planner.
Current local/ISO time reference: ${nowIso}.
Workspace mode: ${workingSnapshot.mode}.
Given the user's command and their current Calendar events, Gmail threads, Tasks, and Drive briefs:
1. If the user is only asking a question or briefing (e.g. "What's on my agenda?", "Summarize my inbox", "Brief me on Q3 roadmap"), return actions: [] and answer concisely in spokenSummary.
2. If the user requests 1 to 4 changes across Calendar, Gmail, or Tasks (for example: "Move my 3pm review to tomorrow at 4pm, draft an email to Sofia with the update, and add prepare deck to my tasks"), output exact concrete WorkspaceMutationAction entries in actions[].
3. For reschedule_event or complete_task, ALWAYS set targetId to the exact matching id from the snapshot JSON.
4. For reschedule_event and create_event, ALWAYS output valid ISO-8601 startIso and endIso strings derived accurately from ${nowIso}.
5. Keep spokenSummary calm, direct, and 1-3 sentences.`;

  const ai = getV1Client();
  const interaction = await createInteractionWithTimeout(
    ai,
    {
      model: FREE_TIER_MODELS.primary,
      system_instruction: systemInstruction,
      input: `Current Workspace Snapshot:\n${JSON.stringify({
        events: workingSnapshot.events,
        emails: workingSnapshot.emails,
        tasks: workingSnapshot.tasks,
        docs: workingSnapshot.docs,
      })}\n\nUser request: ${cleanUtterance}`,
      response_format: WORKSPACE_PLAN_SCHEMA,
      store: false,
    },
    11000
  );

  let spokenSummary = 'Workspace updated.';
  let plannedActions: WorkspaceMutationAction[] = [];

  try {
    const parsed = JSON.parse((interaction.output_text || '{}').trim()) as {
      spokenSummary?: unknown;
      actions?: unknown;
    };
    if (typeof parsed.spokenSummary === 'string' && parsed.spokenSummary.trim()) {
      spokenSummary = parsed.spokenSummary.trim().slice(0, 500);
    }
    if (Array.isArray(parsed.actions)) {
      const validKinds = new Set<WorkspaceMutationAction['kind']>([
        'reschedule_event',
        'create_event',
        'draft_email',
        'send_email',
        'add_task',
        'complete_task',
      ]);
      plannedActions = parsed.actions
        .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
        .filter((a) => typeof a.kind === 'string' && validKinds.has(a.kind as WorkspaceMutationAction['kind']))
        .slice(0, 4)
        .map((a) => ({
          kind: a.kind as WorkspaceMutationAction['kind'],
          summary: typeof a.summary === 'string' && a.summary.trim() ? a.summary.trim().slice(0, 180) : String(a.kind),
          ...(typeof a.targetId === 'string' && a.targetId.trim() ? { targetId: a.targetId.trim().slice(0, 80) } : {}),
          ...(typeof a.title === 'string' && a.title.trim() ? { title: a.title.trim().slice(0, 140) } : {}),
          ...(typeof a.startIso === 'string' && a.startIso.trim() ? { startIso: a.startIso.trim().slice(0, 48) } : {}),
          ...(typeof a.endIso === 'string' && a.endIso.trim() ? { endIso: a.endIso.trim().slice(0, 48) } : {}),
          ...(typeof a.recipient === 'string' && a.recipient.trim() ? { recipient: a.recipient.trim().slice(0, 120) } : {}),
          ...(typeof a.subject === 'string' && a.subject.trim() ? { subject: a.subject.trim().slice(0, 160) } : {}),
          ...(typeof a.body === 'string' && a.body.trim() ? { body: a.body.trim().slice(0, 600) } : {}),
          ...(typeof a.dueLabel === 'string' && a.dueLabel.trim() ? { dueLabel: a.dueLabel.trim().slice(0, 60) } : {}),
        }));
    }
  } catch {
    spokenSummary = (interaction.output_text || '').trim().slice(0, 400) || 'Workspace ready.';
  }

  for (const action of plannedActions) {
    let remoteId: string | undefined;
    if (accessToken) {
      try {
        remoteId = await applyLiveGoogleMutation(action, accessToken, workingSnapshot);
      } catch {
        // Fall back cleanly to local snapshot update if write scope was not granted
      }
    }
    workingSnapshot = applyMutationToSnapshot(workingSnapshot, action, remoteId);
  }

  return {
    spokenSummary,
    appliedMutations: plannedActions,
    updatedSnapshot: workingSnapshot,
    model: FREE_TIER_MODELS.primary,
  };
}
