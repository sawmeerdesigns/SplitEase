import type { Activity, Currency, Expense, Group, Recurrence, Settlement, SplitInput, SplitMode, User, Category } from '../types';
import { allocate, calculateSplit } from '../utils/splitCalculator';
import { detectCategory } from '../utils/categories';
import { formatMoney, fxRate } from '../utils/currency';
import { uid } from '../utils/id';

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

  const group = (name: string, emoji: string, color: string, memberIds: string[], currency: Currency, days: number, simplifyDebts = true): Group =>
    ({ id: uid(), name, emoji, color, memberIds, currency, simplifyDebts, createdAt: ago(days) });

  const trip = group('Pokhara Trip', 'compass', '#0EA5E9', [me, priya, rohan, sita], 'NPR', 40);
  const flat = group('Flat 4B', 'home', '#8B5CF6', [me, bikash, sita], 'NPR', 120, false);
  const goa = group('Goa Weekend', 'umbrella', '#F59E0B', [me, rohan, priya], 'INR', 25);
  const lunch = group('Office Lunch Club', 'restaurant', '#10B981', [me, bikash, priya], 'NPR', 60);

  const expenses: Expense[] = [];
  const add = (o: {
    g: Group | null; desc: string; amt: number; cur?: Currency; orig?: Currency; payers: [string, number][];
    mode?: SplitMode; inputs?: [string, number][]; days: number; cat?: Category; recurring?: Recurrence; notes?: string;
  }) => {
    const currency = o.cur ?? o.g?.currency ?? 'NPR';
    const origCur = o.orig ?? currency;
    const rate = fxRate(origCur, currency);
    const amount = Math.round(o.amt * 100 * rate);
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
      amount, currency, originalAmount: Math.round(o.amt * 100), originalCurrency: origCur, exchangeRate: rate,
      payers, splits, splitMode: mode, splitInputs: inputs, date: ago(o.days), notes: o.notes ?? '', receiptUri: null,
      recurring: o.recurring ?? 'none', lastRecurredAt: o.recurring && o.recurring !== 'none' ? ago(o.days) : undefined,
      comments: [], createdBy: o.payers[0][0],
    });
  };

  // Pokhara Trip — multi-currency, multi-payer, every split mode
  add({ g: trip, desc: 'Hotel Barahi 2 nights', amt: 24000, payers: [[me, 1]], days: 35 });
  add({ g: trip, desc: 'Paragliding Sarangkot', amt: 340, orig: 'USD', payers: [[priya, 1]], days: 34, notes: '$85 per person, paid by card' });
  add({ g: trip, desc: 'Dinner at Moondance', amt: 8600, payers: [[rohan, 6000], [sita, 2600]], mode: 'adjust', inputs: [[rohan, 1200]], days: 34, notes: '+1200 for Rohan’s extra drinks' });
  add({ g: trip, desc: 'Taxi from airport', amt: 1600, payers: [[sita, 1]], mode: 'shares', inputs: [[me, 1], [priya, 1], [rohan, 2], [sita, 0]], days: 36 });
  add({ g: trip, desc: 'Boating on Phewa lake', amt: 2400, payers: [[me, 1]], mode: 'percent', inputs: [[me, 25], [priya, 25], [rohan, 25], [sita, 25]], days: 33 });
  add({ g: trip, desc: 'Fuel for return drive', amt: 5500, payers: [[rohan, 1]], mode: 'exact', inputs: [[me, 1500], [priya, 1500], [rohan, 1500], [sita, 1000]], days: 32 });

  // Flat 4B — recurring bills, no simplification
  add({ g: flat, desc: 'Monthly rent', amt: 45000, payers: [[bikash, 1]], days: 28, recurring: 'monthly' });
  add({ g: flat, desc: 'Wifi bill', amt: 1800, payers: [[me, 1]], days: 20, recurring: 'monthly' });
  add({ g: flat, desc: 'Electricity NEA', amt: 3150, payers: [[sita, 1]], days: 12 });
  add({ g: flat, desc: 'Groceries Bhatbhateni', amt: 6420, payers: [[me, 1]], days: 4 });

  // Goa — INR group, one expense in EUR
  add({ g: goa, desc: 'Beach shack lunch', amt: 3600, payers: [[rohan, 1]], days: 22 });
  add({ g: goa, desc: 'Scooter rental', amt: 2400, payers: [[priya, 1]], days: 21 });
  add({ g: goa, desc: 'Party tickets', amt: 90, orig: 'EUR', payers: [[me, 1]], days: 21 });

  // Office lunch — fully settled
  add({ g: lunch, desc: 'Momo Friday', amt: 1500, payers: [[me, 1]], days: 14 });

  // Non-group 1-on-1
  add({ g: null, desc: 'Coffee & cake', amt: 24, cur: 'USD', payers: [[emma, 1]], inputs: [[me, 0], [emma, 0]], days: 6 });
  add({ g: null, desc: 'Movie night', amt: 1200, payers: [[me, 1]], inputs: [[me, 0], [bikash, 0]], days: 3 });

  const settlements: Settlement[] = [
    { id: uid(), groupId: lunch.id, fromId: bikash, toId: me, amount: 50000, currency: 'NPR', method: 'Digital Wallet', date: ago(10) },
    { id: uid(), groupId: lunch.id, fromId: priya, toId: me, amount: 50000, currency: 'NPR', method: 'Cash', date: ago(9) },
    { id: uid(), groupId: trip.id, fromId: sita, toId: me, amount: 300000, currency: 'NPR', method: 'Bank Transfer', date: ago(15) },
  ];

  expenses.find((e) => e.description.startsWith('Dinner'))!.comments.push(
    { id: uid(), userId: priya, text: 'Rohan those cocktails were all you', at: ago(33) },
    { id: uid(), userId: rohan, text: 'Fair, added the +1200 adjustment.', at: ago(33) },
  );

  const name = (id: string) => `@{${id}}`; // rendered per viewer by the Activity screen
  const groupName = (id: string | null) => [trip, flat, goa, lunch].find((g) => g.id === id)?.name;
  const activity: Activity[] = [
    ...[trip, flat, goa, lunch].map((g) => ({ id: uid(), type: 'group_created' as const, text: `@{${me}} created the group "${g.name}"`, at: g.createdAt, userId: me, groupId: g.id })),
    ...expenses.map((e) => ({
      id: uid(), type: 'expense_created' as const, at: e.date, userId: e.createdBy, groupId: e.groupId, expenseId: e.id, category: e.category,
      text: `${name(e.createdBy)} added "${e.description}"${e.groupId ? ` in ${groupName(e.groupId)}` : ''}`,
    })),
    ...settlements.map((s) => ({
      id: uid(), type: 'settlement' as const, at: s.date, userId: s.fromId, groupId: s.groupId,
      text: `${name(s.fromId)} paid ${name(s.toId)} ${formatMoney(s.amount, s.currency)} via ${s.method}`,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return { users, groups: [trip, flat, goa, lunch], expenses, settlements, activity, meId: me };
}
