// Adapted from BoardUI (MIT), components/application/dashboard/stat-cards.tsx (plain variant). See ./LICENSE-BoardUI.
import type { ReactNode } from 'react';
import { formatMoney } from '@/core/money/currency';
import { Icon } from '@/shared/components/icons';
import type { Currency } from '@/core/types';

type Total = { currency: Currency; owed: number; owe: number; net: number };

function Card({ icon, label, value, valueCls = 'text-ink', foot }: { icon: string; label: string; value: string; valueCls?: string; foot?: ReactNode }) {
  return (
    <section className="flex min-h-[132px] min-w-0 flex-col items-start justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
      <span className="flex items-center rounded-md bg-surface-2 p-1.5"><Icon name={icon} size={20} color="#d4d4d4" /></span>
      <div className="flex w-full flex-col gap-0.5">
        <p className="text-sm text-muted">{label}</p>
        <p className={`whitespace-nowrap text-2xl font-semibold tracking-tight ${valueCls}`}>{value}</p>
        {foot}
      </div>
    </section>
  );
}

/**
 * Desktop Groups dashboard: one card per currency (amounts are never added across currencies) with the
 * owed / owe split underneath, plus the active-groups count. Same figures as the mobile balance card.
 */
export function StatCards({ totals, active }: { totals: Total[]; active: number }) {
  return (
    <div className="mb-3 grid w-full grid-cols-3 gap-3">
      {!totals.length && <Card icon="checkmark-circle" label="Overall" value="Settled up" />}
      {totals.map((t) => (
        <Card
          key={t.currency}
          icon="wallet"
          label={`${t.currency} · ${t.net > 0 ? 'net owed to you' : t.net < 0 ? 'net you owe' : 'net'}`}
          value={t.net === 0 ? 'Even' : formatMoney(Math.abs(t.net), t.currency)}
          valueCls={t.net > 0 ? 'text-owed' : t.net < 0 ? 'text-owe' : 'text-ink'}
          foot={t.owed + t.owe > 0 && (
            <p className="flex justify-between gap-3 text-xs text-muted">
              <span>Owed to you <span className="text-ink">{formatMoney(t.owed, t.currency)}</span></span>
              <span>You owe <span className="text-ink">{formatMoney(t.owe, t.currency)}</span></span>
            </p>
          )}
        />
      ))}
      <Card icon="people" label="Active groups" value={String(active)} foot={<p className="text-xs text-muted">with open balances</p>} />
    </div>
  );
}
