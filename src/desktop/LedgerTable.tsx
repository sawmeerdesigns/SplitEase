// Adapted from BoardUI (MIT), components/application/data-table/data-table.tsx. See ./LICENSE-BoardUI.
import type { ReactNode } from 'react';
import { Button } from 'react-aria-components';
import { router } from 'expo-router';
import { useMe, useStore } from '@/store';
import { canRespond, statusOf } from '@/core/settlements/settlements';
import { formatMoney } from '@/core/money/currency';
import { CategoryTile, Icon } from '@/shared/components/icons';
import { Avatar } from '@/shared/components/ui';
import { StatusChip, answerSettlement } from '@/shared/components/SettlementCard';
import type { Expense, Settlement } from '@/core/types';
import { DataTable, type Col } from './DataTable';
import { FOCUS } from './Sidebar';

/** An expense (with your net on it: + = you lent) or a payment, in one dated feed. */
export type LedgerItem = { kind: 'e'; e: Expense; net: number; involved: boolean } | { kind: 's'; s: Settlement };
type Row = LedgerItem & { id: string; date: string };

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const tone = (v: number) => (v > 0 ? 'text-owed' : v < 0 ? 'text-owe' : 'text-muted');

/**
 * Desktop face of the expense/payment lists (group detail, friend detail, payment history): one sortable table,
 * same entries and wording as the mobile cards, Confirm / Reject for payments sent to you, a click opens an expense.
 */
export function LedgerTable({ label, items, showGroup, title, toolbar, empty }: {
  label: string; items: LedgerItem[]; showGroup: boolean; title?: ReactNode; toolbar?: ReactNode; empty: ReactNode;
}) {
  const me = useMe();
  const users = useStore((x) => x.users);
  const groups = useStore((x) => x.groups);
  const respondSettlement = useStore((x) => x.respondSettlement);
  const first = (id: string | undefined) => (id === me ? 'You' : users.find((u) => u.id === id)?.name.split(' ')[0] ?? '?');
  const full = (id: string, start: boolean) => (id === me ? (start ? 'You' : 'you') : users.find((u) => u.id === id)?.name ?? 'Someone');
  const where = (gid: string | null) => (gid ? groups.find((g) => g.id === gid)?.name ?? 'Group' : 'Non-group');
  const rows: Row[] = items.map((it) => (it.kind === 'e' ? { ...it, id: it.e.id, date: it.e.date } : { ...it, id: it.s.id, date: it.s.date }));
  const amountOf = (r: Row) => (r.kind === 'e' ? r.e.amount : r.s.amount);
  const netOf = (r: Row) => (r.kind === 'e' ? r.net : r.s.toId === me ? r.s.amount : r.s.fromId === me ? -r.s.amount : 0);

  const columns: Col<Row>[] = [
    { id: 'date', label: 'Date', className: 'w-[130px] whitespace-nowrap text-muted', sort: (a, b) => a.date.localeCompare(b.date), cell: (r) => day(r.date) },
    {
      id: 'what', label: 'Description', rowHeader: true,
      cell: (r) => r.kind === 'e' ? (
        <div className={`flex min-w-0 items-center gap-3 ${r.e.deletedAt ? 'opacity-50' : ''}`}>
          <CategoryTile category={r.e.category} size={32} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className={`truncate font-medium ${r.e.deletedAt ? 'line-through' : ''}`}>{r.e.description}</span>
              {r.e.recurring !== 'none' && <Icon name="repeat" size={14} />}
            </div>
            <div className="truncate text-xs text-muted">
              {showGroup ? `${where(r.e.groupId)}, ` : ''}{r.e.payers.length > 1 ? `${r.e.payers.length} people paid` : `${first(r.e.payers[0]?.userId)} paid`}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex shrink-0 items-center gap-1">
            <Avatar user={users.find((u) => u.id === r.s.fromId)} size={24} />
            <Icon name="arrow-forward" size={12} />
            <Avatar user={users.find((u) => u.id === r.s.toId)} size={24} />
          </span>
          <div className="min-w-0">
            <div className="truncate font-medium">
              {full(r.s.fromId, true)} {statusOf(r.s) === 'pending' ? (r.s.fromId === me ? 'say you paid' : 'says they paid') : 'paid'} {full(r.s.toId, false)}
            </div>
            <div className="truncate text-xs text-muted">{r.s.method}{showGroup ? `, ${where(r.s.groupId)}` : ''}{r.s.note ? `, “${r.s.note}”` : ''}</div>
          </div>
        </div>
      ),
    },
    {
      id: 'amount', label: 'Amount', end: true, className: 'w-[150px] whitespace-nowrap', sort: (a, b) => amountOf(a) - amountOf(b),
      cell: (r) => r.kind === 'e' ? (
        <>
          <div>{formatMoney(r.e.amount, r.e.currency)}</div>
          {r.e.originalCurrency !== r.e.currency && <div className="text-xs text-muted">{formatMoney(r.e.originalAmount, r.e.originalCurrency)}</div>}
        </>
      ) : formatMoney(r.s.amount, r.s.currency),
    },
    {
      id: 'you', label: 'You', end: true, className: 'w-[230px]', sort: (a, b) => netOf(a) - netOf(b),
      cell: (r) => {
        if (r.kind === 'e') {
          const dead = !!r.e.deletedAt;
          return (
            <>
              <div className={`text-xs ${dead ? 'text-muted' : tone(r.net)}`}>
                {dead ? 'deleted' : r.net > 0 ? 'you lent' : r.net < 0 ? 'you borrowed' : r.involved ? 'no balance' : 'not involved'}
              </div>
              {r.net !== 0 && <div className={`font-semibold ${dead ? 'text-muted' : tone(r.net)}`}>{formatMoney(Math.abs(r.net), r.e.currency)}</div>}
            </>
          );
        }
        const status = statusOf(r.s);
        return (
          <div className="flex flex-col items-end gap-1.5">
            <StatusChip status={status} />
            {status === 'pending' && r.s.toId !== me && <div className="text-xs text-muted">Waiting for {full(r.s.toId, true)} to confirm</div>}
            {canRespond(me, r.s) && (
              <div className="flex gap-1.5">
                <Button onPress={() => answerSettlement(r.s, full(r.s.fromId, true), true, respondSettlement)} className={`h-8 cursor-pointer rounded-lg bg-ink px-3 text-xs font-semibold text-canvas transition-opacity hover:opacity-90 data-[pressed]:opacity-80 ${FOCUS}`}>
                  Confirm received
                </Button>
                <Button onPress={() => answerSettlement(r.s, full(r.s.fromId, true), false, respondSettlement)} className={`h-8 cursor-pointer rounded-lg bg-owe/10 px-3 text-xs font-semibold text-owe transition-colors hover:bg-owe/20 ${FOCUS}`}>
                  Reject
                </Button>
              </div>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <DataTable
      label={label}
      title={title}
      toolbar={toolbar}
      columns={columns}
      rows={rows}
      initialSort={{ column: 'date', direction: 'descending' }}
      onOpen={(r) => { if (r.kind === 'e') router.push(`/expense/${r.e.id}`); }}
      canOpen={(r) => r.kind === 'e'}
      empty={empty}
    />
  );
}
