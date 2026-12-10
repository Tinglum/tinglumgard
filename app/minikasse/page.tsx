'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Check } from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import { usePageTrack } from '@/hooks/usePageTrack'
import { displayCutName } from '@/lib/utils/text'
import { PIG_MINI_BOX_SLUG, pigOfferPrice } from '@/lib/pig-campaign'
import { rememberPigOffer } from '@/lib/pig-offer-client'
import styles from '@/components/pig-v3/pig-sales-v3.module.css'
import mini from './minikasse.module.css'

type Content = { content_name_no: string; content_name_en: string; target_weight_kg: number | null }
// A validated code: 'customer' is the 15 % box discount (30 % off the deposit) the
// homepage also shows; 'deposit' / 'remainder' are other codes with a fixed kr amount.
type Offer = { kind: 'customer' | 'deposit' | 'remainder'; amount: number; isReferral: boolean }
type Preset = { id: string; slug: string; name_no: string; name_en: string; target_weight_kg: number; price_nok: number; contents?: Content[] }

export default function MinikassePage() {
  usePageTrack('pig_browse', '/minikasse')
  const { lang } = useLanguage()
  const no = lang === 'no'
  const t = (norwegian: string, english: string) => (no ? norwegian : english)
  const [box, setBox] = useState<Preset | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'unavailable'>('loading')
  const [soldOut, setSoldOut] = useState(false)
  const [carry, setCarry] = useState('')
  const [offer, setOffer] = useState<Offer | null>(null)
  const [offerError, setOfferError] = useState(false)

  useEffect(() => {
    const choice = rememberPigOffer(window.location.search)
    setCarry(choice.toString() ? `&${choice.toString()}` : '')
    const controller = new AbortController()
    Promise.allSettled([
      fetch(`/api/mangalitsa/presets?preset=${PIG_MINI_BOX_SLUG}`, { signal: controller.signal }).then(r => (r.ok ? r.json() : Promise.reject())),
      fetch('/api/inventory', { cache: 'no-store', signal: controller.signal }).then(r => (r.ok ? r.json() : Promise.reject())),
    ]).then(([catalogue, stock]) => {
      if (controller.signal.aborted) return
      if (catalogue.status !== 'fulfilled') return setState('error')
      const found: Preset | undefined = catalogue.value.presets?.find((p: Preset) => p.slug === PIG_MINI_BOX_SLUG)
      if (!found) return setState('unavailable')
      setBox(found)
      if (stock.status === 'fulfilled') {
        const ids: string[] | undefined = stock.value.availablePresets
        setSoldOut(stock.value.isSoldOut === true || Boolean(ids && !ids.includes(found.id)) || Number(stock.value.kgRemaining) < found.target_weight_kg)
      }
      setState('ready')
    })
    return () => controller.abort()
  }, [])

  // Same check as the homepage, run against the minikasse so the shown price matches checkout.
  useEffect(() => {
    const params = new URLSearchParams(carry.slice(1))
    const code = params.get('ref') || params.get('rebate')
    if (!code || !box) return
    const isReferral = params.has('ref')
    const deposit = Math.round(box.price_nok / 2)
    const controller = new AbortController()
    setOffer(null)
    setOfferError(false)
    fetch(isReferral ? '/api/referrals/validate' : '/api/rebate-codes/validate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
      body: JSON.stringify({ code, boxSize: box.target_weight_kg, presetSlug: box.slug, depositAmount: deposit }),
    }).then(async response => {
      const result = await response.json()
      if (!response.ok || !result.valid) throw new Error('Offer unavailable')
      if (controller.signal.aborted) return
      const percent = Number(result.discount_percentage ?? result.discount_value)
      if (isReferral || (result.discount_type !== 'fixed' && percent === 30 && !result.applies_to_remainder)) setOffer({ kind: 'customer', amount: pigOfferPrice(box.price_nok).discount, isReferral })
      else if (Number(result.discount_amount) > 0) setOffer({ kind: result.applies_to_remainder ? 'remainder' : 'deposit', amount: Math.round(Number(result.discount_amount)), isReferral })
      else throw new Error('Offer unavailable')
    }).catch(() => { if (!controller.signal.aborted) setOfferError(true) })
    return () => controller.abort()
  }, [carry, box])

  const money = (amount: number) => new Intl.NumberFormat(no ? 'nb-NO' : 'en-GB', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(amount)
  const kg = (value: number) => value.toLocaleString(no ? 'nb-NO' : 'en-GB')
  const href = `/bestill?preset=${PIG_MINI_BOX_SLUG}${carry}`
  const price = box?.price_nok ?? 0
  const baseDeposit = Math.round(price / 2)
  const total = price - (offer?.amount ?? 0)
  const deposit = offer && offer.kind !== 'remainder' ? baseDeposit - offer.amount : baseDeposit
  const remainder = total - deposit

  return (
    <div className={`${styles.page} ${mini.wrap}`}>

      <div className={mini.main}>
        <Link href="/#bokser" className={mini.back}><ArrowLeft size={17} />{t('Alle boksene', 'All boxes')}</Link>
        <div className={mini.heading}>
          <small>{t('Liten plass i fryseren?', 'Short on freezer space?')}</small>
          <h1>{t('MINIKASSEN.', 'THE MINI BOX.')}</h1>
          <p>{t('Det beste til julemiddagen, i en kasse på ca. 4 kg. Samme ullgris, samme betaling og de samme rabattene som de store boksene.', 'The best of Christmas dinner in a box of about 4 kg. Same woolly pig, same payment and the same discounts as the full boxes.')}</p>
        </div>

        {state === 'loading' && <div className={styles.loading} role="status">{t('Henter minikassen …', 'Loading the mini box …')}</div>}
        {state === 'error' && <div className={styles.error} role="alert"><p>{t('Vi fikk ikke hentet minikassen. Last siden på nytt.', 'We could not load the mini box. Please reload the page.')}</p></div>}
        {state === 'unavailable' && <div className={styles.error}><p>{t('Minikassen er ikke tilgjengelig akkurat nå.', 'The mini box is not available right now.')}</p><Link href="/" className={styles.primary}>{t('Se de andre boksene', 'See the other boxes')}<ArrowUpRight size={20} /></Link></div>}

        {state === 'ready' && box && (offer || offerError) && <div className={styles.offerNotice} role="status">{offer?.kind === 'customer' ? <><strong>{offer.isReferral ? t('Du er invitert av en venn – 15 % vennerabatt er aktiv.', 'Invited by a friend – your 15% friend discount is active.') : t('Din kunderabatt (15 %) er aktiv.', 'Your 15% customer discount is active.')}</strong><span>{t('Prisen nedenfor inkluderer 15 % rabatt på kassen, og den trekkes automatisk fra forskuddet.', 'The price below includes 15% off the box, deducted automatically from the deposit.')}</span></> : offer ? <><strong>{t('Rabattkoden din er aktiv.', 'Your discount code is active.')}</strong><span>{offer.kind === 'remainder' ? t(`${money(offer.amount)} trekkes fra restbeløpet du betaler ved henting.`, `${money(offer.amount)} is deducted from the balance you pay at pickup.`) : t(`${money(offer.amount)} trekkes fra forskuddet.`, `${money(offer.amount)} is deducted from the deposit.`)}</span></> : <strong>{t('Vi kunne ikke bekrefte rabatten. Kontroller rabattkoden i bestillingen før du betaler.', 'We could not verify your discount. Check the code at checkout before paying.')}</strong>}</div>}
        {state === 'ready' && box && (
          <div className={styles.boxDetail}>
            <div className={styles.boxPhoto}>
              <Image src="/recipes/minikasse-box.jpg" fill priority sizes="(max-width: 767px) 100vw, 44vw" alt={t('Minikasse – illustrasjon av kassens innhold', 'Mini box – illustration of box contents')} />
              <span className={styles.weightTag}>{box.target_weight_kg}<small>kg</small></span>
              <span className={styles.boxPhotoNote}>{t('Illustrasjon av kassens innhold', 'Illustration of box contents')}</span>
            </div>
            <div className={styles.boxInfo}>
              <div className={styles.boxTitle}><h3>{no ? box.name_no : box.name_en}</h3><p>{t('Ribbe og medisterpølser til julaften, nakkekam og kjøttdeig til dagene etter.', 'Pork belly and medister sausages for Christmas Eve, neck collar and ground pork for the days after.')}</p></div>
              <div className={styles.contentsHeading}><strong>{t('Dette ligger i kassen', 'Inside your box')}</strong></div>
              <ul className={styles.contents}>
                {box.contents?.map((item, index) => (
                  <li key={index}><span>{displayCutName(no ? item.content_name_no : item.content_name_en, lang)}</span><small>{item.target_weight_kg ? `ca. ${kg(item.target_weight_kg)} kg` : ''}</small></li>
                ))}
              </ul>
              <small className={styles.weightNote}>{t('Omtrentlige vekter. Du velger ribbetype i bestillingen. Ribba leveres uten svor.', 'Approximate weights. You choose the rib type at checkout. The belly comes skinless.')}</small>
              <div className={styles.priceLine}><div><small>{t('Pris', 'Price')}</small><strong>{offer ? <span className={styles.discountPrice}><del aria-label={t('Ordinær pris', 'Regular price')}>{money(price)}</del><span className={styles.salePrice}>{money(total)}</span></span> : money(price)}</strong></div><p>{money(total / box.target_weight_kg)} / kg<br /><span>{t('Basert på omtrentlig totalvekt.', 'Based on the approximate total weight.')}</span></p></div>
              <div className={styles.paymentSplit}>
                <span><small>{offer?.kind === 'customer' ? t('35 % ved bestilling med kunderabatt', '35% when ordering with your discount') : offer?.kind === 'deposit' ? t('Ved bestilling, med rabatt', 'When ordering, with discount') : t('50 % ved bestilling', '50% when ordering')}</small><strong>{money(deposit)}</strong></span>
                <span><small>{t('Resten ved henting', 'Balance at pickup')}</small><strong>{money(remainder)}</strong></span>
              </div>
              {soldOut ? <button disabled className={styles.primary}>{t('Utsolgt', 'Sold out')}</button> : <Link href={href} className={styles.primary}>{t('Bestill minikassen', 'Order the mini box')}<ArrowUpRight size={22} /></Link>}
              <ul className={mini.terms}>
                <li><Check size={14} />{t('Kunderabatt og vennerabatt trekkes fra i bestillingen, som for de store boksene.', 'Customer and friend discounts are deducted at checkout, just like the full boxes.')}</li>
                <li><Check size={14} />{t('Etter bestilling får du din egen delelenke. Hver venn som bestiller gir deg 10 % av kasseprisen. Med 5 venner er hele restbeløpet på 50 % dekket.', 'After ordering you get your own share link. Each friend who orders earns you 10% of the box price. With 5 friends the whole 50% balance is covered.')}</li>
                <li><Check size={14} />{t('Henting og levering velger du i bestillingen.', 'Choose pickup or delivery at checkout.')}</li>
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
