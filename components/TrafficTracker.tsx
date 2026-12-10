'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { rememberPigAttribution } from '@/lib/pig-attribution';

const SKIP_PREFIXES = ['/admin', '/todotwo', '/quest', '/bnimsp', '/bnitrening'];

const OWN_HOSTS = new Set([
  'tinglumgård.no',
  'www.tinglumgård.no',
  'xn--tinglumgrd-85a.no',
  'www.xn--tinglumgrd-85a.no',
  'tinglumgard.no',
  'www.tinglumgard.no',
  'tinglum.com',
  'www.tinglum.com',
  'localhost',
]);

function extractExternalHost(referrer: string): string | null {
  if (!referrer) return null;
  try {
    const host = new URL(referrer).hostname.toLowerCase();
    if (!host || OWN_HOSTS.has(host) || host.endsWith('.netlify.app')) {
      return null;
    }
    return host;
  } catch {
    return null;
  }
}

function classifySource(params: URLSearchParams, referrerHost: string | null): string {
  const utm = params.get('utm_source')?.trim().toLowerCase();
  if (utm) return utm.slice(0, 60);

  if (params.has('fbclid')) return 'facebook';
  if (params.has('gclid')) return 'google';
  if (params.has('ttclid')) return 'tiktok';

  if (referrerHost) {
    if (/(^|\.)(facebook|fb|messenger)\.(com|me)$/.test(referrerHost)) return 'facebook';
    if (/(^|\.)instagram\.com$/.test(referrerHost)) return 'instagram';
    if (/(^|\.)finn\.no$/.test(referrerHost)) return 'finn';
    if (/(^|\.)google\./.test(referrerHost)) return 'google';
    if (/(^|\.)bing\.com$/.test(referrerHost)) return 'bing';
    if (/(^|\.)duckduckgo\.com$/.test(referrerHost)) return 'duckduckgo';
    if (/(^|\.)vipps\.no$/.test(referrerHost)) return 'vipps';
    if (/(^|\.)linkedin\.com$/.test(referrerHost)) return 'linkedin';
    if (/(^|\.)tiktok\.com$/.test(referrerHost)) return 'tiktok';
    if (/(^|\.)snapchat\.com$/.test(referrerHost)) return 'snapchat';
    if (/(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(referrerHost)) return 'youtube';
    return referrerHost.replace(/^www\./, '').slice(0, 80);
  }

  return 'direct';
}

export function TrafficTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || SKIP_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
      return;
    }

    try {
      const params = new URLSearchParams(window.location.search);
      const attribution = rememberPigAttribution(window.location.search);
      const rawReferrer = (document.referrer || '').slice(0, 500);
      const referrerHost = extractExternalHost(rawReferrer);
      const source = attribution?.utm_source || classifySource(params, referrerHost);
      const utmSource = attribution?.utm_source || null;
      const utmMedium = attribution?.utm_medium || null;
      const utmCampaign = attribution?.utm_campaign || null;
      const rebate = params.get('rebate')?.trim() || null;
      const ref = params.get('ref')?.trim() || null;

      // Record once per session for a given entry source/code, and skip internal navigations after first entry
      const sessionRecordedKey = 'tg_traffic_entry_recorded';
      const signatureKey = `tg_traffic_sig_${source}_${rebate || ''}_${ref || ''}_${utmCampaign || ''}`;
      const hasRecordedEntry = Boolean(sessionStorage.getItem(sessionRecordedKey));
      const isNewExternalAttribution = Boolean(referrerHost || params.get('utm_source') || rebate || ref);

      if (hasRecordedEntry && !isNewExternalAttribution) {
        return;
      }
      if (sessionStorage.getItem(signatureKey)) {
        return;
      }

      sessionStorage.setItem(sessionRecordedKey, '1');
      sessionStorage.setItem(signatureKey, '1');

      let visitorId = localStorage.getItem('pig_visitor_id');
      if (!visitorId) {
        visitorId = Math.random().toString(36).slice(2) + Date.now().toString(36);
        localStorage.setItem('pig_visitor_id', visitorId);
      }

      void fetch('/api/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          eventType: 'site_visit',
          page: pathname,
          metadata: {
            source,
            referrer: referrerHost ? rawReferrer : null,
            referrerHost,
            utm_source: utmSource,
            utm_medium: utmMedium,
            utm_campaign: utmCampaign,
            rebate,
            ref,
            visitorId,
          },
        }),
      }).catch(() => {});
    } catch {
      // ignore storage errors
    }
  }, [pathname]);

  return null;
}
