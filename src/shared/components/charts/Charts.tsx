import { View } from 'react-native';
import type { Currency } from '@/core/types';
import { formatMoney } from '@/core/money/currency';
import { Text } from '../Text';
import { Icon } from '../icons';
import { useColors } from '../../theme';

/** Short bar labels, no symbol (the card header names the currency): 400, 2.7k, 48k. */
const compact = (minor: number) => {
  const v = Math.round(minor / 100);
  return v < 1000 ? String(v) : `${(v / 1000).toFixed(v < 10000 ? 1 : 0)}k`;
};

/** Main chart: monthly bars. Only the current (last) month gets the accent; the rest sit in neutral. */
export function BarChart({ data }: { data: { label: string; value: number }[] }) {
  const c = useColors();
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <View>
      <View className="h-48 flex-row items-end">
        {data.map((d, i) => {
          const current = i === data.length - 1;
          return (
            <View key={d.label} className="flex-1 items-center">
              <Text className={`mb-1.5 text-[12px] ${current ? 'text-ink' : 'text-muted'}`} numberOfLines={1}>{d.value ? compact(d.value) : ''}</Text>
              <View style={{ height: Math.max(4, (d.value / max) * 132), backgroundColor: current ? c.brand : d.value ? c.line : c['surface-2'] }} className="w-8 rounded-md" />
            </View>
          );
        })}
      </View>
      <View className="mt-2 flex-row border-t border-line pt-2">
        {data.map((d, i) => (
          <Text key={d.label} className={`flex-1 text-center text-[13px] ${i === data.length - 1 ? 'font-medium text-ink' : 'text-muted'}`}>{d.label}</Text>
        ))}
      </View>
    </View>
  );
}

/** Share of the total; a real but tiny share reads "<1%", never "0%". */
const pct = (v: number, total: number) => {
  const p = Math.round((v / total) * 100);
  return p === 0 && v > 0 ? '<1%' : `${p}%`;
};

export interface RankItem { label: string; value: number; icon?: string; color?: string }

/** Ranked list with thin bars, for shares (by category, who paid). The leader is white, the rest grey. */
export function RankList({ data, currency, empty }: { data: RankItem[]; currency: Currency; empty: string }) {
  const c = useColors();
  const total = data.reduce((a, d) => a + d.value, 0);
  if (!total) return (
    <View className="items-center py-6">
      <View className="h-11 w-11 items-center justify-center rounded-full bg-surface-2"><Icon name="pie-chart" size={20} /></View>
      <Text className="mt-3 max-w-xs text-center text-sm text-muted">{empty}</Text>
    </View>
  );
  const sorted = [...data].filter((d) => d.value).sort((a, b) => b.value - a.value);
  const max = sorted[0].value;
  return (
    <View>
      {sorted.map((d, i) => (
        <View key={`${d.label}${i}`} className={i ? 'mt-4' : ''}>
          <View className="flex-row items-center">
            {d.icon && <View className="mr-2 w-5 items-center"><Icon name={d.icon} size={16} /></View>}
            {d.color && <View style={{ backgroundColor: d.color }} className="mr-2 h-2 w-2 rounded-full" />}
            <Text className="flex-1 text-sm text-ink" numberOfLines={1}>{d.label}</Text>
            <Text className="w-12 text-right text-[13px] text-muted">{pct(d.value, total)}</Text>
            <Text className="w-28 text-right text-sm font-medium text-ink">{formatMoney(d.value, currency)}</Text>
          </View>
          <View className="mt-1.5 h-1 rounded-full bg-surface-2">
            <View style={{ width: `${(d.value / max) * 100}%`, backgroundColor: i ? c.muted : c.ink }} className="h-1 rounded-full" />
          </View>
        </View>
      ))}
    </View>
  );
}
