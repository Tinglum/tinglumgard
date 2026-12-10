'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { pigSamplePost } from '@/lib/pig-campaign';

// Step-by-step help plus a ready post, for customers who find the share buttons confusing.
export function PigShareHelp({ code, isAmbassador, lang = 'no' }: { code: string; isAmbassador?: boolean; lang?: string }) {
  const no = lang === 'no';
  const post = pigSamplePost(code, lang, { isAmbassador });
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  async function copyPost() {
    try {
      await navigator.clipboard.writeText(post);
      setCopied(true);
      setError('');
      setTimeout(() => setCopied(false), 4000);
    } catch {
      setError(no ? 'Kunne ikke kopiere automatisk. Hold fingeren på teksten og velg «Kopier».' : 'Could not copy automatically. Press and hold the text and choose “Copy”.');
    }
  }

  const steps = no
    ? [
        'Trykk «Kopier innlegget» under. Teksten og din personlige lenke ligger nå i utklippstavlen.',
        'Åpne Facebook (eller Messenger, WhatsApp, Instagram) og start et nytt innlegg eller en ny melding.',
        'Hold fingeren i tekstfeltet og velg «Lim inn». Legg gjerne ved et bilde av boksen.',
        'Trykk «Publiser» eller «Send». Ferdig!',
      ]
    : [
        'Tap “Copy post” below. The text and your personal link are now on your clipboard.',
        'Open Facebook (or Messenger, WhatsApp, Instagram) and start a new post or message.',
        'Press and hold in the text field and choose “Paste”. Add a photo of the box if you like.',
        'Tap “Post” or “Send”. Done!',
      ];

  return (
    <section
      aria-label={no ? 'Slik deler du' : 'How to share'}
      className="border border-[#d5cebf] bg-[#fffdf8] p-5 text-[#292b24] sm:p-6"
    >
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#b53e2d]">
        {no ? 'Usikker på hvordan?' : 'Not sure how?'}
      </p>
      <h3 className="mt-1 text-xl font-semibold">{no ? 'Slik deler du, steg for steg' : 'How to share, step by step'}</h3>

      <ol className="mt-4 space-y-2.5 text-sm leading-relaxed">
        {steps.map((step, i) => (
          <li key={i} className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center bg-[#292b24] text-xs font-bold text-[#faf6ed]">
              {i + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>

      <p className="mt-4 border-l-2 border-[#b53e2d] bg-[#f1ecdf] px-4 py-3 text-xs leading-relaxed text-[#4f5046]">
        <strong className="text-[#292b24]">{no ? 'Viktig:' : 'Important:'}</strong>{' '}
        {no
          ? 'Facebook tar bare med lenken, ikke teksten, når du bruker Facebook-knappen. Kopier derfor teksten først og lim den inn selv. Rabatten virker bare når vennene dine åpner akkurat din lenke, så ikke del forsiden til gården.'
          : 'Facebook only keeps the link, not the text, when you use the Facebook button. So copy the text first and paste it yourself. The discount only works when friends open your own link, so do not share the farm’s front page.'}
      </p>

      <div className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#66675a]">
            {no ? 'Forslag til innlegg (endre gjerne)' : 'Suggested post (feel free to edit)'}
          </p>
          <button
            type="button"
            onClick={copyPost}
            className="inline-flex min-h-[44px] items-center gap-2 bg-[#b53e2d] px-4 py-2 text-sm font-bold text-[#faf6ed] transition hover:bg-[#963121]"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? (no ? 'Innlegget er kopiert!' : 'Post copied!') : (no ? 'Kopier innlegget' : 'Copy post')}</span>
          </button>
        </div>
        {copied && (
          <p role="status" className="mt-2 text-xs font-medium text-[#292b24]">
            {no ? 'Åpne Facebook eller en chat, hold fingeren i tekstfeltet og velg «Lim inn».' : 'Open Facebook or a chat, press and hold in the text field and choose “Paste”.'}
          </p>
        )}
        {error && <p role="status" className="mt-2 text-xs font-medium text-[#b53e2d]">{error}</p>}
        <p className="mt-3 select-all whitespace-pre-line break-words border border-[#d5cebf] bg-[#faf6ed] p-4 text-sm leading-relaxed">
          {post}
        </p>
      </div>
    </section>
  );
}
