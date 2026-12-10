'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Check } from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import { usePageTrack } from '@/hooks/usePageTrack'
import { displayCutName } from '@/lib/utils/text'
import { PIG_MINI_BOX_SLUG } from '@/lib/pig-campaign'
import { rememberPigOffer } from '@/lib/pig-offer-client'
import styles from '@/components/pig-v3/pig-sales-v3.module.css'
import mini from './minikasse.module.css'

type Content = { content_name_no: string; content_name_en: string; target_weight_kg: number | null }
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

  const money = (amount: number) => new Intl.NumberFormat(no ? 'nb-NO' : 'en-GB', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(amount)
  const kg = (value: number) => value.toLocaleString(no ? 'nb-NO' : 'en-GB')
  const href = `/bestill?preset=${PIG_MINI_BOX_SLUG}${carry}`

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
              <div className={styles.priceLine}><div><small>{t('Pris', 'Price')}</small><strong>{money(box.price_nok)}</strong></div><p>{money(box.price_nok / box.target_weight_kg)} / kg<br /><span>{t('Basert på omtrentlig totalvekt.', 'Based on the approximate total weight.')}</span></p></div>
              <div className={styles.paymentSplit}>
                <span><small>{t('50 % ved bestilling', '50% when ordering')}</small><strong>{money(Math.round(box.price_nok / 2))}</strong></span>
                <span><small>{t('Resten ved henting', 'Balance at pickup')}</small><strong>{money(box.price_nok - Math.round(box.price_nok / 2))}</strong></span>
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
