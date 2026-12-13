# How bill-splitting and money apps design their websites

Research for the fracX info site, 2026-12-14. Pages were fetched on that date; revolut.com and cash.app refused the fetch, so they are left out.

## Patterns worth taking

1. **Short headline, one plain subline.** 4 to 9 words: "More moments. Zero math." (tricount.com), "Split bills, not friendships" (splid.app/english), "Send money globally for less" (wise.com).
2. **One primary call to action, one quiet secondary.** Splitwise: Sign up only. Spliit: "Create a group" plus a quieter link. Linear: "Get started" plus "Request a demo".
3. **Web sign-up first, apps second.** Splitwise, Monzo, Wise and YNAB lead with web sign-up; store badges come later. Fits fracX, whose phone apps are still in testing.
4. **The real product in the hero.** Copilot shows its dashboard, Wise a live calculator, Splid an app screen.
5. **Feature rows: heading, one line, one real screen.** Splitwise (four rows), Splid, Arc (realistic sample content).
6. **A dense "everything else" grid after the main features.** Splitwise "The whole nine yards", Copilot "A few more things".
7. **Trust from plain promises, not numbers.** "Free. No ads. No limits." (tricount.com), "No ads. No account. Open Source." (spliit.app), "We never sell your financial data" (copilot.money).
8. **Explain how money moves.** Venmo (fees, security), Cino (how the card and ledger work), Wise (how money is held). For fracX: it never holds money; you pay with eSewa, Khalti or your bank by QR.
9. **FAQ near the bottom, right before the last ask.** Venmo, Spliit, Cino, Arc.
10. **The ask at the top and the bottom, plus a sticky header** with anchor links; footer with privacy, copyright and contact.

## Page order adopted for fracX

Sticky header, hero, promises, demo film, feature rows, how money moves, the rest of the manual, questions, closing sign-up, footer.

## Variations (switch on localhost with the prototype control, bottom left)

- **A, Film first** (the current page, refined): hero text, then the film, then feature rows.
- **B, Bento of real screens:** centred hero over a grid of real screens with short captions; the film follows.
- **C, One dinner, scroll-told:** a sticky phone beside five short steps of one Thakali dinner bill (the demo workspace's own sample data).

## Avoided on purpose

Invented user counts, ratings, testimonials or press logos; store badges for apps not yet in stores; words that suggest fracX holds money (wallet, top up); more than two calls to action in one view; em dashes, eyebrow labels, bordered cards, pill badges, divider rules between sections; Inter, Geist, Space Grotesk; lucide icons; device-frame chrome or invented UI.
