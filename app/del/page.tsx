'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Gift,
  Link2,
  Share2,
  Sparkles,
  TreePine,
  Users,
} from 'lucide-react';
import {
  isPigAmbassadorCode,
  PIG_AMBASSADOR_MAX_FRIENDS,
  PIG_AMBASSADOR_REWARD_NOK,
  pigShareLinks,
} from '@/lib/pig-campaign';
import { PigShareHelp } from '@/components/PigShareHelp';

function WhatsAppIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.87 9.87 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.85 9.85 0 0 0 12.04 2Zm5.78 14.02c-.24.68-1.41 1.3-1.95 1.38-.5.07-1.13.1-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.37-.14-.2-1.18-1.57-1.18-3 0-1.43.75-2.13 1.01-2.42.26-.29.58-.36.77-.36h.55c.18 0 .41-.07.65.49.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.19-.14.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.12.59.17.29.74 1.22 1.59 1.98 1.1.98 2.02 1.28 2.31 1.43.29.14.46.12.63-.07.17-.19.72-.84.91-1.13.19-.29.39-.24.65-.14.26.1 1.69.8 1.98.94.29.14.48.22.55.34.07.12.07.7-.17 1.38Z" />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M13.5 22v-8.2h2.8l.4-3.2h-3.2V8.5c0-.9.3-1.6 1.6-1.6h1.7V4.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2v2.4H7.5v3.2h2.7V22h3.3Z" />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2Zm-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4H7.6Zm9.65 1.5a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" />
    </svg>
  );
}

function SmsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2Zm2 5v2h12V9H6Zm0 4v2h8v-2H6Z" />
    </svg>
  );
}

interface AmbassadorProgress {
  paidFriends: number;
  maxFriends: number;
  rewardPerFriendNok: number;
  rewardEarnedNok: number;
  maxRewardNok: number;
}

interface BoxProgress {
  paidFriends: number;
  bonusFriends?: number;
  maxFriends: number;
  perFriendNok: number;
  creditEarnedNok: number;
  originalBoxPrice: number;
  boxRemainder: number;
}

const DISPLAY_FONT = { fontFamily: 'var(--v3-display), sans-serif' };

const FEATURED_BOXES = [
  {
    slug: 'julespesial',
    name: 'Julespesial',
    weight: 'ca. 8–9 kg',
    regularPrice: 3700,
    friendPrice: 3145,
    tagline: 'Ribba og alt til de gode julemiddagene.',
    cuts: ['Ribbe uten svor', 'Julepølse & medisterpølse', 'Medisterfarse', 'Knoke & kokkefett'],
    image: '/recipes/julespesial-box.jpg',
    alt: 'Julespesial fra Tinglum Gård – illustrasjon av kassens innhold',
    icon: TreePine,
  },
  {
    slug: 'familieboks',
    name: 'Familieboks',
    weight: 'ca. 10 kg',
    regularPrice: 3100,
    friendPrice: 2635,
    tagline: 'Til hverdager, helger og en velfylt fryser.',
    cuts: ['Ribbe uten svor', 'Koteletter & nakkekoteletter', 'Bacon & rundstek', 'Kjøttdeig & medisterpølser'],
    image: '/recipes/familieboks-box.jpg',
    alt: 'Familieboks fra Tinglum Gård – illustrasjon av kassens innhold',
    icon: Users,
  },
];

function PorkBoxShowcase({
  heading,
  subheading,
  ctaHref,
  ctaLabel,
  highlightSelfOrder,
}: {
  heading: string;
  subheading: string;
  ctaHref: string;
  ctaLabel: string;
  highlightSelfOrder?: boolean;
}) {
  return (
    <section className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-16">
      <div className="grid gap-6 border-b border-[#d5cebf] pb-8 md:grid-cols-[1.2fr_1fr] md:items-end">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#b53e2d]">
            Utegående Mangalitsa · Namdalseid
          </p>
          <h2
            style={DISPLAY_FONT}
            className="mt-2 !text-4xl !font-bold uppercase !leading-[0.95] !tracking-[-0.02em] text-[#292b24] sm:!text-5xl"
          >
            {heading}
          </h2>
        </div>
        <p className="text-sm leading-relaxed text-[#4f5046]">{subheading}</p>
      </div>

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        {FEATURED_BOXES.map((box) => {
          const Icon = box.icon;
          return (
            <article
              key={box.slug}
              className="group flex flex-col border border-[#d5cebf] bg-[#f1ecdf] transition hover:border-[#292b24]"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#292b24]">
                <Image
                  src={box.image}
                  alt={box.alt}
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  className="object-cover transition duration-500 group-hover:scale-[1.03]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#292b24]/70 via-transparent to-transparent" />
                <div className="absolute left-4 top-4 inline-flex items-center gap-1.5 bg-[#faf6ed] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#b53e2d]">
                  <Icon className="h-3.5 w-3.5" />
                  <span>{box.weight}</span>
                </div>
                <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between text-[#faf6ed]">
                  <h3
                    style={DISPLAY_FONT}
                    className="!text-3xl !font-bold uppercase !leading-none !tracking-[-0.015em] !text-[#faf6ed]"
                  >
                    {box.name}
                  </h3>
                  <div className="text-right">
                    <span className="block text-[11px] text-[#faf6ed]/75 line-through">
                      {box.regularPrice.toLocaleString('nb-NO')} kr
                    </span>
                    <span
                      style={DISPLAY_FONT}
                      className="text-2xl font-bold leading-none text-[#faf6ed]"
                    >
                      {box.friendPrice.toLocaleString('nb-NO')} kr
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-1 flex-col p-6">
                <p className="text-sm font-medium text-[#292b24]">{box.tagline}</p>
                <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-[#d5cebf] pt-4 text-xs text-[#4f5046]">
                  {box.cuts.map((cut) => (
                    <li key={cut} className="flex items-start gap-1.5">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-[#b53e2d]" aria-hidden="true" />
                      <span>{cut}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-5 flex items-center justify-between border-t border-[#d5cebf] pt-4 text-xs">
                  <span className="font-semibold text-[#66675a]">Med 15 % vennerabatt</span>
                  <Link
                    href={`${ctaHref}${ctaHref.includes('?') ? '&' : '?'}preset=${box.slug}#bokser`}
                    className="inline-flex items-center gap-1 font-bold text-[#b53e2d] hover:underline"
                  >
                    <span>Se innhold</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Farm strip */}
      <div className="mt-6 grid gap-6 border border-[#d5cebf] bg-[#292b24] text-[#faf6ed] md:grid-cols-[1.2fr_1fr]">
        <div className="flex flex-col justify-center p-6 sm:p-8">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#dfaa8b]">
            Hvorfor alle snakker om ullgris
          </p>
          <h3
            style={DISPLAY_FONT}
            className="mt-2 !text-3xl !font-bold uppercase !leading-[0.98] !text-[#faf6ed] sm:!text-4xl"
          >
            Marmorert kjøtt fra dyr som har gått ute hele året.
          </h3>
          <p className="mt-3 text-sm leading-relaxed text-[#faf6ed]/80">
            Mangalitsa er en gammel, hardfør ullgrisrase med rik marmorering og fyldig smak som holder kjøttet saftig
            gjennom hele julemiddagen. Alt slaktes og pakkes lokalt med etiketter fra Tinglum Gård.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <Link
              href={ctaHref}
              className="inline-flex min-h-[48px] items-center gap-3 bg-[#b53e2d] px-6 py-3 text-sm font-bold text-[#faf6ed] transition hover:bg-[#963121]"
            >
              <span>{ctaLabel}</span>
              <ArrowUpRight className="h-4 w-4" />
            </Link>
            {highlightSelfOrder && (
              <span className="text-xs text-[#dfaa8b]">
                Bestiller du egen boks, kan du spare opptil 65 % med vennerabatt.
              </span>
            )}
          </div>
        </div>
        <div className="relative min-h-[220px] overflow-hidden md:min-h-[280px]">
          <Image
            src="/mangalitsa-winter.jpg"
            alt="Utegående Mangalitsa ullgris på Tinglum Gård"
            fill
            sizes="(max-width: 768px) 100vw, 45vw"
            className="object-cover"
          />
        </div>
      </div>
    </section>
  );
}

export default function ShareHubPage() {
  const searchParams = useSearchParams();
  const urlCode = (searchParams.get('code') || '').trim().toUpperCase();
  const via = (searchParams.get('via') || '').trim().toLowerCase();
  const [resolvedCode, setResolvedCode] = useState(urlCode);
  const [ownerName, setOwnerName] = useState<string | null>(null);
  const [hasPigOrder, setHasPigOrder] = useState<boolean | null>(
    urlCode ? !isPigAmbassadorCode(urlCode) : null
  );
  const [ambassadorProgress, setAmbassadorProgress] = useState<AmbassadorProgress | null>(null);
  const [boxProgress, setBoxProgress] = useState<BoxProgress | null>(null);
  const [authState, setAuthState] = useState<'idle' | 'loading' | 'unauthenticated' | 'ready' | 'error'>(
    urlCode ? 'ready' : 'loading'
  );
  const [authError, setAuthError] = useState('');
  const [status, setStatus] = useState('');
  const [copiedMode, setCopiedMode] = useState<'none' | 'message' | 'link'>('none');

  const code = urlCode || resolvedCode;
  const isAmbassador = hasPigOrder === null ? isPigAmbassadorCode(code) : !hasPigOrder;
  const links = code ? pigShareLinks(code, 'no', { isAmbassador }) : null;

  useEffect(() => {
    if (urlCode) {
      setResolvedCode(urlCode);
      setHasPigOrder(!isPigAmbassadorCode(urlCode));
      setAuthState('ready');
      return;
    }

    let cancelled = false;
    setAuthState('loading');
    setAuthError('');

    fetch('/api/referrals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ensure_ambassador' }),
    })
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 401) {
          setAuthState('unauthenticated');
          return;
        }
        const data = await res.json();
        if (!res.ok || !data?.code) {
          setAuthError(data?.error || 'Kunne ikke opprette vennekode akkurat nå.');
          setAuthState('error');
          return;
        }
        setResolvedCode(String(data.code).toUpperCase());
        setOwnerName(data.ownerName || null);
        setHasPigOrder(typeof data.hasPigOrder === 'boolean' ? data.hasPigOrder : !isPigAmbassadorCode(data.code));
        if (data.ambassadorProgress) {
          setAmbassadorProgress(data.ambassadorProgress);
        }
        if (data.boxProgress) {
          setBoxProgress(data.boxProgress);
        }
        setAuthState('ready');
      })
      .catch(() => {
        if (!cancelled) {
          setAuthError('Noe gikk galt. Prøv å laste siden på nytt.');
          setAuthState('error');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [urlCode]);

  useEffect(() => {
    if (!code) return;
    try {
      const dedupKey = `pig_track_share_${code}_${via || 'hub'}`;
      if (!sessionStorage.getItem(dedupKey)) {
        sessionStorage.setItem(dedupKey, '1');
        void fetch('/api/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          body: JSON.stringify({
            eventType: 'pig_share_hub_visit',
            page: '/del',
            metadata: { ref: code, via: via || null, isAmbassador },
          }),
        }).catch(() => {});
      }
    } catch {
      // ignore storage errors
    }
  }, [code, via, isAmbassador]);

  useEffect(() => {
    if (!links) return;
    if (via === 'sms' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) {
      window.location.href = links.sms;
    } else if (via === 'instagram') {
      navigator.clipboard?.writeText(links.message).then(() => {
        setCopiedMode('message');
        setStatus('Teksten og lenken din er allerede kopiert! Trykk på «Instagram» under for å åpne og lime inn.');
      }).catch(() => {});
    }
  }, [via, code]);

  async function copyMessage() {
    if (!links) return;
    try {
      await navigator.clipboard.writeText(links.message);
      setCopiedMode('message');
      setStatus('Ferdig melding og personlig lenke er kopiert! Lim inn på Facebook, melding eller chat.');
    } catch {
      setStatus('Marker teksten under og kopier den.');
    }
  }

  async function copyLinkOnly() {
    if (!links) return;
    try {
      await navigator.clipboard.writeText(links.url);
      setCopiedMode('link');
      setStatus('Personlig lenke er kopiert! Perfekt å lime inn øverst når du deler et Facebook-innlegg.');
    } catch {
      setStatus('Kopier lenken direkte fra feltet under.');
    }
  }

  async function shareInstagram() {
    if (!links) return;
    try {
      await navigator.clipboard.writeText(links.message);
      setCopiedMode('message');
    } catch {
      // Clipboard may require explicit gesture on some browsers
    }

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: '15 % rabatt på ullgris fra Tinglum Gård',
          text: links.message,
          url: links.url,
        });
        setStatus('Takk for at du deler!');
        return;
      } catch {
        // User dismissed or share unavailable; fall through to Instagram link
      }
    }

    setStatus('Tekst og lenke er kopiert! Lim inn i Instagram-innlegg, Story eller melding.');
    window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer');
  }

  async function nativeShare() {
    if (!links) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: '15 % rabatt på ullgris fra Tinglum Gård',
          text: links.message,
          url: links.url,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await copyMessage();
  }

  if (!code || !links) {
    if (authState === 'loading') {
      return (
        <main className="min-h-screen bg-[#faf6ed] px-5 py-20 text-[#292b24]">
          <div className="mx-auto max-w-xl border border-[#d5cebf] bg-[#f1ecdf] p-8">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#b53e2d]">Tinglum Gård</p>
            <h1
              style={DISPLAY_FONT}
              className="mt-2 !text-4xl !font-bold uppercase !leading-none text-[#292b24]"
            >
              Gjør klar din vennekode...
            </h1>
            <p className="mt-3 text-sm text-[#66675a]">Sjekker innlogging og bestilling. Et øyeblikk.</p>
          </div>
        </main>
      );
    }

    // LOGGED-OUT / LANDING VIEW
    return (
      <main className="min-h-screen bg-[#faf6ed] text-[#292b24]">
        {/* Editorial split hero */}
        <section className="mx-auto grid max-w-7xl border-b border-[#d5cebf] lg:grid-cols-[48%_52%]">
          <div className="flex flex-col justify-center px-5 py-12 sm:px-10 lg:py-16">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#b53e2d]">
              Vennerabatt · Julen 2026
            </p>
            <h1
              style={DISPLAY_FONT}
              className="mt-3 !text-5xl !font-bold uppercase !leading-[0.92] !tracking-[-0.025em] text-[#292b24] sm:!text-7xl"
            >
              DEL <span className="text-[#b53e2d]">ULLGRIS</span> TIL JUL.
            </h1>
            <p className="mt-5 max-w-md text-base leading-relaxed text-[#4f5046]">
              Gi venner og familie <strong>15 % rabatt</strong> på årets kjøttbokser fra utegående Mangalitsa på
              Tinglum Gård. Du velger selv om du bare vil dele og tjene Visa-gavekort, eller spare på din egen boks.
            </p>

            {authError && (
              <div
                role="alert"
                className="mt-5 border-l-4 border-[#b53e2d] bg-[#f6ece7] px-4 py-3 text-sm text-[#292b24]"
              >
                {authError}
              </div>
            )}

            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <a
                href="/api/auth/vipps/login?returnTo=/del"
                className="inline-flex min-h-[54px] items-center justify-center gap-3 bg-[#b53e2d] px-6 py-3 text-sm font-bold text-[#faf6ed] transition hover:bg-[#963121]"
              >
                <span>Logg inn med Vipps og få vennekode</span>
                <ArrowUpRight className="h-4 w-4" />
              </a>
              <Link
                href="/?rebate=Julegris26#bokser"
                className="inline-flex min-h-[54px] items-center justify-center gap-2 border border-[#292b24] bg-transparent px-5 py-3 text-sm font-bold text-[#292b24] transition hover:bg-[#292b24] hover:text-[#faf6ed]"
              >
                <span>Se boksene først</span>
              </Link>
            </div>
          </div>

          <div className="relative min-h-[300px] overflow-hidden bg-[#292b24] lg:min-h-[500px]">
            <Image
              src="/recipes/norsk-ribbe-uten-svor.png"
              alt="Saftig, langstekt ullgrisribbe fra Tinglum Gård"
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 52vw"
              className="object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#292b24]/75 via-[#292b24]/15 to-transparent" />
            <div className="absolute right-5 top-5 flex h-24 w-24 rotate-12 flex-col items-center justify-center rounded-full border border-[#b53e2d] bg-[#faf6ed] text-[#b53e2d] shadow-[0_0_0_5px_#faf6ed] sm:h-28 sm:w-28">
              <span className="text-[8px] font-bold uppercase tracking-[0.14em]">Til venner</span>
              <strong style={DISPLAY_FONT} className="my-0.5 text-3xl font-bold leading-none sm:text-4xl">
                -15%
              </strong>
              <span className="text-[8px] font-bold uppercase tracking-[0.12em]">På boksen</span>
            </div>
            <div className="absolute bottom-6 left-6 right-6 text-[#faf6ed]">
              <span className="text-xs uppercase tracking-wider text-[#dfaa8b]">Kun to uker til levering</span>
              <p style={DISPLAY_FONT} className="mt-1 text-3xl font-bold uppercase leading-none sm:text-4xl">
                Utegående ullgris fra Namdalseid.
              </p>
            </div>
          </div>
        </section>

        {/* Signature barn-red delivery strip */}
        <div className="bg-[#b53e2d] px-5 py-4 text-xs font-semibold text-[#faf6ed]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <span>Trondheim · Søndag 20. desember</span>
            <span>E6 &amp; Majorstuen, Oslo · Mandag 21. desember</span>
            <span>Henting på gården i Namdalseid</span>
            <span>Begrenset antall bokser igjen</span>
          </div>
        </div>

        {/* Two paths: Without buying vs Buying own box */}
        <section className="mx-auto max-w-6xl px-5 pt-14 sm:px-8">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Path 1: Non-buyer ambassador */}
            <div className="flex flex-col border-2 border-[#292b24] bg-[#f1ecdf] p-6 sm:p-8">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#b53e2d]">
                  <Gift className="h-3.5 w-3.5" />
                  <span>Alternativ 1 · Ingen egenbestilling</span>
                </span>
                <span className="bg-[#292b24] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#faf6ed]">
                  Raskest
                </span>
              </div>

              <h2
                style={DISPLAY_FONT}
                className="mt-3 !text-3xl !font-bold uppercase !leading-[0.98] text-[#292b24] sm:!text-4xl"
              >
                Bare del, og få opptil 1&nbsp;000&nbsp;kr i Visa-gavekort.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#4f5046]">
                Du trenger ikke kjøpe boks selv. Logg inn med Vipps på 10 sekunder for å få din personlige lenke. Du får{' '}
                <strong>{PIG_AMBASSADOR_REWARD_NOK}&nbsp;kr per venn</strong> som bestiller og betaler forskuddet (maks{' '}
                {PIG_AMBASSADOR_MAX_FRIENDS} venner = 1&nbsp;000&nbsp;kr).
              </p>

              <div className="mt-5 grid grid-cols-4 border border-[#d5cebf] bg-[#faf6ed] text-center">
                {[1, 2, 3, 4].map((count) => (
                  <div
                    key={count}
                    className={`px-2 py-3 ${count > 1 ? 'border-l border-[#d5cebf]' : ''} ${
                      count === 4 ? 'bg-[#292b24] text-[#faf6ed]' : ''
                    }`}
                  >
                    <div className={`text-[11px] ${count === 4 ? 'text-[#dfaa8b]' : 'text-[#66675a]'}`}>
                      {count} {count === 1 ? 'venn' : 'venner'}
                    </div>
                    <div className="mt-0.5 whitespace-nowrap text-xs font-bold sm:text-sm">
                      {(count * PIG_AMBASSADOR_REWARD_NOK).toLocaleString('nb-NO')}&nbsp;kr
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-6 pt-2">
                <a
                  href="/api/auth/vipps/login?returnTo=/del"
                  className="flex min-h-[52px] w-full items-center justify-center gap-2 bg-[#292b24] px-5 py-3 text-sm font-bold text-[#faf6ed] transition hover:bg-[#b53e2d]"
                >
                  <span>Logg inn med Vipps og hent lenken din</span>
                  <ArrowUpRight className="h-4 w-4" />
                </a>
                <p className="mt-2.5 text-[11px] text-[#66675a]">
                  Gavekort utbetales som Visa-gavekort før 1. januar 2027. Gjelder nye kunder.
                </p>
              </div>
            </div>

            {/* Path 2: Order own box first */}
            <div className="flex flex-col border border-[#d5cebf] bg-[#fffdf8] p-6 sm:p-8">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#66675a]">
                <Sparkles className="h-3.5 w-3.5 text-[#b53e2d]" />
                <span>Alternativ 2 · Bestill egen boks først</span>
              </span>

              <h2
                style={DISPLAY_FONT}
                className="mt-3 !text-3xl !font-bold uppercase !leading-[0.98] text-[#292b24] sm:!text-4xl"
              >
                Sikre deg egen boks og spar opptil 65&nbsp;%.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#4f5046]">
                Start med <strong>15 % rabatt</strong> på din egen ullgrisboks, og del deretter din personlige
                vennekode. Hver venn som bestiller gir deg <strong>10 % av ordinær bokspris i bonus</strong> (opptil 5
                venner = 0&nbsp;kr i restbeløp på selve boksen ved henting).
              </p>

              <div className="mt-5 grid grid-cols-3 border border-[#d5cebf] bg-[#faf6ed] text-center">
                <div className="px-2 py-3">
                  <div className="text-[11px] text-[#66675a]">Din startpris</div>
                  <div className="mt-0.5 text-xs font-bold text-[#292b24] sm:text-sm">-15 % rabatt</div>
                </div>
                <div className="border-l border-[#d5cebf] px-2 py-3">
                  <div className="text-[11px] text-[#66675a]">Per venn</div>
                  <div className="mt-0.5 text-xs font-bold text-[#292b24] sm:text-sm">+10 % bonus</div>
                </div>
                <div className="border-l border-[#d5cebf] bg-[#b53e2d] px-2 py-3 text-[#faf6ed]">
                  <div className="text-[11px] text-[#faf6ed]/85">5 venner</div>
                  <div className="mt-0.5 text-xs font-bold sm:text-sm">0 kr restbeløp</div>
                </div>
              </div>

              <div className="mt-auto pt-6">
                <Link
                  href="/?rebate=Julegris26#bokser"
                  className="flex min-h-[52px] w-full items-center justify-center gap-2 bg-[#b53e2d] px-5 py-3 text-sm font-bold text-[#faf6ed] transition hover:bg-[#963121]"
                >
                  <span>Bestill egen boks med 15 % rabatt</span>
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
                <p className="mt-2.5 text-[11px] text-[#66675a]">
                  Har du allerede bestilt? Logg inn med Vipps til venstre for å finne din bokskode.
                </p>
              </div>
            </div>
          </div>
        </section>

        <PorkBoxShowcase
          heading="Dette får vennene dine 15 % rabatt på."
          subheading="To ferdig pakkede kjøttbokser fra årets utegående ullgris. Alt vakuumpakkes, merkes og leveres rett før jul."
          ctaHref="/?rebate=Julegris26#bokser"
          ctaLabel="Se alle bokser og bestill"
        />
      </main>
    );
  }

  // AUTHENTICATED OR ?code= VIEW (DISTINCT FOR NON-BUYER AMBASSADOR VS BOX BUYER)
  const firstName = ownerName ? ownerName.split(' ')[0] : null;
  const previewHref = `/?ref=${encodeURIComponent(code)}&preview=1#bokser`;

  return (
    <main className="min-h-screen bg-[#faf6ed] text-[#292b24]">
      {/* Editorial Split Hero */}
      <section className="mx-auto grid max-w-7xl border-b border-[#d5cebf] lg:grid-cols-[50%_50%]">
        <div className="flex flex-col justify-center px-5 py-10 sm:px-10 lg:py-14">
          <div className="flex flex-wrap items-center gap-3">
            <span className="bg-[#292b24] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#faf6ed]">
              {isAmbassador ? 'Ambassadør · Ingen egen boks' : 'Boks-eier · Din vennekode'}
            </span>
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-[#b53e2d]">
              Kode: {code}
            </span>
          </div>

          <h1
            style={DISPLAY_FONT}
            className="mt-4 !text-5xl !font-bold uppercase !leading-[0.93] !tracking-[-0.025em] text-[#292b24] sm:!text-6xl"
          >
            {isAmbassador ? (
              <>
                GI VENNER <span className="text-[#b53e2d]">15 % RABATT</span>. FÅ{' '}
                {PIG_AMBASSADOR_REWARD_NOK}&nbsp;KR PER BESTILLING.
              </>
            ) : (
              <>
                GI VENNER <span className="text-[#b53e2d]">15 % RABATT</span>. SPAR PÅ DIN EGEN BOKS.
              </>
            )}
          </h1>

          <p className="mt-4 max-w-lg text-sm leading-relaxed text-[#4f5046] sm:text-base">
            {isAmbassador ? (
              <>
                {firstName ? `Hei ${firstName}! ` : ''}Du har ikke bestilt egen boks, men kan likevel dele ullgris fra
                Tinglum Gård. For hver venn som bestiller og betaler forskuddet via lenken din, får du{' '}
                <strong>{PIG_AMBASSADOR_REWARD_NOK}&nbsp;kr i Visa-gavekort</strong> (opptil{' '}
                {PIG_AMBASSADOR_MAX_FRIENDS} venner = 1&nbsp;000&nbsp;kr).
              </>
            ) : (
              <>
                {firstName ? `Hei ${firstName}! ` : ''}Del lenken din med venner og familie. De får{' '}
                <strong>15 % rabatt</strong> på sin ullgrisboks, og du får{' '}
                <strong>10 % av din bokspris i bonus per venn</strong> (5 venner = 0&nbsp;kr i restbeløp på selve boksen).
              </>
            )}
          </p>

          {/* Progress bar: Ambassador (4 friends -> 1 000 kr Visa gift card) */}
          {isAmbassador && ambassadorProgress && (
            <div className="mt-6 border border-[#d5cebf] bg-[#f1ecdf] p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#66675a]">
                  Din gavekort-status
                </p>
                <p className="text-sm font-bold text-[#292b24]">
                  {ambassadorProgress.paidFriends} av {ambassadorProgress.maxFriends} venner ·{' '}
                  <span className="text-[#b53e2d]">
                    {ambassadorProgress.rewardEarnedNok.toLocaleString('nb-NO')} /{' '}
                    {ambassadorProgress.maxRewardNok.toLocaleString('nb-NO')} kr
                  </span>
                </p>
              </div>
              <div className="mt-3 grid grid-cols-4 gap-1.5" aria-label="Fremgang mot Visa-gavekort">
                {[1, 2, 3, 4].map((slot) => {
                  const filled = slot <= ambassadorProgress.paidFriends;
                  return (
                    <div
                      key={slot}
                      className={`py-2 text-center text-xs font-bold ${
                        filled
                          ? 'bg-[#292b24] text-[#faf6ed]'
                          : 'border border-[#d5cebf] bg-[#faf6ed] text-[#66675a]'
                      }`}
                    >
                      {slot * ambassadorProgress.rewardPerFriendNok} kr
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Progress bar: Box Buyer (5 friends -> 0 kr remainder) */}
          {!isAmbassador && boxProgress && (
            <div className="mt-6 border border-[#d5cebf] bg-[#f1ecdf] p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#66675a]">
                  Din boksbonus
                </p>
                <p className="text-sm font-bold text-[#292b24]">
                  {boxProgress.paidFriends} av {boxProgress.maxFriends} venner ·{' '}
                  <span className="text-[#b53e2d]">
                    {boxProgress.creditEarnedNok.toLocaleString('nb-NO')} kr opptjent
                  </span>
                </p>
              </div>
              <div className="mt-3 grid grid-cols-5 gap-1.5" aria-label="Fremgang på boksbonus">
                {[1, 2, 3, 4, 5].map((slot) => {
                  const filled = slot <= boxProgress.paidFriends;
                  return (
                    <div
                      key={slot}
                      className={`py-2 text-center text-[11px] font-bold ${
                        filled
                          ? 'bg-[#292b24] text-[#faf6ed]'
                          : 'border border-[#d5cebf] bg-[#faf6ed] text-[#66675a]'
                      }`}
                    >
                      {slot * 10}%
                    </div>
                  );
                })}
              </div>
              <p className="mt-2.5 text-xs text-[#66675a]">
                Gjenstående restbeløp på selve boksen: <strong>{boxProgress.boxRemainder.toLocaleString('nb-NO')} kr</strong>
                {boxProgress.perFriendNok > 0
                  ? ` (+${boxProgress.perFriendNok.toLocaleString('nb-NO')} kr i bonus per ny venn).`
                  : '.'}
              </p>
              {(boxProgress.bonusFriends ?? 0) > 0 && (
                <p className="mt-1 text-xs text-[#66675a]">
                  Inkludert {boxProgress.bonusFriends} vennebonus i gave fra gården.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Right visual: Appetizing pork hero */}
        <div className="relative min-h-[260px] overflow-hidden bg-[#292b24] lg:min-h-[440px]">
          <Image
            src={isAmbassador ? '/recipes/julespesial-julemiddag.jpg' : '/recipes/norsk-ribbe-uten-svor.png'}
            alt="Ullgrisboks fra Tinglum Gård"
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 50vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#292b24]/75 via-[#292b24]/15 to-transparent" />
          <div className="absolute right-5 top-5 flex h-24 w-24 rotate-12 flex-col items-center justify-center rounded-full border border-[#b53e2d] bg-[#faf6ed] text-[#b53e2d] shadow-[0_0_0_5px_#faf6ed] sm:h-28 sm:w-28">
            <span className="text-[8px] font-bold uppercase tracking-[0.14em]">
              {isAmbassador ? 'Gavekort' : 'Din bonus'}
            </span>
            <strong style={DISPLAY_FONT} className="my-0.5 text-2xl font-bold leading-none sm:text-3xl">
              {isAmbassador ? '1 000 kr' : 'Opptil 65%'}
            </strong>
            <span className="text-[8px] font-bold uppercase tracking-[0.12em]">-15% til venner</span>
          </div>
          <div className="absolute bottom-6 left-6 right-6 flex items-end justify-between gap-4 text-[#faf6ed]">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-[#dfaa8b]">Årets ullgris fra Namdalseid</span>
              <p style={DISPLAY_FONT} className="mt-1 text-3xl font-bold uppercase leading-none">
                Levering rett før jul.
              </p>
            </div>
            <Link
              href={previewHref}
              className="hidden shrink-0 items-center gap-1.5 border border-[#faf6ed]/70 bg-[#292b24]/50 px-3.5 py-2 text-xs font-bold text-[#faf6ed] backdrop-blur-xs transition hover:bg-[#faf6ed] hover:text-[#292b24] sm:inline-flex"
            >
              <span>Se hva vennene ser</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* Barn-red delivery strip */}
      <div className="bg-[#b53e2d] px-5 py-3.5 text-xs font-semibold text-[#faf6ed]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-1.5">
          <span>Trondheim · Søndag 20. desember</span>
          <span>E6 &amp; Majorstuen, Oslo · Mandag 21. desember</span>
          <span>Henting på gården i Namdalseid</span>
          <span>Familieboks 2 635 kr · Julespesial 3 145 kr (med 15 % rabatt)</span>
        </div>
      </div>

      {/* Share Studio */}
      <section className="mx-auto max-w-6xl px-5 pt-12 sm:px-8">
        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          {/* Left: Share controls */}
          <div className="border border-[#d5cebf] bg-[#fffdf8] p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d5cebf] pb-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#b53e2d]">
                  Del med ett trykk
                </p>
                <h2
                  style={DISPLAY_FONT}
                  className="mt-1 !text-3xl !font-bold uppercase !leading-none text-[#292b24]"
                >
                  Din personlige lenke og ferdig tekst
                </h2>
              </div>
              <Link
                href={previewHref}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#292b24] underline sm:hidden"
              >
                <span>Se hva vennene ser</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {status && (
              <div
                role="status"
                className="mt-4 border-l-4 border-[#b53e2d] bg-[#f6ece7] px-4 py-3 text-sm font-medium text-[#292b24]"
              >
                {status}
              </div>
            )}

            {/* Personal URL display + one-tap copy */}
            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              <div className="flex min-h-[48px] flex-1 items-center gap-2 border border-[#d5cebf] bg-[#faf6ed] px-3.5 py-2 text-xs font-semibold text-[#292b24] sm:text-sm">
                <Link2 className="h-4 w-4 shrink-0 text-[#b53e2d]" />
                <span className="truncate select-all">{links.url}</span>
              </div>
              <button
                type="button"
                onClick={copyLinkOnly}
                className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 border border-[#292b24] bg-[#292b24] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#faf6ed] transition hover:bg-[#b53e2d] hover:border-[#b53e2d]"
              >
                {copiedMode === 'link' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copiedMode === 'link' ? 'Lenke kopiert' : 'Kopier lenke'}</span>
              </button>
            </div>

            {/* Primary CTA: Copy full message + link */}
            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
              <button
                type="button"
                onClick={copyMessage}
                className="flex min-h-[52px] items-center justify-center gap-2.5 bg-[#b53e2d] px-5 py-3 text-sm font-bold text-[#faf6ed] transition hover:bg-[#963121]"
              >
                {copiedMode === 'message' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copiedMode === 'message' ? 'Tekst og lenke kopiert!' : 'Kopier ferdig melding og lenke'}</span>
              </button>
              <button
                type="button"
                onClick={nativeShare}
                className="flex min-h-[52px] items-center justify-center gap-2 border border-[#292b24] bg-[#faf6ed] px-5 py-3 text-sm font-bold text-[#292b24] transition hover:bg-[#f1ecdf]"
              >
                <Share2 className="h-4 w-4" />
                <span>Del</span>
              </button>
            </div>

            {/* On-brand channel buttons */}
            <div className="mt-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#66675a]">
                Eller åpne direkte i app
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <a
                  href={links.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    navigator.clipboard?.writeText(links.message).then(() => {
                      setCopiedMode('message');
                      setStatus('Teksten er kopiert. Facebook tar bare med lenken, så hold fingeren i tekstfeltet der og velg «Lim inn».');
                    }).catch(() => {});
                  }}
                  className="flex min-h-[48px] items-center justify-center gap-2 border border-[#d5cebf] bg-[#faf6ed] px-3 py-2.5 text-xs font-bold text-[#292b24] transition hover:border-[#292b24] hover:bg-[#f1ecdf]"
                >
                  <FacebookIcon />
                  <span>Facebook</span>
                </a>

                <a
                  href={links.whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[48px] items-center justify-center gap-2 border border-[#d5cebf] bg-[#faf6ed] px-3 py-2.5 text-xs font-bold text-[#292b24] transition hover:border-[#292b24] hover:bg-[#f1ecdf]"
                >
                  <WhatsAppIcon />
                  <span>WhatsApp</span>
                </a>

                <a
                  href={links.sms}
                  className="flex min-h-[48px] items-center justify-center gap-2 border border-[#d5cebf] bg-[#faf6ed] px-3 py-2.5 text-xs font-bold text-[#292b24] transition hover:border-[#292b24] hover:bg-[#f1ecdf]"
                >
                  <SmsIcon />
                  <span>SMS</span>
                </a>

                <button
                  type="button"
                  onClick={shareInstagram}
                  className="flex min-h-[48px] items-center justify-center gap-2 border border-[#d5cebf] bg-[#faf6ed] px-3 py-2.5 text-xs font-bold text-[#292b24] transition hover:border-[#292b24] hover:bg-[#f1ecdf]"
                >
                  <InstagramIcon />
                  <span>Instagram</span>
                </button>
              </div>
            </div>

            {/* Facebook sharing tip */}
            <div className="mt-5 border-l-2 border-[#b53e2d] bg-[#f1ecdf] px-4 py-3 text-xs leading-relaxed text-[#4f5046]">
              <strong className="text-[#292b24]">Tips til Facebook:</strong> Hvis du trykker «Del» på et innlegg fra
              Tinglum Gård, husk å trykke <em>Kopier lenke</em> over og lime den inn i tekstfeltet øverst før du
              publiserer. Da får vennene dine 15 % rabatt og du får {isAmbassador ? '250 kr i gavekort' : 'bonus på boksen din'}.
            </div>
          </div>

          {/* Right: Ready message + downloadable photos */}
          <div className="flex flex-col border border-[#d5cebf] bg-[#f1ecdf] p-6 sm:p-8">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#66675a]">
              Ferdig melding ({isAmbassador ? 'uten egen bestilling' : 'for deg med boks'})
            </p>
            <blockquote className="mt-3 select-all break-words border border-[#d5cebf] bg-[#faf6ed] p-4 text-sm leading-relaxed text-[#292b24]">
              {links.message}
            </blockquote>

            <div className="mt-6 border-t border-[#d5cebf] pt-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#66675a]">
                Bilder du kan legge ved på Facebook / Instagram
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <a
                  href="/recipes/premium-cuts-box.jpg"
                  download="tinglum-gard-premium-cuts-boks.jpg"
                  className="group overflow-hidden border border-[#d5cebf] bg-[#faf6ed] transition hover:border-[#292b24]"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden">
                    <Image
                      src="/recipes/premium-cuts-box.jpg"
                      alt="Premium Cuts kjøttboks fra Tinglum Gård"
                      fill
                      sizes="200px"
                      className="object-cover transition duration-300 group-hover:scale-105"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1 px-2.5 py-2 text-[11px] font-bold text-[#292b24]">
                    <span>Premium Cuts</span>
                    <Download className="h-3.5 w-3.5 text-[#b53e2d]" />
                  </div>
                </a>

                <a
                  href="/recipes/julespesial-box.jpg"
                  download="tinglum-gard-julespesial-boks.jpg"
                  className="group overflow-hidden border border-[#d5cebf] bg-[#faf6ed] transition hover:border-[#292b24]"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden">
                    <Image
                      src="/recipes/julespesial-box.jpg"
                      alt="Julespesial kjøttboks fra Tinglum Gård"
                      fill
                      sizes="200px"
                      className="object-cover transition duration-300 group-hover:scale-105"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1 px-2.5 py-2 text-[11px] font-bold text-[#292b24]">
                    <span>Julespesial</span>
                    <Download className="h-3.5 w-3.5 text-[#b53e2d]" />
                  </div>
                </a>
              </div>
            </div>

            {isAmbassador && (
              <div className="mt-auto pt-6">
                <p className="text-[11px] leading-relaxed text-[#66675a]">
                  Gjelder nye kunder som bestiller og betaler forskuddet via din lenke. Maks{' '}
                  {PIG_AMBASSADOR_MAX_FRIENDS} venner (1&nbsp;000&nbsp;kr totalt). Utbetales som Visa-gavekort før
                  1. januar 2027. Gjelder ikke egenbestilling.
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="mt-6">
          <PigShareHelp code={code} isAmbassador={isAmbassador} />
        </div>
      </section>

      {/* Enticing pork box showcase — tailored differently for non-buyers vs buyers */}
      <PorkBoxShowcase
        heading={
          isAmbassador
            ? 'Fristet til å sikre deg en boks selv?'
            : 'Dette får vennene dine 15 % rabatt på.'
        }
        subheading={
          isAmbassador
            ? 'Bestiller du din egen boks med 15 % rabatt, oppgraderes koden din automatisk: da får du 10 % av din bokspris i bonus per venn (opptil 65 % total rabatt).'
            : 'Her er boksene lenken din gir 15 % rabatt på. Alt leveres vakuumpakket og merket fra Tinglum Gård rett før jul.'
        }
        ctaHref={isAmbassador ? '/?rebate=Julegris26#bokser' : previewHref}
        ctaLabel={isAmbassador ? 'Bestill egen boks med 15 % rabatt' : 'Se hele utvalget vennene ser'}
        highlightSelfOrder={isAmbassador}
      />
    </main>
  );
}
