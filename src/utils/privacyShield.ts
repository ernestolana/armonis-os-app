/**
 * On-Device Privacy Shield for Armonía OS.
 * Deterministically tokenizes sensitive PII (payment cards, national IDs/passports,
 * IBAN/account numbers, and explicit secrets/passwords) in-browser before prompts leave
 * the device, and re-hydrates returned strings locally from a volatile in-memory Map.
 *
 * Security guarantee:
 * - Never persists raw PII or mappings to localStorage, IndexedDB, cookies, or any server.
 * - Lives strictly in RAM for the current browser session.
 */

type PrivacyTokenKind = 'CARD' | 'ID' | 'IBAN' | 'SECRET';

const placeholderToOriginal = new Map<string, string>();
const originalToPlaceholder = new Map<string, string>();
const tokenCounters: Record<PrivacyTokenKind, number> = {
  CARD: 0,
  ID: 0,
  IBAN: 0,
  SECRET: 0,
};

const PLACEHOLDER_REGEX = /\[PRIVATE_(?:CARD|ID|IBAN|SECRET)_\d+\]/gi;

function getOrCreatePlaceholder(kind: PrivacyTokenKind, rawValue: string): string {
  const normalizedKey = `${kind}::${rawValue}`;
  const existing = originalToPlaceholder.get(normalizedKey);
  if (existing) {
    return existing;
  }
  tokenCounters[kind] += 1;
  const placeholder = `[PRIVATE_${kind}_${tokenCounters[kind]}]`;
  originalToPlaceholder.set(normalizedKey, placeholder);
  placeholderToOriginal.set(placeholder.toUpperCase(), rawValue);
  return placeholder;
}

export interface PrivacyMaskResult {
  sanitizedText: string;
  maskedCount: number;
}

/**
 * Masks sensitive PII patterns deterministically with reversible session-local placeholders
 * such as [PRIVATE_CARD_1], [PRIVATE_ID_1], [PRIVATE_IBAN_1], or [PRIVATE_SECRET_1].
 */
export function maskSensitiveText(input: string): PrivacyMaskResult {
  if (!input || typeof input !== 'string') {
    return { sanitizedText: input || '', maskedCount: 0 };
  }

  let text = input;
  let maskedCount = 0;

  // 1. Explicit high-entropy secret tokens (API keys, bearer tokens, prefixed secrets)
  text = text.replace(
    /\b(?:sk-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{16,}|gho_[A-Za-z0-9]{16,}|AIza[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{12,}|eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,})\b/g,
    (match) => {
      maskedCount += 1;
      return getOrCreatePlaceholder('SECRET', match);
    }
  );

  // 2. Explicit labeled passwords, passcodes, API keys, Wi-Fi codes, door codes, PINs, tokens
  text = text.replace(
    /(\b(?:password|passwd|pwd|passcode|secret(?:\s+key|\s+token)?|api[-_\s]?key|access[-_\s]?token|auth[-_\s]?token|private[-_\s]?key|wi-?fi\s+(?:password|code)|entry\s+keypad|door\s+code|pin(?:\s+code)?)\s*(?:is|=|:)\s*)(?!\[PRIVATE_)([^\s,;)"']{4,64})/gi,
    (_full, prefix: string, secretVal: string) => {
      const trimmedSecret = secretVal.replace(/[.!?]+$/, '');
      const trailingPunct = secretVal.slice(trimmedSecret.length);
      if (trimmedSecret.length < 4) return `${prefix}${secretVal}`;
      maskedCount += 1;
      return `${prefix}${getOrCreatePlaceholder('SECRET', trimmedSecret)}${trailingPunct}`;
    }
  );

  // 3. International IBAN sequences (e.g., DE89 3704 0044 0532 0130 00)
  text = text.replace(
    /\b[A-Z]{2}\d{2}(?:[\s-]?[A-Z0-9]{4}){2,7}(?:[\s-]?[A-Z0-9]{1,4})?\b/g,
    (match) => {
      const compact = match.replace(/[\s-]/g, '');
      if (compact.length < 15 || compact.length > 34) return match;
      maskedCount += 1;
      return getOrCreatePlaceholder('IBAN', match);
    }
  );

  // 4. Explicitly labeled bank account / routing / IBAN numbers
  text = text.replace(
    /(\b(?:iban|bank\s+account(?:\s+number|\s*#)?|account(?:\s+number|\s*#)|routing(?:\s+number)?)\s*(?:is|=|:|#)?\s*)(?!\[PRIVATE_)([A-Z0-9][A-Z0-9-]{7,26})/gi,
    (_full, prefix: string, acctVal: string) => {
      const digits = acctVal.replace(/\D/g, '');
      if (digits.length < 6) return `${prefix}${acctVal}`;
      maskedCount += 1;
      return `${prefix}${getOrCreatePlaceholder('IBAN', acctVal)}`;
    }
  );

  // 5. Payment card numbers: 13-to-19 digits (with optional spaces or hyphens)
  text = text.replace(/(?<!\d)(?:\d[\s-]?){12,18}\d(?!\d)/g, (match) => {
    const digitsOnly = match.replace(/\D/g, '');
    if (digitsOnly.length < 13 || digitsOnly.length > 19) return match;
    maskedCount += 1;
    return getOrCreatePlaceholder('CARD', match);
  });

  // 6. Explicitly labeled passport, national ID, SSN, cédula, DNI sequences
  text = text.replace(
    /(\b(?:passport(?:\s+(?:number|no\.?|#))?|national\s+id(?:\s+(?:number|no\.?|#))?|id\s+(?:number|no\.?|#)|ssn|social\s+security(?:\s+number)?|c[eé]dula|dni)\s*(?:is|=|:|#)?\s*)(?!\[PRIVATE_)([A-Z0-9][A-Z0-9-]{5,18})/gi,
    (_full, prefix: string, idVal: string) => {
      const trimmedId = idVal.replace(/[.!?]+$/, '');
      const trailingPunct = idVal.slice(trimmedId.length);
      if (trimmedId.length < 6) return `${prefix}${idVal}`;
      maskedCount += 1;
      return `${prefix}${getOrCreatePlaceholder('ID', trimmedId)}${trailingPunct}`;
    }
  );

  // 7. Unlabeled 9-to-13-digit national ID / SSN / passport numeric sequences
  text = text.replace(/(?<!\d)(?:\d{3}-\d{2}-\d{4}|\d{9,13})(?!\d)/g, (match) => {
    const digitsOnly = match.replace(/\D/g, '');
    if (digitsOnly.length < 9 || digitsOnly.length > 13) return match;
    maskedCount += 1;
    return getOrCreatePlaceholder('ID', match);
  });

  return {
    sanitizedText: text,
    maskedCount,
  };
}

/**
 * Restores any session-local privacy placeholders in an inbound response string.
 */
export function rehydrateSensitiveText(output: string): string {
  if (!output || typeof output !== 'string' || placeholderToOriginal.size === 0) {
    return output;
  }
  return output.replace(PLACEHOLDER_REGEX, (token) => {
    return placeholderToOriginal.get(token.toUpperCase()) ?? token;
  });
}

/**
 * Recursively re-hydrates all string leaf fields in an arbitrary JSON-like payload.
 */
export function rehydrateObjectStrings<T>(payload: T): T {
  if (payload === null || payload === undefined || placeholderToOriginal.size === 0) {
    return payload;
  }
  if (typeof payload === 'string') {
    return rehydrateSensitiveText(payload) as unknown as T;
  }
  if (Array.isArray(payload)) {
    return payload.map((item) => rehydrateObjectStrings(item)) as unknown as T;
  }
  if (typeof payload === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
      out[k] = rehydrateObjectStrings(v);
    }
    return out as T;
  }
  return payload;
}

/**
 * Returns the count of distinct PII tokens currently protected in RAM during this session.
 */
export function getSessionProtectedTokenCount(): number {
  return placeholderToOriginal.size;
}
