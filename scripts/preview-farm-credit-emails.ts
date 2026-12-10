import { loadEnvConfig } from '@next/env'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const nok = (value: number) => `${Number(value).toLocaleString('nb-NO')} kr`

async function main() {
  loadEnvConfig(process.cwd())
  const { supabaseAdmin } = await import('../lib/supabase/server')
  const { dispatchEmail } = await import('../lib/email/dispatch')
  const { pigShareLinks } = await import('../lib/pig-campaign')
  const { data: orders, error } = await supabaseAdmin.from('orders')
    .select('id,order_number,customer_name,box_price_nok,deposit_amount,remainder_amount,referral_credit_applied_nok,bonus_friend_slots,referral_codes(code,is_active)')
    .in('order_number', ['TL9477B', 'TLA5297'])
  if (error) throw error
  if (orders?.length !== 2) throw new Error('Both orders are required')
  await mkdir('email-drafts', { recursive: true })
  for (const order of orders) {
    if (order.bonus_friend_slots !== 1) throw new Error(`${order.order_number}: expected one farm bonus`)
    const code = order.referral_codes.find((r: any) => r.is_active)?.code
    if (!code) throw new Error('Personal share code missing')
    const links = pigShareLinks(code)
    const gift = Math.round(Number(order.box_price_nok) * 0.1)
    const boxRemainder = Number(order.box_price_nok) - Number(order.deposit_amount) - Number(order.referral_credit_applied_nok)
    const delivery = Number(order.remainder_amount) - boxRemainder
    if (gift * 4 !== boxRemainder) throw new Error('Four friends must cover the box balance exactly')
    const name = order.customer_name.split(' ')[0]
    const subject = `En gave fra gården: ${nok(gift)} i rabatt på boksen din`
    const template = await readFile('content/email/pig-farm-credit.html', 'utf8')
    const variables: Record<string, string> = {
      name, order_number: order.order_number, gift: nok(gift),
      box_price: nok(Number(order.box_price_nok)), deposit: nok(Number(order.deposit_amount)),
      box_remainder: nok(boxRemainder), share_hub: links.hub, share_url: links.url,
      delivery_note: delivery > 0 ? `Transport på ${nok(delivery)} kommer i tillegg.` : 'Eventuell transport og tillegg dekkes ikke av vennebonusen.',
    }
    const html = template.replace(/\{\{(\w+)\}\}/g, (_match, key) => {
      if (!(key in variables)) throw new Error(`Missing email variable: ${key}`)
      return escapeHtml(variables[key])
    })
    await writeFile(`email-drafts/${order.order_number}-farm-credit.html`, html)
    console.log(JSON.stringify({ draft: order.order_number, subject, gift, boxRemainder, delivery }))
    if (process.argv.includes('--test')) {
      const result = await dispatchEmail({ to: 'post@tinglum.com', subject: `[TEST NYTT DESIGN ${order.order_number}] ${subject}`, html,
        classification: 'system', sourcePath: 'manual.farm-credit-preview',
        idempotency: { source: 'manual.farm-credit-preview', entity: 'order', id: order.id, template: 'farm-credit-v2' },
        sendImmediately: true })
      if (!result.success) throw new Error(result.error || 'Test email failed')
      const { data: receipt, error: receiptError } = await supabaseAdmin.from('email_dispatch_queue')
        .select('to_email,status,provider_message_id').eq('id', result.queueId!).single()
      if (receiptError) throw receiptError
      if (receipt.status !== 'sent') throw new Error('Test email is not sent')
      console.log(JSON.stringify({ order: order.order_number, receipt }))
    }
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
