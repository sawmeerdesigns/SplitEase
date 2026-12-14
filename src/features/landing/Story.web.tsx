import { useEffect, useRef, useState } from 'react';

// The website's story section. Research behind it: docs/research/landing-page-patterns.md
type Shot = { src: string; alt: string };
const STEPS: { title: string; line: string; shot: Shot }[] = [
  { title: 'Four friends, one Thakali dinner', line: 'Add each line of the Rs 3,567.41 bill, or scan the receipt and check what it read.', shot: { src: '/site/item-editor.webp', alt: 'The Thakali Kitchen bill item by item: Thakali Set, Buff Momo, Lemon Tea' } },
  { title: 'Sita had two of the lemon teas', line: 'Switch a shared item to portions. Four cups, Rs 80 each, two of them hers.', shot: { src: '/site/portions.webp', alt: 'Lemon Tea split by portions: You 1, Priya 1, Rohan 0, Sita 2' } },
  { title: 'Everyone pays for what they had', line: 'VAT and service charge follow each person’s share, down to the paisa.', shot: { src: '/site/item-bill.webp', alt: 'The dinner split by item: what each of four people owes' } },
  { title: 'Three payments settle the trip', line: 'Simplify debts works out who pays whom across every bill, with the same totals.', shot: { src: '/site/group.webp', alt: 'Pokhara Trip balances with Simplify debts on' } },
  { title: 'One link for the group chat', line: 'Share balances turns the trip into a page anyone can open: who pays whom, item by item, and each payer’s QR. No account, no app.', shot: { src: '/site/share-link.webp', alt: 'The Pokhara Trip link: who pays whom, and Priya Gurung’s eSewa QR' } },
  { title: 'Paid by QR, confirmed by Priya', line: 'Scan her eSewa QR in fracX or from the link. fracX never touches the money.', shot: { src: '/site/pay-qr.webp', alt: 'Pay Priya Gurung: her eSewa payment QR' } },
];

/** One dinner bill told in six steps; on wide screens the phone stays put and its screen follows the story. */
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
