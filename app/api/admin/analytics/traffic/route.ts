export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { supabaseAdmin } from '@/lib/supabase/server';

interface VisitRow {
  created_at: string;
  page: string;
  metadata: {
    source?: string;
    referrer?: string | null;
    referrerHost?: string | null;
    utm_source?: string | null;
    utm_medium?: string | null;
    utm_campaign?: string | null;
    rebate?: string | null;
    ref?: string | null;
    visitorId?: string | null;
  } | null;
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session?.isAdmin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const days = Math.max(1, Math.min(365, parseInt(searchParams.get('days') ?? '7', 10) || 7));
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await supabaseAdmin
    .from('page_events')
    .select('created_at, page, metadata')
    .eq('event_type', 'site_visit')
    .gte('created_at', cutoff)
    .order('created_at', { ascending: false })
    .limit(5000);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = (data || []) as VisitRow[];
  const allVisitors = new Set<string>();
  const sourceMap = new Map<string, { visits: number; visitors: Set<string> }>();
  const hostMap = new Map<string, number>();
  const pageMap = new Map<string, number>();
  const codeMap = new Map<string, number>();

  for (const row of rows) {
    const meta = row.metadata || {};
    const source = String(meta.source || 'direct');
    const visitorId = meta.visitorId || `${row.created_at}`;
    allVisitors.add(visitorId);

    const srcEntry = sourceMap.get(source) || { visits: 0, visitors: new Set<string>() };
    srcEntry.visits += 1;
    srcEntry.visitors.add(visitorId);
    sourceMap.set(source, srcEntry);

    if (meta.referrerHost) {
      hostMap.set(meta.referrerHost, (hostMap.get(meta.referrerHost) || 0) + 1);
    }

    const landing = row.page || '/';
    pageMap.set(landing, (pageMap.get(landing) || 0) + 1);

    if (meta.rebate) {
      const k = `rebate:${meta.rebate}`;
      codeMap.set(k, (codeMap.get(k) || 0) + 1);
    }
    if (meta.ref) {
      const k = `ref:${meta.ref}`;
      codeMap.set(k, (codeMap.get(k) || 0) + 1);
    }
  }

  const bySource = Array.from(sourceMap.entries())
    .map(([source, info]) => ({
      source,
      visits: info.visits,
      uniqueVisitors: info.visitors.size,
    }))
    .sort((a, b) => b.visits - a.visits);

  const byReferrerHost = Array.from(hostMap.entries())
    .map(([host, visits]) => ({ host, visits }))
    .sort((a, b) => b.visits - a.visits);

  const byLandingPage = Array.from(pageMap.entries())
    .map(([page, visits]) => ({ page, visits }))
    .sort((a, b) => b.visits - a.visits)
    .slice(0, 20);

  const byCode = Array.from(codeMap.entries())
    .map(([code, visits]) => ({ code, visits }))
    .sort((a, b) => b.visits - a.visits);

  const recentVisits = rows.slice(0, 30).map((row) => ({
    at: row.created_at,
    page: row.page,
    source: row.metadata?.source || 'direct',
    referrer: row.metadata?.referrer || null,
    rebate: row.metadata?.rebate || null,
    ref: row.metadata?.ref || null,
    utm_campaign: row.metadata?.utm_campaign || null,
  }));

  return NextResponse.json({
    days,
    totalVisits: rows.length,
    uniqueVisitors: allVisitors.size,
    bySource,
    byReferrerHost,
    byCode,
    byLandingPage,
    recentVisits,
  });
}
