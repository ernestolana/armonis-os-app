import type {
  MemoryVaultItem,
  OSInterpretationResult,
  OSNavigationDirective,
  OSSettingKey,
  OSSettingsState,
} from '../../shared/types';

function parseOfflineBoolean(lower: string): boolean | undefined {
  if (/\b(turn off|switch off|disable|hide|stop|deactivate|exit|remove|off)\b/.test(lower)) {
    return false;
  }
  if (/\b(turn on|switch on|enable|show|activate|display|start|on)\b/.test(lower)) {
    return true;
  }
  return undefined;
}

function makeOfflineSetting(
  setting: OSSettingKey,
  extra: { numericValue?: number; stringValue?: string; booleanValue?: boolean } = {}
): OSInterpretationResult {
  return {
    intentType: 'ephemeral_setting',
    spokenReply: '',
    decisionRoute: 'offline-local-kernel:ephemeral_setting',
    decisionConfidence: 1,
    settingChange: {
      setting,
      ...extra,
    },
  };
}

function makeOfflineNav(osNavigation: OSNavigationDirective): OSInterpretationResult {
  return {
    intentType: 'os_navigation',
    spokenReply: '',
    decisionRoute: `offline-local-kernel:os_navigation->${osNavigation.action}`,
    decisionConfidence: 1,
    osNavigation,
  };
}

/**
 * Deterministic sub-15ms client-side fallback kernel invoked when the device is offline
 * or the cloud server is temporarily unreachable. Handles device controls, OS navigation,
 * and local Personal Memory Vault keyword lookups/saves without network access.
 */
export function resolveOfflineCommand(
  utterance: string,
  settings: OSSettingsState,
  memoryVault: MemoryVaultItem[]
): OSInterpretationResult | null {
  const cleaned = utterance.replace(/^\s*(armon[ií]a[,:\s]*)/i, '').replace(/[.!?]+$/g, '').trim();
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();

  // 1. OS Navigation
  if (/\b(running\s+actions?|running\s+tasks?|active\s+tasks?|task\s+switcher)\b/.test(lower)) {
    return makeOfflineNav({ action: 'show_running_actions' });
  }
  if (/^(?:close|end|stop|clear)\s+(?:all|everything)\b/.test(lower)) {
    return makeOfflineNav({ action: 'clear_all_tasks' });
  }
  if (/^(?:show(?:\s+me)?|open|view)\s+(?:my\s+)?memory(?:\s+vault)?$/i.test(cleaned)) {
    return makeOfflineNav({ action: 'open_memory_vault' });
  }
  if (/^(?:show(?:\s+me)?|open|view)\s+(?:the\s+)?(?:kernel\s+)?telemetry$/i.test(cleaned)) {
    return makeOfflineNav({ action: 'open_telemetry' });
  }
  if (/^(?:show(?:\s+me)?|open)\s+(?:the\s+)?categories$/i.test(cleaned)) {
    return makeOfflineNav({ action: 'open_categories' });
  }
  if (/^(?:background|minimize|hide(?:\s+this)?)$/i.test(cleaned)) {
    return makeOfflineNav({ action: 'minimize_to_background' });
  }
  if (/^(?:go\s+home|home\s+screen|launcher)$/i.test(cleaned)) {
    return makeOfflineNav({ action: 'go_home' });
  }
  if (/^(?:go\s+back|back)$/i.test(cleaned)) {
    return makeOfflineNav({ action: 'go_back' });
  }
  if (
    /^(?:exit|quit|close|stop|end|dismiss)(?:\s+(?:this|current|map|ride|video|camera|service|task|app))?$/i.test(
      cleaned
    )
  ) {
    return makeOfflineNav({ action: 'exit_current' });
  }

  // 2. Device Settings (instant offline control)
  const explicitBool = parseOfflineBoolean(lower);

  if (/\b(settings?\s*catalog|open\s+settings|show\s+settings)\b/.test(lower)) {
    return makeOfflineSetting('open_settings_catalog');
  }
  if (/\b(reset|restore)\b.*\b(settings?|defaults?)\b/.test(lower)) {
    return makeOfflineSetting('reset_settings');
  }
  if (/\b(eyes[\s-]*free|accessibility\s+narrator|narrator\s+mode)\b/.test(lower)) {
    return makeOfflineSetting('eyes_free_mode', { booleanValue: explicitBool });
  }
  if (/\b(flashlight|torch)\b/.test(lower)) {
    return makeOfflineSetting('flashlight', { booleanValue: explicitBool });
  }
  if (/\b(airplane|flight)\s*mode\b/.test(lower)) {
    return makeOfflineSetting('airplane_mode', { booleanValue: explicitBool });
  }
  if (/\b(battery\s*saver|low\s*power)\b/.test(lower)) {
    return makeOfflineSetting('battery_saver', { booleanValue: explicitBool });
  }
  if (/\b(battery|charge\s+level|state\s+of\s+charge)\b/.test(lower)) {
    if (/\b(home\s*screen|show|hide|badge|percentage)\b/.test(lower) && !/\b(check|what|how\s+much)\b/.test(lower)) {
      return makeOfflineSetting('show_battery_on_home', { booleanValue: explicitBool });
    }
    return makeOfflineSetting('check_battery');
  }
  if (/\b(night\s*shift|blue\s*light|warm\s*screen)\b/.test(lower)) {
    return makeOfflineSetting('night_shift', { booleanValue: explicitBool });
  }
  if (/\b(do\s+not\s+disturb|dnd|silent\s+mode)\b/.test(lower)) {
    return makeOfflineSetting('dnd', { booleanValue: explicitBool });
  }
  if (/\b(12[\s-]*hour|24[\s-]*hour|clock\s*format)\b/.test(lower)) {
    const fmt = /\b12\b/.test(lower) ? '12h' : /\b24\b/.test(lower) ? '24h' : undefined;
    return makeOfflineSetting('clock_format', { stringValue: fmt });
  }
  if (/\b(volume|mute|unmute|louder|quieter)\b/.test(lower)) {
    if (lower.includes('unmute')) return makeOfflineSetting('mute', { booleanValue: false });
    if (/\bmute\b/.test(lower)) return makeOfflineSetting('mute', { booleanValue: true });
    const match = lower.match(/(\d{1,3})/);
    if (match) {
      return makeOfflineSetting('volume', { numericValue: Math.min(100, Math.max(0, Number(match[1]))) });
    }
    if (/\b(up|louder|higher)\b/.test(lower)) {
      return makeOfflineSetting('volume', { numericValue: Math.min(100, settings.volume + 15) });
    }
    if (/\b(down|quieter|lower)\b/.test(lower)) {
      return makeOfflineSetting('volume', { numericValue: Math.max(0, settings.volume - 15) });
    }
  }
  if (/\b(brightness|brighter|dim|dimmer)\b/.test(lower)) {
    const match = lower.match(/(\d{1,3})/);
    const val = match
      ? Math.min(100, Math.max(20, Number(match[1])))
      : /\b(dim|dimmer|down|lower)\b/.test(lower)
        ? Math.max(20, settings.brightness - 20)
        : Math.min(100, settings.brightness + 20);
    return makeOfflineSetting('brightness', { numericValue: val });
  }
  if (/\b(light\s+(?:theme|mode)|day\s+mode|daylight|white\s+(?:background|canvas|theme))\b/.test(lower)) {
    return makeOfflineSetting('background_color', { stringValue: '#f4f3ef' });
  }
  if (/\b(dark\s+(?:theme|mode)|night\s+mode|obsidian(?:\s+(?:background|canvas|theme))?)\b/.test(lower)) {
    return makeOfflineSetting('background_color', { stringValue: '#0b0e18' });
  }

  // 3. Local Memory Vault Save
  const saveMatch = cleaned.match(
    /^(?:please\s+)?(?:remember(?:\s+that)?|save\s+(?:this\s+)?to\s+(?:my\s+)?memory(?:\s+vault)?(?:\s*:|\s+that)?)\s+(.+)$/i
  );
  if (saveMatch) {
    const body = saveMatch[1].trim();
    if (body.length >= 2) {
      const title = body.split(/\s+/).slice(0, 5).join(' ');
      return {
        intentType: 'memory_vault',
        spokenReply: '',
        decisionRoute: 'offline-local-kernel:memory_save',
        decisionConfidence: 1,
        memoryAction: { operation: 'save', title, content: body },
      };
    }
  }

  // 4. Local Memory Vault Keyword Lookup
  if (memoryVault.length > 0) {
    const stopWords = new Set(['what', 'is', 'my', 'the', 'in', 'from', 'memory', 'vault', 'for', 'of', 'to', 'a']);
    const tokens = lower
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !stopWords.has(t));

    if (tokens.length > 0) {
      let bestItem: MemoryVaultItem | null = null;
      let bestScore = 0;
      for (const item of memoryVault) {
        const hay = `${item.title} ${item.content}`.toLowerCase();
        let hits = 0;
        for (const tok of tokens) {
          if (hay.includes(tok)) hits++;
        }
        if (hits > bestScore) {
          bestScore = hits;
          bestItem = item;
        }
      }
      if (bestItem && bestScore >= 1) {
        return {
          intentType: 'grounded_response',
          spokenReply: bestItem.content,
          decisionRoute: 'offline-local-kernel:memory_lookup',
          decisionConfidence: 1,
          groundedResponse: {
            kind: 'search',
            title: bestItem.title,
            summary: bestItem.content,
            fallbackNotice: 'Answered locally from Personal Memory Vault (Offline Kernel).',
          },
        };
      }
    }
  }

  return null;
}
