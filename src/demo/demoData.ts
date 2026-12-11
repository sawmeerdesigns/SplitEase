import type { Activity, AppNotification, Currency, Expense, Group, PaymentProfile, Recurrence, Settlement, SplitInput, SplitMode, User, Category } from '@/core/types';
import { DEMO_QR_DATA_URI } from './demoQr';
import { allocate, calculateSplit } from '@/core/splitting/splitCalculator';
import { calculateItemSplit } from '@/core/splitting/itemSplit';
import { detectCategory } from '@/core/categories/categories';
import { formatMoney, fxRate } from '@/core/money/currency';
import { uid } from '@/core/ids/id';

export const DEMO_ME = 'demo-me';


const ago = (days: number) => new Date(Date.now() - days * 86400000).toISOString();

export function buildDemoWorkspace() {
  const users: User[] = [
    { id: DEMO_ME, name: 'Aarav Shrestha', email: 'you@splitease.demo', color: '#0F766E' },
    { id: 'demo-priya', name: 'Priya Gurung', email: 'priya@splitease.demo', color: '#DB2777' },
    { id: 'demo-rohan', name: 'Rohan Mehta', email: 'rohan@splitease.demo', color: '#2563EB' },
    { id: 'demo-sita', name: 'Sita Karki', email: 'sita@splitease.demo', color: '#9333EA' },
    { id: 'demo-bikash', name: 'Bikash Thapa', email: 'bikash@splitease.demo', color: '#EA580C' },
    { id: 'demo-emma', name: 'Emma Wilson', email: 'emma@splitease.demo', color: '#0891B2' },
  ];
  const [me, priya, rohan, sita, bikash, emma] = users.map((u) => u.id);
  // Demo guests (people without an account). One shares Priya's first name, to show how pickers tell them apart.
  const hari = 'demo-guest-hari', priyaGuest = 'demo-guest-priya';
  users.push(
    { id: hari, name: 'Hari Thapa', email: '', color: '#4F46E5', guest: { createdBy: me, note: 'Sita’s cousin, no app (demo guest)' } },
    { id: priyaGuest, name: 'Priya', email: '', color: '#DB2777', guest: { createdBy: me, note: 'Yoga class friend (demo guest)' } },
  );

  const group = (name: string, emoji: string, color: string, memberIds: string[], currency: Currency, days: number, simplifyDebts = true): Group =>
    ({ id: uid(), name, emoji, color, memberIds, currency, simplifyDebts, createdAt: ago(days), createdBy: me });

  const trip = group('Pokhara Trip', 'compass', '#0EA5E9', [me, priya, rohan, sita], 'NPR', 40);
  const flat = group('Flat 4B', 'home', '#8B5CF6', [me, bikash, sita], 'NPR', 120, false);
  const goa = group('Goa Weekend', 'umbrella', '#F59E0B', [me, rohan, priya], 'NPR', 25);
  goa.createdBy = rohan; // Rohan started it and added you (see the member_added notification)
  const lunch = group('Office Lunch Club', 'restaurant', '#10B981', [me, bikash, priya], 'NPR', 60);
  const trek = group('Mustang Trek', 'compass', '#F43F5E', [me, sita, hari, priyaGuest], 'NPR', 18);

  const expenses: Expense[] = [];
  const add = (o: {
    g: Group | null; desc: string; amt: number; cur?: Currency; orig?: Currency; payers: [string, number][];
    mode?: SplitMode; inputs?: [string, number][]; days: number; cat?: Category; recurring?: Recurrence; notes?: string;
  }) => {
    // NPR only for now: amounts written in another currency are converted at the reference rate.
    const currency: Currency = 'NPR';
    const amount = Math.round(o.amt * 100 * fxRate(o.orig ?? o.cur ?? 'NPR', currency));
    const mode = o.mode ?? 'equal';
    const members = o.g?.memberIds ?? o.inputs!.map(([id]) => id);
    const inputs: SplitInput[] = members.map((id) => {
      const hit = o.inputs?.find(([u]) => u === id);
      const minorInput = mode === 'exact' || mode === 'adjust';
      return { userId: id, value: hit ? (minorInput ? hit[1] * 100 : hit[1]) : 0, included: mode !== 'equal' || !o.inputs || !!hit };
    });
    const { splits, error } = calculateSplit(amount, mode, inputs);
    if (error) throw new Error(`demo data: ${o.desc}: ${error}`);
    const paid = allocate(amount, o.payers.map(([, w]) => w));
    const payers = o.payers.map(([userId], i) => ({ userId, amount: paid[i] }));
    expenses.push({
      id: uid(), groupId: o.g?.id ?? null, description: o.desc, category: o.cat ?? detectCategory(o.desc) ?? 'general',
      amount, currency, originalAmount: amount, originalCurrency: currency, exchangeRate: 1,
      payers, splits, splitMode: mode, splitInputs: inputs, date: ago(o.days), notes: o.notes ?? '', receiptUri: null,
      recurring: o.recurring ?? 'none', lastRecurredAt: o.recurring && o.recurring !== 'none' ? ago(o.days) : undefined,
      comments: [], createdBy: users.find((u) => u.id === o.payers[0][0])?.guest ? me : o.payers[0][0], // guests can't add expenses
    });
  };

  // Pokhara Trip — multi-payer, every split mode
  add({ g: trip, desc: 'Hotel Barahi 2 nights', amt: 24000, payers: [[me, 1]], days: 35 });
  add({ g: trip, desc: 'Paragliding Sarangkot', amt: 340, orig: 'USD', payers: [[priya, 1]], days: 34, notes: 'Rs. 11,603 per person, paid by card' });
  add({ g: trip, desc: 'Dinner at Moondance', amt: 8600, payers: [[rohan, 6000], [sita, 2600]], mode: 'adjust', inputs: [[rohan, 1200]], days: 34, notes: '+1200 for Rohan’s extra drinks' });
  add({ g: trip, desc: 'Taxi from airport', amt: 1600, payers: [[sita, 1]], mode: 'shares', inputs: [[me, 1], [priya, 1], [rohan, 2], [sita, 0]], days: 36 });
  add({ g: trip, desc: 'Boating on Phewa lake', amt: 2400, payers: [[me, 1]], mode: 'percent', inputs: [[me, 25], [priya, 25], [rohan, 25], [sita, 25]], days: 33 });
  add({ g: trip, desc: 'Fuel for return drive', amt: 5500, payers: [[rohan, 1]], mode: 'exact', inputs: [[me, 1500], [priya, 1500], [rohan, 1500], [sita, 1000]], days: 32 });

  // Item-based split (demo itemised bill): who had what, VAT + service shared in proportion
  {
    const itemSplit = {
      merchant: 'Thakali Kitchen (demo)', tax: 41041, serviceCharge: 28700, discount: 0, allocation: 'proportional' as const, manualExtras: [],
      items: [
        { id: uid(), name: 'Thakali Set', quantity: 3, price: 195000, assignees: [{ userId: me, weight: 1 }, { userId: priya, weight: 1 }, { userId: rohan, weight: 1 }] },
        { id: uid(), name: 'Buff Momo', quantity: 2, price: 60000, assignees: [{ userId: rohan, weight: 1 }, { userId: sita, weight: 1 }] },
        { id: uid(), name: 'Lemon Tea', quantity: 4, price: 32000, assignees: [{ userId: me, weight: 1 }, { userId: priya, weight: 1 }, { userId: sita, weight: 2 }] },
      ],
    };
    const amount = 356741;
    const r = calculateItemSplit(amount, itemSplit);
    if (r.error) throw new Error(`demo data: itemised bill: ${r.error}`);
    expenses.push({
      id: uid(), groupId: trip.id, description: 'Thakali dinner (demo itemised bill)', category: 'food', amount, currency: 'NPR', originalAmount: amount, originalCurrency: 'NPR', exchangeRate: 1,
      payers: [{ userId: priya, amount }], splits: r.splits, splitMode: 'items', itemSplit,
      splitInputs: trip.memberIds.map((id) => ({ userId: id, value: r.splits.find((x) => x.userId === id)?.amount ?? 0, included: true })),
      date: ago(31), notes: 'Demo: split by item from a sample receipt', receiptUri: null, recurring: 'none', comments: [], createdBy: priya,
    });
  }

  // Flat 4B — recurring bills, no simplification
  add({ g: flat, desc: 'Monthly rent', amt: 45000, payers: [[bikash, 1]], days: 28, recurring: 'monthly' });
  add({ g: flat, desc: 'Wifi bill', amt: 1800, payers: [[me, 1]], days: 20, recurring: 'monthly' });
  add({ g: flat, desc: 'Electricity NEA', amt: 3150, payers: [[sita, 1]], days: 12 });
  add({ g: flat, desc: 'Groceries Bhatbhateni', amt: 6420, payers: [[me, 1]], days: 4 });

  // Goa — amounts first written in INR and EUR, converted to NPR
  add({ g: goa, desc: 'Beach shack lunch', amt: 3600, orig: 'INR', payers: [[rohan, 1]], days: 22 });
  add({ g: goa, desc: 'Scooter rental', amt: 2400, orig: 'INR', payers: [[priya, 1]], days: 21 });
  add({ g: goa, desc: 'Party tickets', amt: 90, orig: 'EUR', payers: [[me, 1]], days: 21 });

  // Office lunch — fully settled
  add({ g: lunch, desc: 'Momo Friday', amt: 1500, payers: [[me, 1]], days: 14 });

  // Mustang Trek — guests pay and owe like anyone else
  add({ g: trek, desc: 'Jeep Jomsom to Muktinath', amt: 12000, payers: [[hari, 1]], days: 16 });
  add({ g: trek, desc: 'Trekking permits', amt: 8000, payers: [[me, 1]], days: 17 });
  add({ g: trek, desc: 'Apple pie at Marpha', amt: 1400, payers: [[priyaGuest, 1]], days: 15 });

  // Non-group 1-on-1
  add({ g: null, desc: 'Coffee & cake', amt: 24, cur: 'USD', payers: [[emma, 1]], inputs: [[me, 0], [emma, 0]], days: 6 });
  add({ g: null, desc: 'Movie night', amt: 1200, payers: [[me, 1]], inputs: [[me, 0], [bikash, 0]], days: 3 });

  const done = (days: number) => ({ date: ago(days), status: 'confirmed' as const, confirmedAt: ago(days) });
  const settlements: Settlement[] = [
    { id: uid(), groupId: lunch.id, fromId: bikash, toId: me, amount: 50000, currency: 'NPR', method: 'Digital Wallet', createdBy: me, ...done(10) },
    { id: uid(), groupId: lunch.id, fromId: priya, toId: me, amount: 50000, currency: 'NPR', method: 'Cash', createdBy: me, ...done(9) },
    { id: uid(), groupId: trip.id, fromId: sita, toId: me, amount: 300000, currency: 'NPR', method: 'Bank Transfer', createdBy: sita, ...done(15) },
    // A guest can't confirm, so whoever records a payment with a guest records it as confirmed.
    { id: uid(), groupId: trek.id, fromId: me, toId: hari, amount: 200000, currency: 'NPR', method: 'Cash', createdBy: me, note: 'Cash at Jomsom airport', ...done(14) },
  ];
  // Waiting for YOU to confirm (tap Confirm / Reject in Activity → Payments).
  const incoming: Settlement = {
    id: uid(), groupId: trip.id, fromId: rohan, toId: me, amount: 50000, // part of what Rohan owes in the trip, so confirming never flips it
    currency: 'NPR', method: 'Digital Wallet', date: ago(1),
    status: 'pending', createdBy: rohan, note: 'eSewa ref DEMO-88213',
  };
  // Waiting for Bikash: in the demo nobody else is online, so it stays pending.
  const outgoing: Settlement = {
    id: uid(), groupId: flat.id, fromId: me, toId: bikash, amount: 200000, currency: 'NPR', method: 'Bank Transfer', date: ago(2),
    status: 'pending', createdBy: me, note: 'Rent share, NIC Asia transfer',
  };
  settlements.push(incoming, outgoing);
  const thakali = expenses.find((e) => e.splitMode === 'items')!;
  const fuel = expenses.find((e) => e.description.startsWith('Fuel'))!;
  // Sample notifications, each matching demo data above (in cloud mode the server creates these); all marked demo.
  const notifications: AppNotification[] = [
    {
      id: uid(), type: 'settlement_reported', title: 'Payment to confirm', at: incoming.date, settlementId: incoming.id, groupId: trip.id, demo: true,
      message: 'Rohan Mehta says they paid you 1,500.00 NPR. Confirm it once you have received it. (demo)',
    },
    { id: uid(), type: 'expense_created', title: 'New expense', at: ago(0.2), expenseId: thakali.id, groupId: trip.id, demo: true,
      message: `Priya Gurung added "${thakali.description}" (3,567.41 NPR) in Pokhara Trip. (demo)` },
    { id: uid(), type: 'expense_updated', title: 'Expense edited', at: ago(0.5), expenseId: fuel.id, groupId: trip.id, demo: true,
      message: `Rohan Mehta edited "${fuel.description}" (5,500.00 NPR) in Pokhara Trip. (demo)` },
    { id: uid(), type: 'member_added', title: 'Added to a group', at: ago(24), groupId: goa.id, demo: true, readAt: ago(23),
      message: 'Rohan Mehta added you to "Goa Weekend". (demo)' },
  ];
  const paymentProfiles: PaymentProfile[] = [
    { userId: priya, providerName: 'eSewa (demo)', accountDisplayName: 'Priya Gurung · 98XXXXXXXX', qrUri: DEMO_QR_DATA_URI, demo: true },
    { userId: rohan, providerName: 'Khalti (demo)', accountDisplayName: 'Rohan Mehta', qrUri: null, demo: true },
  ];

  expenses.find((e) => e.description.startsWith('Dinner'))!.comments.push(
    { id: uid(), userId: priya, text: 'Rohan those cocktails were all you', at: ago(33) },
    { id: uid(), userId: rohan, text: 'Fair, added the +1200 adjustment.', at: ago(33) },
  );

  const name = (id: string) => `@{${id}}`; // rendered per viewer by the Activity screen
  const groupName = (id: string | null) => [trip, flat, goa, lunch, trek].find((g) => g.id === id)?.name;
  const activity: Activity[] = [
    ...[trip, flat, goa, lunch, trek].map((g) => ({ id: uid(), type: 'group_created' as const, text: `@{${g.createdBy}} created the group "${g.name}"`, at: g.createdAt, userId: g.createdBy!, groupId: g.id })),
    ...expenses.map((e) => ({
      id: uid(), type: 'expense_created' as const, at: e.date, userId: e.createdBy, groupId: e.groupId, expenseId: e.id, category: e.category,
      text: `${name(e.createdBy)} added "${e.description}"${e.groupId ? ` in ${groupName(e.groupId)}` : ''}`,
    })),
    { id: uid(), type: 'member_added' as const, at: ago(24), userId: rohan, groupId: goa.id, text: `@{${rohan}} added @{${me}} to "Goa Weekend" (demo)` },
    ...settlements.map((s) => ({
      id: uid(), type: 'settlement' as const, at: s.date, userId: s.createdBy!, groupId: s.groupId,
      text: `${name(s.fromId)} ${s.status === 'pending' ? 'reported paying' : 'paid'} ${name(s.toId)} ${formatMoney(s.amount, s.currency)} via ${s.method}`,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return { users, groups: [trip, trek, flat, goa, lunch], expenses, settlements, activity, notifications, paymentProfiles, meId: me };
}
