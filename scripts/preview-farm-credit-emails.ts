import { loadEnvConfig } from '@next/env'
import { mkdir, writeFile } from 'node:fs/promises'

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
    const name = escapeHtml(order.customer_name.split(' ')[0])
    const subject = `En gave fra gården: ${nok(gift)} i rabatt på boksen din`
    const html = `<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f3efe6;color:#292b24;font-family:Arial,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:28px 16px"><table role="presentation" width="600" style="max-width:600px;width:100%;background:#fffdf8" cellspacing="0" cellpadding="0">
<tr><td style="padding:26px 30px;background:#292b24;color:#faf6ed;font-size:14px;letter-spacing:2px">TINGLUM GÅRD</td></tr>
<tr><td style="padding:30px;font-size:16px;line-height:1.7">
<p style="margin-top:0">Hei ${name},</p>
<h1 style="font-size:27px;line-height:1.2;margin:0 0 20px">Du har fått ${nok(gift)} i rabatt fra gården</h1>
<p>Vi har gitt deg én vennebonus i gave på bestilling ${escapeHtml(order.order_number)}. Den er verdt <strong>${nok(gift)}</strong> og er allerede trukket fra restbeløpet ditt. Du trenger ikke gjøre noe for å få rabatten.</p>
<table role="presentation" width="100%" style="background:#f3efe6;padding:16px;font-size:15px;line-height:1.9"><tr><td>Bokspris før bonus</td><td align="right">${nok(Number(order.box_price_nok))}</td></tr><tr><td>Forskudd betalt</td><td align="right">${nok(Number(order.deposit_amount))}</td></tr><tr><td>Gave fra gården</td><td align="right">−${nok(gift)}</td></tr><tr><td><strong>Rest på selve boksen</strong></td><td align="right"><strong>${nok(boxRemainder)}</strong></td></tr></table>
<h2 style="font-size:23px;line-height:1.3;margin:28px 0 12px">Fire venner til kan dekke resten av boksen</h2>
<p>Gaven fra oss teller som den første av fem vennebonuser. Del lenken din med venner. Når <strong>fire nye kunder bestiller hver sin ordinære boks via lenken og betaler forskuddet</strong>, får du ${nok(gift)} i bonus per venn. Til sammen dekker det de siste <strong>${nok(boxRemainder)}</strong> på selve boksen din.</p>
<p>Vennene dine får <strong>15 % rabatt</strong> på boksen sin via lenken. Minikasse teller ikke med i vennebonusen.</p>
<p style="margin:25px 0"><a href="${escapeHtml(links.hub)}" style="display:inline-block;padding:15px 22px;background:#b53e2d;color:#ffffff;text-decoration:none;font-weight:bold">Del lenken med venner</a></p>
<p style="font-size:14px;overflow-wrap:anywhere">Din personlige lenke:<br><a href="${escapeHtml(links.url)}" style="color:#943124">${escapeHtml(links.url)}</a></p>
<p style="font-size:13px;color:#626257">${delivery > 0 ? `Transport på ${nok(delivery)} kommer i tillegg.` : 'Eventuell transport og tillegg dekkes ikke av vennebonusen.'}</p>
<p>Har du spørsmål, er det bare å svare på denne e-posten.</p><p style="margin-bottom:0">Hilsen Kenneth<br>Tinglum Gård</p>
</td></tr></table></td></tr></table></body></html>`
    await writeFile(`email-drafts/${order.order_number}-farm-credit.html`, html)
    console.log(JSON.stringify({ draft: order.order_number, subject, gift, boxRemainder, delivery }))
    if (process.argv.includes('--test')) {
      const result = await dispatchEmail({ to: 'post@tinglum.com', subject: `[TEST ${order.order_number}] ${subject}`, html,
        classification: 'system', sourcePath: 'manual.farm-credit-preview',
        idempotency: { source: 'manual.farm-credit-preview', entity: 'order', id: order.id, template: 'farm-credit-v1' },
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
