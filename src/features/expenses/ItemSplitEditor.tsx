import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { Currency } from '@/core/types';
import type { ItemEditorState, ItemRow } from '@/core/splitting/itemSplit';
import { symbolOf } from '@/core/money/currency';
import { uid } from '@/core/ids/id';
import { Text } from '@/shared/components/Text';
import { Button, IconButton, Input, Pill, Segmented } from '@/shared/components/ui';

export const emptyItemRow = (people: string[] = []): ItemRow => ({ id: uid(), name: '', qtyText: '1', priceText: '', weights: Object.fromEntries(people.map((p) => [p, 1])) });

const input = 'h-11 rounded-lg border bg-surface px-2 text-[16px] text-ink';

/**
 * Items, quantities and prices, plus tax / service / discount. With `people`, each item is assigned:
 * tap names to share it equally, or switch the item to custom portions (2 slices vs 1…).
 */
export function ItemSplitEditor({ state, onChange, currency, people, name }: {
  state: ItemEditorState;
  onChange: (s: ItemEditorState) => void;
  currency: Currency;
  people?: string[];
  name?: (id: string) => string;
}) {
  const [custom, setCustom] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(state.rows.filter((r) => Object.values(r.weights).some((w) => w > 1)).map((r) => [r.id, true])));
  const setRow = (id: string, patch: Partial<ItemRow>) => onChange({ ...state, rows: state.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const money = (label: string, value: string, set: (t: string) => void, signed = false) => (
    <Input value={value} onChangeText={set} keyboardType={signed ? 'numbers-and-punctuation' : 'decimal-pad'} placeholder="0" placeholderTextColor="#7f7f7f"
      accessibilityLabel={label} className={`${input} w-24 text-right`} />
  );

  return (
    <View className="gap-2">
      {state.rows.map((r, idx) => (
        <View key={r.id} className="rounded-xl border border-line bg-surface p-3">
          <View className="flex-row items-center gap-2">
            <Input value={r.name} onChangeText={(t) => setRow(r.id, { name: t })} placeholder={`Item ${idx + 1}`} placeholderTextColor="#7f7f7f" maxLength={120}
              accessibilityLabel={`Item ${idx + 1} name`} className={`${input} flex-1`} />
            <Input value={r.qtyText} onChangeText={(t) => setRow(r.id, { qtyText: t.replace(/[^0-9.]/g, '') })} keyboardType="decimal-pad" accessibilityLabel={`Item ${idx + 1} quantity`}
              className={`${input} w-12 text-center`} />
            <Text className="text-muted">{symbolOf(currency)}</Text>
            {money(`Item ${idx + 1} price (line total)`, r.priceText, (t) => setRow(r.id, { priceText: t }))}
            <IconButton icon="close-circle" color="#9b9b9b" label={`Remove item ${idx + 1}`} onPress={() => onChange({ ...state, rows: state.rows.filter((x) => x.id !== r.id) })} />
          </View>
          {people && name && (
            <View className="mt-2">
              <View className="flex-row flex-wrap gap-y-2">
                {people.map((p) => {
                  const w = r.weights[p] ?? 0;
                  return custom[r.id] ? (
                    <View key={p} className="mr-3 flex-row items-center">
                      <Text className="mr-1 text-sm text-ink">{name(p)}</Text>
                      <IconButton icon="remove-circle" color="#9b9b9b" label={`Fewer portions for ${name(p)}`} onPress={() => setRow(r.id, { weights: { ...r.weights, [p]: Math.max(0, w - 1) } })} />
                      <Text className="mx-1 w-5 text-center text-ink">{w}</Text>
                      <IconButton icon="add-circle" color="#9b9b9b" label={`More portions for ${name(p)}`} onPress={() => setRow(r.id, { weights: { ...r.weights, [p]: Math.min(1000, w + 1) } })} />
                    </View>
                  ) : (
                    <Pill key={p} label={name(p)} active={w > 0} onPress={() => setRow(r.id, { weights: { ...r.weights, [p]: w > 0 ? 0 : 1 } })} />
                  );
                })}
              </View>
              <Pressable onPress={() => {
                if (custom[r.id]) setRow(r.id, { weights: Object.fromEntries(Object.entries(r.weights).map(([k, w]) => [k, w > 0 ? 1 : 0])) });
                setCustom({ ...custom, [r.id]: !custom[r.id] });
              }} hitSlop={6} accessibilityRole="button" className="mt-2">
                <Text className="text-xs text-brand">{custom[r.id] ? 'Share equally instead' : 'Custom portions'}</Text>
              </Pressable>
            </View>
          )}
        </View>
      ))}
      <Button small variant="secondary" icon="add" title="Add item" onPress={() => onChange({ ...state, rows: [...state.rows, emptyItemRow(people)] })} />

      <View className="mt-2 gap-2 rounded-xl border border-line bg-surface p-3">
        {([['Tax / VAT', 'taxText'], ['Service charge / tip', 'serviceText'], ['Discount', 'discountText']] as const).map(([label, key]) => (
          <View key={key} className="flex-row items-center justify-between">
            <Text className="text-sm text-ink">{label}</Text>
            {money(label, state[key], (t) => onChange({ ...state, [key]: t }))}
          </View>
        ))}
      </View>
      {people && name && (
        <>
          <Text className="mt-2 text-[13px] text-muted">Tax, service and discount are shared</Text>
          <Segmented value={state.allocation} onChange={(allocation) => onChange({ ...state, allocation })}
            options={[{ value: 'proportional', label: 'By what each had' }, { value: 'manual', label: 'By hand' }]} />
          {state.allocation === 'manual' && people.map((p) => (
            <View key={p} className="flex-row items-center justify-between">
              <Text className="text-sm text-ink">{name(p)} pays extra (− for less)</Text>
              {money(`${name(p)} extra`, state.manualText[p] ?? '', (t) => onChange({ ...state, manualText: { ...state.manualText, [p]: t } }), true)}
            </View>
          ))}
        </>
      )}
    </View>
  );
}
