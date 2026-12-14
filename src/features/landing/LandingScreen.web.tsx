import { useRef, useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Logo } from '@/shared/components/Logo';
import { Bento, Story, useVariant, VariantSwitcher } from './Prototype.web';
import { cssVars, PALETTE } from '@/shared/theme';

/**
 * fracx.vercel.app for signed-out visitors on the web: the demo film first, then the manual (each feature
 * with the real screen it lives on). Always dark, like the app's own screens in the pictures.
 * Screens show the demo workspace's sample data (public/site/*.webp); the film is public/site/fracx-demo.mp4.
 */
const SIGN_UP = '/login?mode=up';

export default function LandingScreen() {
  const film = useRef<HTMLVideoElement>(null);
  const [variant, setVariant] = useVariant();
  const go = (path: string) => (e: React.MouseEvent) => { e.preventDefault(); router.push(path as never); };
  const watch = (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById('demo')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    playWithSound();
  };
  // The film autoplays muted (browsers block sound until a tap); this restarts it with the narration and controls
  const [sound, setSound] = useState(false);
  const playWithSound = () => {
    const v = film.current;
    if (v) { v.muted = false; v.currentTime = 0; v.controls = true; v.play().catch(() => {}); setSound(true); }
  };

  const FILM = (
        <section id="demo" className={`mx-auto max-w-[1120px] px-5 ${variant === 'a' ? '' : 'mt-24 sm:mt-32'}`} aria-label="Demo video">
          <div className="fx-film relative overflow-hidden rounded-xl bg-surface">
            <video
              ref={film}
              className="block aspect-video w-full bg-canvas object-cover"
              src="/site/fracx-demo.mp4"
              poster="/site/fracx-demo-poster.webp"
              muted
              autoPlay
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
              <button type="button" onClick={playWithSound} className="fx-secondary fx-btn absolute bottom-3 right-3 h-10 gap-2 px-4 text-[14px] font-semibold sm:bottom-5 sm:right-5">
                <Ionicons name="volume-high" size={17} color={INK} /> Play with sound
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
        <section className={`mx-auto max-w-[1120px] px-5 pb-10 pt-16 sm:pt-24 ${variant === 'b' ? 'flex flex-col items-center text-center' : ''}`}>
          <h1 className="fx-balance max-w-[16ch] text-[44px] font-semibold leading-[1.02] tracking-[-0.035em] sm:text-[72px]">
            Shared costs, <span className="text-brand">settled fairly</span>
          </h1>
          <p className="mt-6 max-w-[56ch] text-[17px] leading-[1.6] text-muted sm:text-[19px]">
            Split a bill by who had what, send one link to the group chat, and settle up by scanning a QR.
          </p>
          <div className={`mt-9 flex flex-wrap items-center gap-3 ${variant === 'b' ? 'justify-center' : ''}`}>
            <a href={SIGN_UP} onClick={go(SIGN_UP)} className="fx-primary fx-btn h-11 px-6 text-[15px] font-semibold">Sign up free</a>
            <a href="#demo" onClick={watch} className="fx-secondary fx-btn h-11 gap-2 pl-5 pr-6 text-[15px] font-semibold">
              <PlayIcon /> Watch the demo
            </a>
          </div>
        </section>

        {variant === 'a' ? FILM : variant === 'b' ? <><Bento />{FILM}</> : <><Story />{FILM}</>}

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

        {variant === 'a' && (
          <>
        {/* The manual: one feature per row, its real screen beside it */}
        <div id="features" className="mx-auto mt-24 max-w-[1120px] px-5 sm:mt-32">
          <h2 className="fx-balance max-w-[20ch] text-[32px] font-semibold leading-tight tracking-[-0.025em] sm:text-[44px]">How fracX works, screen by screen</h2>
          <p className="mt-4 max-w-[60ch] text-[17px] leading-[1.6] text-muted">Everything below is in the app today, on the web and on the phone.</p>
        </div>

        <Feature
          id="by-item"
          title="Split a bill by who had what"
          shots={[{ src: '/site/item-editor.webp', alt: 'Editing a bill item by item: Thakali Set, Buff Momo, Lemon Tea, each with the people who had it' }, { src: '/site/portions.webp', alt: 'Lemon Tea split by portions: You 1, Priya 1, Sita 2, four of four portions' }]}
        >
          <p>Add each line from the bill with its quantity and price, then tap who had it. Shared a plate? Switch to portions: Sita had two of the four lemon teas, so she pays for two.</p>
          <List items={['VAT, service charge and discount are shared in proportion to what each person had', 'Equal, exact amounts, percentages, shares and adjustments when a bill doesn’t need items', 'More than one payer on the same bill']} />
        </Feature>

        <Feature
          id="scan"
          flip
          title="Scan the receipt instead of typing it"
          shots={[{ src: '/site/item-bill.webp', alt: 'A Thakali dinner of Rs 3,567.41 split by item: what each of four people owes, and the items they had' }]}
        >
          <p>Take a photo of the bill, or pick one from your gallery, including iPhone HEIC photos. fracX reads the items, prices, VAT and service charge on your device and fills in the bill for you to check.</p>
          <List items={['Text is recognised on the phone itself; the photo isn’t sent anywhere to be read', 'If the printed total doesn’t add up, it tells you which numbers to check', 'Each person sees their own items and their share of the extras']} />
        </Feature>

        <Feature
          id="balances"
          title="Who pays whom, in as few payments as possible"
          shots={[{ src: '/site/group.webp', alt: 'Pokhara Trip group: you are owed Rs 540.11, balances per person, Simplify debts on' }]}
        >
          <p>Every group keeps a running balance for each person. Turn on Simplify debts and fracX works out the fewest payments that clear everything, with the same totals.</p>
          <List items={['Groups for a flat, a trip or a lunch crew, plus one-on-one expenses with a friend', 'Friends without an account join as guests and can link their account later', 'Recurring bills such as rent and wifi add themselves each month']} />
        </Feature>

        <Feature
          id="pay"
          flip
          title="Settle up by scanning their QR"
          shots={[{ src: '/site/pay-qr.webp', alt: 'Pay Priya Gurung: her eSewa payment QR with Save and Share buttons' }]}
        >
          <p>Add the payment QR from your wallet or bank app to your profile once. When someone owes you, they open it in fracX and scan it with eSewa, Khalti or their bank app.</p>
          <List items={['fracX never takes or holds payments; the money goes straight to the person', 'The person who got paid confirms it, so balances only move when money actually arrived', 'Cash and bank transfers can be recorded too']} />
        </Feature>

        <Feature
          id="share"
          title="Send one link to the group chat"
          shots={[{ src: '/site/share-link.webp', alt: 'A shared balance link: who pays whom, and the QR of each person who paid' }]}
        >
          <p>Share balances turns a group into a link anyone can open, no account and no app needed. It shows who pays whom, what each person had item by item, and the QR of whoever paid.</p>
          <List items={['The link updates itself as expenses change', 'Stop sharing whenever you like and the link stops working', 'Paste it in Messenger, WhatsApp or Viber and it shows a proper preview']} />
        </Feature>

        <Feature
          id="insights"
          flip
          title="See where the money went"
          shots={[{ src: '/site/insights.webp', alt: 'Insights: your share Rs 57,389.46, owed to you and you owe, monthly spending and categories' }]}
        >
          <p>Insights adds up your share across every group: month by month, by category, and what is still outstanding either way.</p>
          <List items={['Activity keeps a record of every change: who added, edited or deleted what', 'Notifications for new expenses, payments to confirm, and groups you’re added to']} />
        </Feature>
          </>
        )}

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

      <VariantSwitcher value={variant} onChange={setVariant} />

      <footer>
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-muted">
          <span className="flex items-center gap-2"><span aria-hidden><Logo size={20} /></span> © {new Date().getFullYear()} fracX. All rights reserved.</span>
          <span className="flex gap-5">
            <a href="/login" onClick={go('/login')} className="hover:text-ink">Sign in</a>
            <a href="/privacy" onClick={go('/privacy')} className="hover:text-ink">Privacy policy</a>
          </span>
        </div>
      </footer>
    </div>
  );
}

function Feature({ id, title, shots, flip, children }: { id: string; title: string; shots: { src: string; alt: string }[]; flip?: boolean; children: ReactNode }) {
  return (
    <section id={id} className="mx-auto mt-24 grid max-w-[1120px] items-center gap-10 px-5 sm:mt-32 md:grid-cols-[1fr_1.05fr] md:gap-16">
      <div className={flip ? 'md:order-2' : ''}>
        <h3 className="fx-balance text-[26px] font-semibold leading-tight tracking-[-0.02em] sm:text-[32px]">{title}</h3>
        <div className="mt-4 space-y-5 text-[16px] leading-[1.65] text-muted">{children}</div>
      </div>
      <div className={`flex justify-center gap-4 ${flip ? 'md:order-1' : ''}`}>
        {shots.map((s, i) => (
          <img
            key={s.src}
            src={s.src}
            alt={s.alt}
            loading="lazy"
            width={382}
            height={784}
            className={`fx-phone w-[min(46%,260px)] rounded-[28px] bg-surface ${shots.length === 1 ? 'w-[min(78%,300px)]' : ''} ${i === 1 ? 'mt-16' : ''}`}
          />
        ))}
      </div>
    </section>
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

function List({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2.5">
      {items.map((t) => (
        <li key={t} className="flex gap-3">
          <span aria-hidden className="mt-[3px] shrink-0"><Ionicons name="checkmark" size={18} color={OWED} /></span>
          <span>{t}</span>
        </li>
      ))}
    </ul>
  );
}

// Nudged right a pixel: a triangle's visual centre sits left of its box
const PlayIcon = () => <span aria-hidden style={{ marginLeft: 1, display: 'inline-flex' }}><Ionicons name="play" size={15} color={INK} /></span>;
// The site is always dark, whatever the app theme: icon colours are the dark palette's, given directly
const INK = PALETTE.dark.ink;
const OWED = PALETTE.dark.owed;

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
  ['Works offline', 'Add expenses with no signal on a trek. They sync when you’re back online, and nothing is lost.'],
  ['Comments', 'Ask “was this the dinner or the lunch?” on the expense itself, where everyone in it can see.'],
  ['Export and import', 'Download every expense as CSV, or a full backup. Moving accounts? Import the backup into the new one.'],
  ['On your computer too', 'The same account on the web with a full desktop layout: tables, search with ⌘K and settings in one place.'],
];

const FAQ: [string, string][] = [
  ['Is fracX free?', 'Yes. There are no ads and no daily limits on expenses.'],
  ['Do my friends need an account?', 'No. Add them as guests, and send the group a balance link: anyone with the link can see who owes what and scan the right QR, without signing up.'],
  ['Does fracX handle the money?', 'No. fracX keeps the ledger; you pay each other with your own wallet or bank app by scanning the payment QR. The person paid confirms it in fracX.'],
  ['Which currency does it use?', 'Nepali rupees, to the paisa.'],
  ['Is there a phone app?', 'The iPhone and Android apps are in testing. You can use fracX in your phone’s browser or on a computer today, with the same account.'],
  ['Who can see my expenses?', 'Only the people in the group or the expense. A balance link shows only that group or friend, and stops working when you stop sharing it.'],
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
