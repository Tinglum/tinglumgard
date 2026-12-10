export const PIG_ATTRIBUTION_COOKIE = 'tg_pig_attribution';
export const PIG_ATTRIBUTION_MAX_AGE = 30 * 24 * 60 * 60;
export const PIG_ATTRIBUTION_KEYS = ['utm_source', 'utm_medium', 'utm_campaign'] as const;

export type PigAttribution = {
  utm_source: string;
  utm_medium?: string;
  utm_campaign?: string;
  captured_at: string;
};

// Attribution is analytics only. It never authorizes discounts or referral credit.
export function normalizePigAttribution(value: unknown, now = Date.now()): PigAttribution | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const source = typeof input.utm_source === 'string' ? input.utm_source.trim().toLowerCase() : '';
  if (!/^[a-z0-9][a-z0-9_.-]{0,79}$/.test(source)) return null;
  const captured = typeof input.captured_at === 'string' ? Date.parse(input.captured_at) : NaN;
  if (!Number.isFinite(captured) || captured > now + 60_000 || now - captured >= PIG_ATTRIBUTION_MAX_AGE * 1000) return null;
  const result: PigAttribution = { utm_source: source, captured_at: new Date(captured).toISOString() };
  for (const key of ['utm_medium', 'utm_campaign'] as const) {
    const value = input[key];
    if (typeof value === 'string') {
      const text = value.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120);
      if (text) result[key] = text;
    }
  }
  return result;
}

export function parsePigAttributionCookie(value?: string): PigAttribution | null {
  try { return value ? normalizePigAttribution(JSON.parse(decodeURIComponent(value))) : null; }
  catch { return null; }
}

export function readPigAttribution(): PigAttribution | null {
  if (typeof document === 'undefined') return null;
  try {
    const cookie = document.cookie.split(/;\s*/).find(part => part.startsWith(`${PIG_ATTRIBUTION_COOKIE}=`));
    return parsePigAttributionCookie(cookie?.slice(PIG_ATTRIBUTION_COOKIE.length + 1));
  } catch { return null; }
}

export function rememberPigAttribution(search: string): PigAttribution | null {
  const params = new URLSearchParams(search);
  if (!params.get('utm_source')?.trim()) return readPigAttribution();
  const attribution = normalizePigAttribution({
    utm_source: params.get('utm_source'), utm_medium: params.get('utm_medium'),
    utm_campaign: params.get('utm_campaign'), captured_at: new Date().toISOString(),
  });
  if (!attribution) return readPigAttribution();
  const saved = readPigAttribution();
  if (saved && PIG_ATTRIBUTION_KEYS.every(key => saved[key] === attribution[key])) return saved;
  try {
    document.cookie = `${PIG_ATTRIBUTION_COOKIE}=${encodeURIComponent(JSON.stringify(attribution))}; Path=/; Max-Age=${PIG_ATTRIBUTION_MAX_AGE}; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
  } catch { /* The current URL can still carry the source when cookies are blocked. */ }
  return attribution;
}

export function pigSourceLabel(source: string): string {
  if (source === 'fb_christina') return 'Christina';
  if (source === 'fb_torunn') return 'Torunn';
  return source;
}
