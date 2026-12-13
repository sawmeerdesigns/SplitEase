import { useEffect, useRef, useState } from 'react';

/**
 * Website design variations, chosen with a switcher that only exists on the dev server (localhost).
 * Production builds always show the approved one, VARIANT_LIVE. Research: docs/research/landing-page-patterns.md
 */
export type Variant = 'a' | 'b' | 'c';
export const VARIANT_LIVE: Variant = 'a';
const NAMES: Record<Variant, string> = { a: 'Film first', b: 'Bento of screens', c: 'One dinner, scroll-told' };
const KEY = 'fx-site-variant';

export function useVariant(): [Variant, (v: Variant) => void] {
  const [v, setV] = useState<Variant>(() => {
    if (!__DEV__ || typeof window === 'undefined') return VARIANT_LIVE;
    const q = new URLSearchParams(window.location.search).get('v');
    const saved = q ?? window.localStorage.getItem(KEY);
    return saved === 'a' || saved === 'b' || saved === 'c' ? saved : VARIANT_LIVE;
  });
  const set = (n: Variant) => { window.localStorage.setItem(KEY, n); setV(n); };
  return [v, set];
}

/** The prototype control: bottom left, dev server only. */
export function VariantSwitcher({ value, onChange }: { value: Variant; onChange: (v: Variant) => void }) {
  if (!__DEV__) return null;
  return (
    <div role="radiogroup" aria-label="Design variation (prototype, localhost only)" className="fixed bottom-4 left-4 z-50 flex gap-1 rounded-xl bg-surface-2/95 p-1 shadow-2xl backdrop-blur">
      {(Object.keys(NAMES) as Variant[]).map((k) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={value === k}
          onClick={() => onChange(k)}
          className={`fx-btn h-9 px-3 text-[13px] ${value === k ? 'bg-ink font-semibold text-canvas' : 'text-muted hover:text-ink'}`}
        >
          {k.toUpperCase()}<span className="ml-1.5 hidden sm:inline">{NAMES[k]}</span>
        </button>
      ))}
    </div>
  );
}

type Shot = { src: string; alt: string };
// A wide, one-row tile: caption on the left, the screen rising on the right
const wide = (cls: string) => cls.includes('col-span-2') && !cls.includes('row-span-2');

/** B: a bento of real screens, each rising out of its own tile under a short caption. */
export function Bento() {
  const tiles: { title: string; line: string; shot: Shot; cls: string }[] = [
    { title: 'Split by who had what', line: 'Each line of the bill, tapped to the people who had it.', cls: 'md:col-span-2 md:row-span-2', shot: { src: '/site/item-editor.webp', alt: 'Editing a bill item by item: Thakali Set, Buff Momo, Lemon Tea, each with the people who had it' } },
    { title: 'Count shared plates', line: 'Sita had two of the four teas, so she pays for two.', cls: 'md:row-span-2', shot: { src: '/site/portions.webp', alt: 'Lemon Tea split by portions: You 1, Priya 1, Sita 2' } },
    { title: 'Pay by their QR', line: 'eSewa, Khalti or any bank app. Straight to them.', cls: 'md:row-span-2', shot: { src: '/site/pay-qr.webp', alt: 'Pay Priya Gurung: her eSewa payment QR' } },
    { title: 'Fewest payments', line: 'Simplify debts keeps the totals, cuts the transfers.', cls: 'md:col-span-2', shot: { src: '/site/group.webp', alt: 'Pokhara Trip group with balances per person and Simplify debts on' } },
    { title: 'One link for the chat', line: 'Anyone can open it. No account, no app.', cls: 'md:col-span-2', shot: { src: '/site/share-link.webp', alt: 'A shared balance link: who pays whom, and the QR of each person who paid' } },
  ];
  return (
    <section id="features" aria-label="What fracX does" className="mx-auto mt-14 grid max-w-[1120px] gap-4 px-5 md:auto-rows-[300px] md:grid-cols-4">
      {tiles.map((t) => (
        <figure key={t.title} className={`fx-tile relative h-[420px] overflow-hidden rounded-xl bg-surface md:h-auto ${t.cls}`}>
          <figcaption className={`relative z-[1] px-6 pt-6 ${wide(t.cls) ? 'max-w-[34ch] md:max-w-[22ch] md:pt-8' : 'max-w-[34ch]'}`}>
            <span className="block text-[17px] font-semibold">{t.title}</span>
            <span className="mt-1 block text-[15px] leading-[1.5] text-muted">{t.line}</span>
          </figcaption>
          <img src={t.shot.src} alt={t.shot.alt} loading="lazy" width={382} height={784} className={`fx-phone absolute inset-x-0 top-[150px] mx-auto w-[min(70%,280px)] rounded-[28px] bg-surface-2 ${wide(t.cls) ? 'md:left-auto md:right-10 md:top-8 md:mx-0 md:w-[230px]' : ''}`} />
        </figure>
      ))}
    </section>
  );
}

const STEPS: { title: string; line: string; shot: Shot }[] = [
  { title: 'Four friends, one Thakali dinner', line: 'Add each line of the Rs 3,567.41 bill, or scan the receipt and check what it read.', shot: { src: '/site/item-editor.webp', alt: 'The Thakali Kitchen bill item by item: Thakali Set, Buff Momo, Lemon Tea' } },
  { title: 'Sita had two of the lemon teas', line: 'Switch a shared item to portions. Four cups, Rs 80 each, two of them hers.', shot: { src: '/site/portions.webp', alt: 'Lemon Tea split by portions: You 1, Priya 1, Rohan 0, Sita 2' } },
  { title: 'Everyone pays for what they had', line: 'VAT and service charge follow each person’s share, down to the paisa.', shot: { src: '/site/item-bill.webp', alt: 'The dinner split by item: what each of four people owes' } },
  { title: 'Three payments settle the trip', line: 'Simplify debts works out who pays whom across every bill, with the same totals.', shot: { src: '/site/group.webp', alt: 'Pokhara Trip balances with Simplify debts on' } },
  { title: 'Paid by QR, confirmed by Priya', line: 'Scan her eSewa QR, or send the group one link. fracX never touches the money.', shot: { src: '/site/pay-qr.webp', alt: 'Pay Priya Gurung: her eSewa payment QR' } },
];

/** C: one dinner bill told in five steps; on wide screens the phone stays put and its screen follows the story. */
export function Story() {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLLIElement | null)[]>([]);
  useEffect(() => {
    // The site scrolls inside its own container, so measure against that: the step nearest its middle is the one told
    const scroller = refs.current[0]?.closest('.fx-site');
    if (!scroller) return;
    const update = () => {
      const mid = scroller.getBoundingClientRect().top + scroller.clientHeight / 2;
      let best = 0, dist = Infinity;
      refs.current.forEach((el, i) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        const d = Math.abs(r.top + r.height / 2 - mid);
        if (d < dist) { dist = d; best = i; }
      });
      setActive(best);
    };
    update();
    scroller.addEventListener('scroll', update, { passive: true });
    return () => scroller.removeEventListener('scroll', update);
  }, []);
  return (
    <section id="features" aria-label="One dinner bill, start to settled" className="mx-auto mt-10 grid max-w-[1120px] gap-12 px-5 md:grid-cols-[1fr_380px] md:gap-20">
      <ol className="md:py-[18vh]">
        {STEPS.map((s, i) => (
          <li key={s.title} ref={(el) => { refs.current[i] = el; }} data-step={i} className="flex min-h-0 flex-col justify-center pb-16 md:min-h-[64vh] md:pb-0">
            <img src={s.shot.src} alt={s.shot.alt} loading="lazy" width={382} height={784} className="fx-phone mb-8 w-[min(78%,300px)] self-center rounded-[28px] bg-surface md:hidden" />
            <h3 className={`fx-balance text-[26px] font-semibold leading-tight tracking-[-0.02em] transition-colors duration-300 sm:text-[34px] ${active === i ? 'text-ink' : 'md:text-muted'}`}>{s.title}</h3>
            <p className="mt-3 max-w-[44ch] text-[17px] leading-[1.6] text-muted">{s.line}</p>
          </li>
        ))}
      </ol>
      <div className="hidden md:block">
        <div className="sticky top-[12vh] h-[76vh] max-h-[784px]">
          {STEPS.map((s, i) => (
            <img key={s.shot.src} src={s.shot.src} alt={i === active ? s.shot.alt : ''} aria-hidden={i !== active} width={382} height={784}
              className="fx-shadow absolute inset-x-0 mx-auto h-full w-auto rounded-[32px] bg-surface transition-[opacity,transform] duration-500"
              style={{ opacity: i === active ? 1 : 0, transform: i === active ? 'none' : `translateY(${i < active ? -16 : 16}px) scale(.98)` }} />
          ))}
        </div>
      </div>
    </section>
  );
}
