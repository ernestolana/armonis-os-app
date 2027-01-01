import type { WorkspaceStateSnapshot } from './types.js';

export const WORKSPACE_TWIN_STORAGE_KEY = 'armonia_workspace_twin_v1';

function buildRelativeIso(dayOffset: number, hour: number, minute = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

/**
 * Generates the seeded Zero-Login Personal Digital Twin snapshot for Armonía OS
 * with realistic today/tomorrow calendar meetings, inbox threads, tasks, and Drive briefs.
 */
export function createDefaultWorkspaceSnapshot(): WorkspaceStateSnapshot {
  const now = Date.now();
  return {
    mode: 'twin',
    events: [
      {
        id: 'evt-design-sync',
        title: 'Armonía Spatial UX Sync',
        startIso: buildRelativeIso(0, 11, 0),
        endIso: buildRelativeIso(0, 11, 45),
        location: 'Google Meet · Studio Room A',
        attendees: ['Sofia Reyes', 'Carlos Vega'],
      },
      {
        id: 'evt-3pm-review',
        title: 'Q3 Product Architecture Review',
        startIso: buildRelativeIso(0, 15, 0),
        endIso: buildRelativeIso(0, 16, 0),
        location: 'Conference Bridge · Meet',
        attendees: ['Sofia Reyes', 'Elena Park', 'Mateo Cruz'],
      },
      {
        id: 'evt-tomorrow-partner',
        title: 'Andes Hardware Partner Briefing',
        startIso: buildRelativeIso(1, 10, 30),
        endIso: buildRelativeIso(1, 11, 30),
        location: 'Quito Hub · Floor 4',
        attendees: ['Carlos Vega', 'Lucas Herrera'],
      },
    ],
    emails: [
      {
        id: 'mail-sofia-review',
        from: 'Sofia Reyes <sofia@armonia.design>',
        to: 'me',
        subject: 'Slides & latency notes for 3pm review',
        snippet:
          'Uploaded the updated voice-latency benchmarks. Let me know if we need to push the 3pm review to tomorrow.',
        timestamp: now - 42 * 60 * 1000,
      },
      {
        id: 'mail-carlos-flight',
        from: 'Carlos Vega <carlos@armonia.design>',
        to: 'me',
        subject: 'Quito partner briefing agenda + Wi-Fi access',
        snippet:
          'Confirmed the 10:30 AM room tomorrow. Could you share the finalized hardware demo deck before tonight?',
        timestamp: now - 3 * 60 * 60 * 1000,
      },
      {
        id: 'mail-elena-metrics',
        from: 'Elena Park <elena@armonia.design>',
        to: 'me',
        subject: 'Free-Tier Gemini quota verification passed',
        snippet:
          'All 7 models passed end-to-end load tests with zero paid dependencies and sub-200ms Decision routing.',
        timestamp: now - 7 * 60 * 60 * 1000,
      },
    ],
    tasks: [
      {
        id: 'task-review-benchmarks',
        title: 'Verify voice latency telemetry slides',
        dueLabel: 'Today · 2:00 PM',
        completed: false,
      },
      {
        id: 'task-confirm-sofia',
        title: 'Send updated review time to Sofia',
        dueLabel: 'Today',
        completed: false,
      },
      {
        id: 'task-partner-brief',
        title: 'Review Andes hardware prototype specs',
        dueLabel: 'Tomorrow · 9:30 AM',
        completed: false,
      },
      {
        id: 'task-privacy-audit',
        title: 'Confirm on-device PII shield test coverage',
        dueLabel: 'Completed',
        completed: true,
      },
    ],
    docs: [
      {
        id: 'doc-architecture-brief',
        title: 'Armonía OS Kernel v2 Architecture Brief',
        summary:
          'Outlines zero-border minimalist UX, Decision 2 pre-routing, on-device PII tokenization, and Python quantitative utilities across the Free-Tier Gemini stack.',
        updatedLabel: 'Updated 2h ago · Google Docs',
      },
      {
        id: 'doc-q3-roadmap',
        title: 'Q3 Spatial & Workspace Fabric Roadmap',
        summary:
          'Tracks dual-mode Digital Twin & live Google OAuth 2.0 orchestration, asynchronous cloud research daemons, and installable PWA Share Target workflows.',
        updatedLabel: 'Updated yesterday · Google Drive',
      },
    ],
  };
}
