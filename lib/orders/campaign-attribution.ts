import { pigSourceLabel } from '@/lib/pig-attribution';

type Order = {
  id: string; order_number: string; customer_name: string | null; status: string;
  campaign_attribution: unknown;
  payments?: { payment_type: string; status: string }[] | null;
};
type Visit = { metadata: { utm_source?: string; visitorId?: string } | null };

export function summarizePigSources(orders: Order[], visits: Visit[]) {
  const sources = new Map<string, { source: string; label: string; visits: number; orders: number; paid: number }>();
  const getSource = (source: string) => {
    if (!sources.has(source)) sources.set(source, { source, label: pigSourceLabel(source), visits: 0, orders: 0, paid: 0 });
    return sources.get(source)!;
  };
  getSource('fb_christina');
  getSource('fb_torunn');
  for (const visit of visits) {
    if (visit.metadata?.utm_source) getSource(visit.metadata.utm_source.toLowerCase()).visits++;
  }
  const attributedOrders = [];
  for (const order of orders) {
    const source = (order.campaign_attribution as { utm_source?: string } | null)?.utm_source;
    if (!source) continue;
    const paid = Boolean(order.payments?.some(p => p.payment_type === 'deposit' && p.status === 'completed'));
    const stats = getSource(source);
    stats.orders++;
    if (paid) stats.paid++;
    attributedOrders.push({ id: order.id, orderNumber: order.order_number, customerName: order.customer_name,
      source, sourceLabel: stats.label, paid, status: order.status });
  }
  return { shared_links: Array.from(sources.values()).sort((a, b) => b.paid - a.paid || b.visits - a.visits), attributed_orders: attributedOrders };
}
