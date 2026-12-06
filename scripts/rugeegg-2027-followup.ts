import { config } from 'dotenv';
config({ path: '.env.local' });

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PIG_SITE } from '../lib/pig-campaign';

const SOURCE_PATH_PREV = 'pig-christmas-2026-launch';
const SOURCE_PATH_NEW = 'rugeegg-2027-followup';
const SUBJECT = 'Rugeegg for våren 2027 har åpnet på Tinglum Gård';
const PREVIEW_RECIPIENTS = ['kenneth@tinglum.com', 'kenneth.tinglum@gmail.com'];
const OUT_DIR = resolve('.codex-campaign', 'rugeegg-2027');

function firstNameOf(name?: string | null) {
  const first = String(name || '').trim().split(/\s+/)[0] || '';
  if (!first || /^vipps$/i.test(first)) return '';
  return first;
}

function formatListNo(items: string[]) {
  const unique = Array.from(new Set(items.filter(Boolean)));
  if (!unique.length) return '';
  if (unique.length === 1) return unique[0];
  return `${unique.slice(0, -1).join(', ')} og ${unique[unique.length - 1]}`;
}

function escapeHtml(value: string) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildPigReminderBlock(hasPigOrder: boolean, referralCode: string) {
  const pigUrl = `${PIG_SITE}/?rebate=KUNDEJUL15&utm_source=customer_email&utm_medium=email&utm_campaign=rugeegg_2027_open#bokser`;
  const shareUrl = referralCode
    ? `${PIG_SITE}/del?code=${encodeURIComponent(referralCode)}`
    : `${PIG_SITE}/del`;

  if (hasPigOrder) {
    return `
      <div style="font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#dfaa8b;margin:0 0 8px">Takk for juleboks-bestillingen</div>
      <h2 class="display h2" style="font-family:'Barlow Condensed','Bahnschrift Condensed','DIN Condensed','Franklin Gothic Medium',Arial,sans-serif;font-weight:700;margin:0 0 10px;font-size:30px;line-height:1.02;color:#faf6ed">DEL ULLGRIS MED VENNER OG SPAR PÅ BOKSEN DIN</h2>
      <p style="margin:0 0 16px;font-size:13px;line-height:1.65;color:#e6e1d5">Det er bare to uker til levering av årets ullgrisbokser. Kjenner du flere som vil ha skikkelig god julemat, får de <strong>15 % rabatt</strong> via din personlige lenke og du får <strong>10 % bonus</strong> på din egen boks per venn.</p>
      <a href="${shareUrl}" style="display:inline-block;background:#b53e2d;color:#faf6ed;text-decoration:none;padding:12px 18px;font-size:13px;font-weight:700">Åpne din delingsside &nbsp;→</a>
    `;
  }

  return `
    <div style="font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#dfaa8b;margin:0 0 8px">PS · Kun to uker til julelevering</div>
    <h2 class="display h2" style="font-family:'Barlow Condensed','Bahnschrift Condensed','DIN Condensed','Franklin Gothic Medium',Arial,sans-serif;font-weight:700;margin:0 0 10px;font-size:30px;line-height:1.02;color:#faf6ed">NOEN FÅ ULLGRISBOKSER IGJEN FØR JUL (15 % RABATT)</h2>
    <p style="margin:0 0 16px;font-size:13px;line-height:1.65;color:#e6e1d5">Vi har fortsatt noen få kjøttbokser igjen fra årets utegående Mangalitsa, med levering i Trondheim 20. desember, langs E6 og i Oslo 21. desember, eller henting på gården. Kunderabatten din på <strong>15 %</strong> gjelder fortsatt, eller du kan tjene opptil 1 000 kr i Visa-gavekort ved å dele med venner.</p>
    <table role="presentation" cellspacing="0" cellpadding="0"><tr>
      <td style="padding-right:10px"><a href="${pigUrl}" style="display:inline-block;background:#b53e2d;color:#faf6ed;text-decoration:none;padding:12px 18px;font-size:13px;font-weight:700">Se ullgrisboksene (-15 %) &nbsp;→</a></td>
      <td><a href="${shareUrl}" style="display:inline-block;border:1px solid #dfaa8b;color:#faf6ed;text-decoration:none;padding:11px 16px;font-size:13px;font-weight:700">Del og få gavekort &nbsp;→</a></td>
    </tr></table>
  `;
}

function renderTemplate(template: string, vars: Record<string, string>) {
  let out = template;
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{{${k}}}`, v);
  }
  return out;
}

async function loadAudience(supabaseAdmin: any) {
  const [sentRes, supRes, eggOrdersRes, eggAddsRes, eggBreedsRes, chickOrdersRes, chickBreedsRes, pigOrdersRes] =
    await Promise.all([
      supabaseAdmin
        .from('email_dispatch_queue')
        .select('to_email, status, sent_at')
        .eq('source_path', SOURCE_PATH_PREV)
        .eq('status', 'sent'),
      supabaseAdmin.from('email_suppression_list').select('email'),
      supabaseAdmin.from('egg_orders').select('id, customer_name, customer_email, customer_phone, breed_id, status'),
      supabaseAdmin.from('egg_order_additions').select('order_id, breed_id'),
      supabaseAdmin.from('egg_breeds').select('id, name'),
      supabaseAdmin.from('chicken_orders').select('id, customer_name, customer_email, customer_phone, breed_id, status'),
      supabaseAdmin.from('chicken_breeds').select('id, name'),
      supabaseAdmin.from('orders').select('customer_email, status'),
    ]);

  if (sentRes.error) throw sentRes.error;
  const suppressed = new Set((supRes.data || []).map((r: any) => String(r.email || '').trim().toLowerCase()));
  const excludedStatuses = new Set(['draft', 'pending', 'cancelled', 'forfeited', 'refunded']);

  let ambassadorCodes: Record<string, string> = {};
  try {
    ambassadorCodes = JSON.parse(await readFile(resolve('.codex-campaign/ambassador-codes.json'), 'utf8'));
  } catch {
    ambassadorCodes = {};
  }

  let prevAudienceByEmail = new Map<string, any>();
  try {
    const aud = JSON.parse(await readFile(resolve('.codex-campaign/audience.json'), 'utf8'));
    for (const r of aud) {
      if (r.email) prevAudienceByEmail.set(String(r.email).trim().toLowerCase(), r);
    }
  } catch {}

  const eggBreedById = new Map((eggBreedsRes.data || []).map((b: any) => [b.id, b.name]));
  const chickBreedById = new Map((chickBreedsRes.data || []).map((b: any) => [b.id, b.name]));

  const pigBuyerEmails = new Set(
    (pigOrdersRes.data || [])
      .filter((o: any) => !excludedStatuses.has(o.status))
      .map((o: any) => String(o.customer_email || '').trim().toLowerCase())
      .filter(Boolean)
  );

  const uniqueEmails = Array.from(
    new Set(
      (sentRes.data || [])
        .map((r: any) => String(r.to_email || '').trim().toLowerCase())
        .filter((e: string) => e && !suppressed.has(e) && !/@tinglum\.com$|^(kenneth\.tinglum|5366384)@gmail\.com$/i.test(e))
    )
  ).sort() as string[];

  return uniqueEmails.map((email) => {
    const myEggOrders = (eggOrdersRes.data || []).filter(
      (o: any) => String(o.customer_email || '').trim().toLowerCase() === email && !excludedStatuses.has(o.status)
    );
    const myEggOrderIds = new Set(myEggOrders.map((o: any) => o.id));
    const eggBreeds = Array.from(
      new Set(
        [
          ...myEggOrders.map((o: any) => eggBreedById.get(o.breed_id)),
          ...(eggAddsRes.data || [])
            .filter((a: any) => myEggOrderIds.has(a.order_id))
            .map((a: any) => eggBreedById.get(a.breed_id)),
        ].filter(Boolean) as string[]
      )
    );

    const myChickOrders = (chickOrdersRes.data || []).filter(
      (o: any) => String(o.customer_email || '').trim().toLowerCase() === email && !excludedStatuses.has(o.status)
    );
    const chickBreeds = Array.from(
      new Set(myChickOrders.map((o: any) => chickBreedById.get(o.breed_id)).filter(Boolean) as string[])
    );

    const prev = prevAudienceByEmail.get(email);
    const name =
      myEggOrders[0]?.customer_name ||
      myChickOrders[0]?.customer_name ||
      prev?.name ||
      '';
    const first = firstNameOf(name);
    const greeting = first ? `Hei ${first}!` : 'Hei!';

    let personalIntro = 'Takk for at du handlet hos oss på Tinglum Gård tidligere i år!';
    if (eggBreeds.length && chickBreeds.length) {
      personalIntro = `Takk igjen for at du bestilte både rugeegg av ${formatListNo(eggBreeds)} og kyllinger av ${formatListNo(chickBreeds)} hos oss i år!`;
    } else if (eggBreeds.length) {
      personalIntro = `Takk igjen for at du bestilte rugeegg av ${formatListNo(eggBreeds)} hos oss i år!`;
    } else if (chickBreeds.length) {
      personalIntro = `Takk igjen for at du bestilte kyllinger av ${formatListNo(chickBreeds)} hos oss i år!`;
    }

    return {
      email,
      name,
      greeting,
      personalIntro,
      eggBreeds,
      chickBreeds,
      hasPigOrder: pigBuyerEmails.has(email),
      referralCode: ambassadorCodes[email] || '',
    };
  });
}

async function main() {
  const { supabaseAdmin } = await import('../lib/supabase/server');
  const { dispatchEmail } = await import('../lib/email/dispatch');
  const mode = process.argv.includes('--send') ? 'send' : 'preview';
  const template = await readFile(resolve('content/email/rugeegg-2027-followup.html'), 'utf8');
  const audience = await loadAudience(supabaseAdmin);
  const eggsUrl = `${PIG_SITE}/rugeegg?utm_source=customer_email&utm_medium=email&utm_campaign=rugeegg_2027_open`;

  await mkdir(resolve(OUT_DIR, 'rendered'), { recursive: true });

  const renderedList = audience.map((person, idx) => {
    const html = renderTemplate(template, {
      greeting: escapeHtml(person.greeting),
      personal_intro: escapeHtml(person.personalIntro),
      eggs_url: eggsUrl,
      pig_reminder_block: buildPigReminderBlock(person.hasPigOrder, person.referralCode),
    });
    if (/\{\{[^}]+\}\}/.test(html)) {
      throw new Error(`Unresolved placeholder in email for ${person.email}`);
    }
    return { index: idx + 1, person, html };
  });

  for (const item of renderedList) {
    await writeFile(resolve(OUT_DIR, 'rendered', `${item.index}.html`), item.html, 'utf8');
  }
  await writeFile(resolve(OUT_DIR, 'audience.json'), JSON.stringify(audience, null, 2), 'utf8');

  const sample = renderedList.find((r) => r.person.eggBreeds.length > 0) || renderedList[0];
  await writeFile(resolve(OUT_DIR, 'preview.html'), sample.html, 'utf8');

  console.log(`Prepared ${renderedList.length} personalized 2027 rugeegg follow-up emails (0 unresolved placeholders).`);
  console.log(`Local preview saved: ${resolve(OUT_DIR, 'preview.html')}`);

  if (mode === 'preview') {
    const banner = `<div style="background:#fff3cd;border-bottom:2px solid #b53e2d;padding:12px 20px;font-family:Arial,sans-serif;font-size:13px;color:#292b24;text-align:center"><strong>FORHÅNDSVISNING (KUN TIL KENNETH)</strong> · Oppfølgings-e-post om rugeegg 2027 til ${renderedList.length} mottakere fra forrige utsendelse. Ingen kunde-e-poster er sendt ennå.</div>`;
    const previewHtml = sample.html.replace('<body>', `<body>${banner}`);
    const results = [];
    for (const to of PREVIEW_RECIPIENTS) {
      const res = await dispatchEmail({
        to,
        subject: `[FORHÅNDSVISNING V4] ${SUBJECT}`,
        html: previewHtml,
        classification: 'transactional',
        locale: 'no',
        sourcePath: 'preview:rugeegg-2027-followup-v4',
        idempotency: {
          source: 'preview-rugeegg-2027-v4',
          entity: 'rugeegg-2027-followup',
          id: `${to}-${Date.now()}`,
        },
        sendImmediately: false,
        metadata: { preview_only: true, version: 'v4', recipient_count: renderedList.length },
      });
      results.push({ to, ...res });
    }
    console.log('PREVIEW ENQUEUED:', JSON.stringify(results, null, 2));
    return;
  }

  // LIVE SEND MODE (--send)
  const sendResults = [];
  for (const item of renderedList) {
    const res = await dispatchEmail({
      to: item.person.email,
      subject: SUBJECT,
      html: item.html,
      classification: 'promotional',
      locale: 'no',
      sourcePath: SOURCE_PATH_NEW,
      idempotency: {
        source: SOURCE_PATH_NEW,
        entity: 'customer',
        id: item.person.email,
      },
      sendImmediately: false,
      metadata: {
        campaign: SOURCE_PATH_NEW,
        egg_breeds: item.person.eggBreeds,
        has_pig_order: item.person.hasPigOrder,
      },
    });
    sendResults.push({ email: item.person.email, ...res });
  }
  await writeFile(resolve(OUT_DIR, 'send-results.json'), JSON.stringify(sendResults, null, 2), 'utf8');
  console.log(`LIVE ENQUEUED: ${sendResults.length} emails with source_path=${SOURCE_PATH_NEW}`);
}

main().catch((err) => {
  console.error('ERROR:', err);
  process.exit(1);
});
