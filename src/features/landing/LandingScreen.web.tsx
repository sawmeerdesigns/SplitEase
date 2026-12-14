import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Logo } from '@/shared/components/Logo';
import { OPERATOR } from '@/features/legal';
import { Story } from './Story.web';
import { cssVars, PALETTE } from '@/shared/theme';

/**
 * fracx.vercel.app for signed-out visitors on the web: one dinner bill told on scroll (the phone's screen follows
 * the story), then the demo film with its narration. Always dark, like the app's own screens in the pictures.
 * Screens show the demo workspace's sample data (public/site/*.webp); the film is public/site/fracx-demo.mp4.
 */
const SIGN_UP = '/login?mode=up';

export default function LandingScreen() {
  const film = useRef<HTMLVideoElement>(null);
  const go = (path: string) => (e: React.MouseEvent) => { e.preventDefault(); router.push(path as never); };
  const watch = (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById('demo')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    playWithSound();
  };
  // Browsers only allow sound after the visitor has tapped the page. Once they have, the film starts with its
  // narration when it scrolls into view; before that it plays muted under a "Play with sound" button.
  const [sound, setSound] = useState(false);
  const playWithSound = () => {
    const v = film.current;
    if (!v) return;
    v.muted = false; v.currentTime = 0; v.controls = true;
    v.play().then(() => setSound(true), () => { v.muted = true; v.controls = false; v.play().catch(() => {}); });
  };
  useEffect(() => {
    const v = film.current;
    if (!v || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) { if (!v.muted) v.pause(); return; } // narration doesn't follow you down the page
      if (v.muted && navigator.userActivation?.hasBeenActive) playWithSound();
      else v.play().catch(() => {});
    }, { threshold: 0.6 });
    io.observe(v);
    return () => io.disconnect();
  }, []);

  const FILM = (
        <section id="demo" className="mx-auto mt-24 max-w-[1120px] scroll-mt-24 px-5 sm:mt-32" aria-label="Demo video">
          <div className="fx-film relative overflow-hidden rounded-xl bg-surface">
            <video
              ref={film}
              className="block aspect-video w-full bg-canvas object-cover"
              src="/site/fracx-demo.mp4"
              poster="/site/fracx-demo-poster.webp"
              muted
              loop
              playsInline
              preload="metadata"
              title="fracX demo"
              aria-label="fracX demo film: splitting a dinner bill by item, sharing the balances and paying by QR"
              aria-describedby="demo-transcript"
            >
              Your browser can’t play this video. The narration is below.
            </video>
            {!sound && (
              <button type="button" onClick={playWithSound} aria-label="Play the demo with sound" className="absolute inset-0 flex items-center justify-center bg-canvas/25">
                <span className="fx-primary fx-btn h-12 gap-2 px-6 text-[16px] font-semibold"><Ionicons name="volume-high" size={19} color={PALETTE.dark.canvas} /> Play with sound</span>
              </button>
            )}
          </div>
          <p className="mt-3 text-center text-[13px] text-muted">Screens show the demo workspace’s sample people and amounts.</p>
          <p id="demo-transcript" className="sr-only">Narration: {NARRATION}</p>
        </section>
  );

  return (
    <div style={cssVars('dark')} className="fx-site h-full overflow-y-auto bg-canvas text-ink selection:bg-brand/40">
      <style>{SITE_CSS}</style>

      <header className="sticky top-0 z-10 bg-canvas/90 backdrop-blur">
        <nav className="mx-auto flex h-16 max-w-[1120px] items-center justify-between px-5" aria-label="Main">
          <a href="/" className="flex items-center gap-2.5 rounded-lg" aria-label="fracX home">
            <span aria-hidden><Logo size={30} /></span>
            <span className="text-[19px] font-semibold tracking-tight">fracX</span>
          </a>
          <div className="flex items-center gap-1 sm:gap-2">
            <a href="#features" className="hidden rounded-lg px-3 py-2 text-sm text-muted hover:text-ink md:inline">Features</a>
            <a href="#demo" onClick={watch} className="hidden rounded-lg px-3 py-2 text-sm text-muted hover:text-ink md:inline">Demo</a>
            <a href="#faq" className="hidden rounded-lg px-3 py-2 text-sm text-muted hover:text-ink md:inline">Questions</a>
            <a href="/login" onClick={go('/login')} className="rounded-lg px-3 py-2 text-sm text-ink hover:bg-surface-2">Sign in</a>
            <a href={SIGN_UP} onClick={go(SIGN_UP)} className="fx-secondary fx-btn h-9 px-4 text-sm font-semibold">Sign up</a>
          </div>
        </nav>
      </header>

      <main>
        {/* The thesis: what it is, the two ways in, then the film itself */}
        <section className="mx-auto max-w-[1120px] px-5 pb-10 pt-16 sm:pt-24">
          <h1 className="fx-balance max-w-[16ch] text-[44px] font-semibold leading-[1.02] tracking-[-0.035em] sm:text-[72px]">
            Shared costs, <span className="text-brand">settled fairly</span>
          </h1>
          <p className="mt-6 max-w-[56ch] text-[17px] leading-[1.6] text-muted sm:text-[19px]">
            Split a bill by who had what, send one link to the group chat, and settle up by scanning a QR.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <a href={SIGN_UP} onClick={go(SIGN_UP)} className="fx-primary fx-btn h-11 px-6 text-[15px] font-semibold">Sign up free</a>
            <a href="#demo" onClick={watch} className="fx-secondary fx-btn h-11 gap-2 pl-5 pr-6 text-[15px] font-semibold">
              <PlayIcon /> Watch the demo
            </a>
          </div>
        </section>

        <Story />
        {FILM}

        <section className="mx-auto mt-20 max-w-[1120px] px-5 sm:mt-24" aria-labelledby="promise">
          <h2 id="promise" className="sr-only">What fracX promises</h2>
          <ul className="grid gap-4 sm:grid-cols-3">
            {PROMISES.map(([t, d]) => (
              <li key={t} className="rounded-xl bg-surface px-6 py-6">
                <p className="text-[18px] font-semibold">{t}</p>
                <p className="mt-1.5 text-[15px] leading-[1.6] text-muted">{d}</p>
              </li>
            ))}
          </ul>
        </section>

        <MoneyFlow />

        <section id="more" className="mx-auto mt-28 max-w-[1120px] px-5 sm:mt-36">
          <h2 className="text-[28px] font-semibold tracking-[-0.02em] sm:text-[36px]">And the rest of the manual</h2>
          <div className="mt-8 overflow-hidden rounded-xl bg-surface">
            <img src="/site/desktop.webp" alt="fracX on a computer: the Pokhara Trip group with balances and expenses in a table" className="block w-full" loading="lazy" width={1388} height={868} />
          </div>
          <dl className="mt-12 grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {MORE.map(([t, d]) => (
              <div key={t}>
                <dt className="text-[16px] font-semibold">{t}</dt>
                <dd className="mt-2 text-[15px] leading-[1.6] text-muted">{d}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="faq" className="mx-auto mt-28 max-w-[760px] px-5 sm:mt-36">
          <h2 className="text-[28px] font-semibold tracking-[-0.02em] sm:text-[36px]">Questions</h2>
          <div className="mt-8 divide-y divide-line">
            {FAQ.map(([q, a]) => (
              <details key={q} className="fx-faq group py-5 first:pt-0 last:pb-0">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 rounded-md text-[17px] font-medium">
                  {q}
                  <span className="fx-chev" aria-hidden><Ionicons name="chevron-down" size={18} color={PALETTE.dark.muted} /></span>
                </summary>
                <p className="mt-3 max-w-[62ch] text-[15px] leading-[1.65] text-muted">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mx-auto mt-28 max-w-[1120px] px-5 pb-24 sm:mt-36">
          <div className="rounded-xl bg-surface px-6 py-14 text-center sm:py-20">
            <div className="mx-auto mb-6 w-fit" aria-hidden><Logo size={56} /></div>
            <h2 className="fx-balance mx-auto max-w-[18ch] text-[32px] font-semibold leading-tight tracking-[-0.025em] sm:text-[48px]">Start your first group tonight</h2>
            <p className="mx-auto mt-4 max-w-[46ch] text-[17px] leading-[1.6] text-muted">Sign up with Google or email. Add your flatmates or friends, and split the next bill as it happens.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <a href={SIGN_UP} onClick={go(SIGN_UP)} className="fx-primary fx-btn h-11 px-6 text-[15px] font-semibold">Sign up free</a>
              <a href="#demo" onClick={watch} className="fx-secondary fx-btn h-11 gap-2 pl-5 pr-6 text-[15px] font-semibold"><PlayIcon /> Watch the demo</a>
            </div>
          </div>
        </section>
      </main>

      <footer>
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-muted">
          <span className="flex flex-col gap-1">
            <span className="flex items-center gap-2"><span aria-hidden><Logo size={20} /></span> © {new Date().getFullYear()} fracX, run by {OPERATOR.name}</span>
            <span>{OPERATOR.address}</span>
          </span>
          <span className="flex flex-wrap gap-5">
            {([['About', '/about'], ['Contact', '/contact'], ['Terms', '/terms'], ['Privacy policy', '/privacy'], ['Sign in', '/login']] as const).map(([label, href]) => (
              <a key={href} href={href} onClick={go(href)} className="hover:text-ink">{label}</a>
            ))}
          </span>
        </div>
      </footer>
    </div>
  );
}

/** How money moves: fracX keeps the ledger, people pay each other directly. The worry it answers: is this a wallet? */
function MoneyFlow() {
  const steps: [string, string, string][] = [
    ['receipt', 'You add the bill', 'fracX works out each person’s share, to the paisa.'],
    ['people', 'Everyone sees who owes whom', 'In the app, or from one link with no account.'],
    ['qr-code', 'They pay you directly', 'By scanning your eSewa, Khalti or bank QR. You confirm, the balance clears.'],
  ];
  return (
    <section id="money" className="mx-auto mt-28 max-w-[1120px] px-5 sm:mt-36" aria-labelledby="money-title">
      <h2 id="money-title" className="fx-balance max-w-[22ch] text-[28px] font-semibold tracking-[-0.02em] sm:text-[36px]">fracX keeps the ledger. The money goes straight to your friends.</h2>
      <ol className="mt-10 grid gap-10 sm:grid-cols-3 sm:gap-8">
        {steps.map(([icon, t, d]) => (
          <li key={t}>
            <span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-xl bg-surface"><Ionicons name={`${icon}-outline` as never} size={22} color={INK} /></span>
            <p className="mt-5 text-[17px] font-semibold">{t}</p>
            <p className="mt-1.5 max-w-[34ch] text-[15px] leading-[1.6] text-muted">{d}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

// Nudged right a pixel: a triangle's visual centre sits left of its box
const PlayIcon = () => <span aria-hidden style={{ marginLeft: 1, display: 'inline-flex' }}><Ionicons name="play" size={15} color={INK} /></span>;
// The site is always dark, whatever the app theme: icon colours are the dark palette's, given directly
const INK = PALETTE.dark.ink;

const PROMISES: [string, string][] = [
  ['No ads', 'Nothing between you and your balances.'],
  ['No daily limits', 'Add as many expenses as the trip needs.'],
  ['Friends don’t need an account', 'They see what they owe from one link.'],
];

// The film's voiceover, word for word: the video's text alternative
const NARRATION = 'Four friends. One bill. Who pays what? Who had the lemon tea? Add each line of the bill, then tap who had it. Sita had two. Shared a plate? Count portions, eighty rupees a cup. Everyone pays for what they had. VAT and service charge, shared in proportion. Fewest payments, same totals. fracX works out who pays whom. One link for the group chat. Anyone can open it. No account needed. Scan their QR. Settled. Pay with eSewa, Khalti or your bank app. fracX. Shared costs, settled fairly. Sign up free.';

const MORE: [string, string][] = [
  ['Guests', 'Add someone by name when they have no account. When they sign up, link the guest and their history moves with them.'],
  ['Describe an expense', 'Type or say “Momo 1200, I paid, split with Ram and Sita” and fracX drafts the expense for you to confirm.'],
  ['Works offline', 'Add expenses with no signal on a trek. They’re kept on your phone and sync when you’re back online.'],
  ['Comments', 'Ask “was this the dinner or the lunch?” on the expense itself, where everyone in it can see.'],
  ['Export and import', 'Download every expense as CSV, or a full backup. Moving accounts? Import the backup into the new one.'],
  ['On your computer too', 'The same account on the web with a full desktop layout: tables, search with ⌘K and settings in one place.'],
];

const FAQ: [string, string][] = [
  ['Is fracX free?', 'Yes. There are no ads and no daily limits on expenses.'],
  ['Do my friends need an account?', 'No. Add them as guests, and send the group a balance link: anyone with the link can see who owes what and scan the right QR, without signing up.'],
  ['Does fracX handle the money?', 'No. fracX keeps the ledger; you pay each other with your own wallet or bank app by scanning the payment QR. The person paid confirms it in fracX.'],
  ['Which currency does it use?', 'Nepali rupees by default, to the paisa. A group can use another currency too, such as Indian rupees, US dollars or euros.'],
  ['Is there a phone app?', 'The iPhone and Android apps are in testing. You can use fracX in your phone’s browser or on a computer today, with the same account.'],
  ['Who can see my expenses?', 'Only the people in the group or the expense. A balance link shows only that group or friend, and stops working when you stop sharing it. Receipt photos on a link can be opened by anyone with it for 2 hours after you share it; after that, only people in the group, signed in.'],
  ['Can I bring my data from another account?', 'Yes. Download the JSON backup in the old account’s settings, then import it in the new one. It comes in as a copy, with everyone else as guests.'],
];

// Bits Tailwind classes can't say: balanced headings, the primary button in the brand's light-on-dark
// treatment, focus rings in the palette, the FAQ toggle, and the one motion: screens rising into place.
const SITE_CSS = `
.fx-site { scroll-behavior: smooth; -webkit-font-smoothing: antialiased; font-family: Manrope_400Regular, ui-sans-serif, system-ui, sans-serif; font-variant-numeric: tabular-nums; font-synthesis: none; }
.fx-site .font-medium { font-family: Manrope_500Medium, ui-sans-serif, system-ui, sans-serif; font-weight: normal; }
.fx-site .font-semibold, .fx-site h1, .fx-site h2, .fx-site h3 { font-family: Manrope_700Bold, ui-sans-serif, system-ui, sans-serif; font-weight: normal; }
.fx-site h1 { font-family: Manrope_800ExtraBold, ui-sans-serif, system-ui, sans-serif; }
.fx-btn { display: inline-flex; align-items: center; justify-content: center; border-radius: 8px; white-space: nowrap; }
.fx-btn:active { transform: scale(.97); }
@media (prefers-reduced-motion: reduce) { .fx-btn, .fx-btn:hover, .fx-btn:active { transform: none; transition: none; } }
.fx-site ::selection { background: rgb(var(--brand) / 0.4); }
.fx-balance { text-wrap: balance; }
.fx-primary { background: rgb(var(--ink)); color: rgb(var(--canvas)); transition: transform .2s cubic-bezier(0.2,0,0,1), background .2s; }
.fx-primary:hover { background: rgb(var(--ink) / 0.9); }
.fx-secondary { background: rgb(var(--surface-2)); color: rgb(var(--ink)); transition: background .2s, transform .2s cubic-bezier(0.2,0,0,1); }
.fx-secondary:hover { background: rgb(var(--line)); }
.fx-site a:focus-visible, .fx-site summary:focus-visible { outline: 2px solid rgb(var(--brand)); outline-offset: 2px; }
.fx-film { box-shadow: 0 30px 80px -30px rgb(0 0 0 / 0.7); }
.fx-phone, .fx-shadow { box-shadow: 0 24px 60px -24px rgb(0 0 0 / 0.75); }
.fx-faq summary::-webkit-details-marker { display: none; }
.fx-faq[open] .fx-chev { transform: rotate(180deg); }
.fx-chev { display: inline-flex; transition: transform .25s cubic-bezier(0.2,0,0,1); }
@supports (animation-timeline: view()) {
  @media (prefers-reduced-motion: no-preference) {
    .fx-phone { animation: fx-rise linear both; animation-timeline: view(); animation-range: entry 0% cover 30%; }
    @keyframes fx-rise { from { transform: translateY(48px) scale(.97); opacity: .35; } to { transform: none; opacity: 1; } }
  }
}
.fx-site::-webkit-scrollbar { width: 10px; }
.fx-site::-webkit-scrollbar-thumb { background: rgb(var(--line)); border-radius: 10px; border: 2px solid rgb(var(--canvas)); }
`;
