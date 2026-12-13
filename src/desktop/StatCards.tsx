// Adapted from BoardUI (MIT), components/application/dashboard/stat-cards.tsx (plain variant). See ./LICENSE-BoardUI.
import type { ReactNode } from 'react';
import { formatMoney } from '@/core/money/currency';
import { Icon } from '@/shared/components/icons';
import type { Currency } from '@/core/types';

type Total = { currency: Currency; owed: number; owe: number; net: number };

function Card({ icon, label, value, valueCls = 'text-ink', foot }: { icon: string; label: string; value: string; valueCls?: string; foot?: ReactNode }) {
  return (
    <section className="flex min-h-[124px] min-w-0 flex-col justify-between gap-3 rounded-xl bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] text-muted">{label}</p>
          <p className={`mt-1 whitespace-nowrap text-2xl font-semibold tabular-nums tracking-tight ${valueCls}`}>{value}</p>
        </div>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-2"><Icon name={icon} filled size={18} color="#faf9f7" /></span>
      </div>
      {foot}
    </section>
  );
}

/**
 * Desktop Groups dashboard: one card per currency (amounts are never added across currencies) with the
 * owed / owe split underneath, plus the active-groups count. Same figures as the mobile balance card.
 */
export function StatCards({ totals, active }: { totals: Total[]; active: number }) {
  return (
    <div className="grid w-full grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3">
      {!totals.length && <Card icon="checkmark-circle" label="Overall" value="Settled up" />}
      {totals.map((t) => (
        <Card
          key={t.currency}
          icon="wallet"
          label={`${t.currency}, ${t.net > 0 ? 'net owed to you' : t.net < 0 ? 'net you owe' : 'net'}`}
          value={t.net === 0 ? 'Even' : formatMoney(Math.abs(t.net), t.currency)}
          valueCls={t.net > 0 ? 'text-owed' : t.net < 0 ? 'text-owe' : 'text-ink'}
          foot={t.owed + t.owe > 0 && (
            <p className="flex justify-between gap-3 text-xs tabular-nums text-muted">
              <span>Owed to you <span className="text-ink">{formatMoney(t.owed, t.currency)}</span></span>
              <span>You owe <span className="text-ink">{formatMoney(t.owe, t.currency)}</span></span>
            </p>
          )}
        />
      ))}
      <Card icon="people" label="Active groups" value={String(active)} foot={<p className="text-xs text-muted">With money still to settle</p>} />
    </div>
  );
}
