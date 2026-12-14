import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { Currency } from '@/core/types';
import type { ItemEditorState, ItemRow } from '@/core/splitting/itemSplit';
import { symbolOf } from '@/core/money/currency';
import { uid } from '@/core/ids/id';
import { Text } from '@/shared/components/Text';
import { AvatarStack, Button, IconButton, Input, Segmented, Row } from '@/shared/components/ui';
import { Icon } from '@/shared/components/icons';
import { useStore } from '@/store';
import { ItemPeopleSheet } from './ItemPeopleSheet';
import { haptics } from '@/infrastructure/haptics';

export const emptyItemRow = (people: string[] = []): ItemRow => ({ id: uid(), name: '', qtyText: '1', priceText: '', weights: Object.fromEntries(people.map((p) => [p, 1])) });

const input = 'h-11 rounded-lg border bg-surface px-2 text-[16px] text-ink';

/**
 * Items, quantities and prices, plus tax / service / discount. With `people`, each item shows who had it
 * (avatars + a plus): tapping opens a sheet to tick people, set portions, or add someone to the expense.
 */
export function ItemSplitEditor({ state, onChange, currency, people, name, onAddPerson }: {
  state: ItemEditorState;
  onChange: (s: ItemEditorState) => void;
  currency: Currency;
  people?: string[];
  name?: (id: string) => string;
  /** Adds someone to the whole expense (they then show on every item's sheet). */
  onAddPerson?: (id: string) => void;
}) {
  const users = useStore((s) => s.users);
  const [sheetFor, setSheetFor] = useState<string | null>(null);
  const sheetRow = state.rows.find((r) => r.id === sheetFor);
  const setRow = (id: string, patch: Partial<ItemRow>) => onChange({ ...state, rows: state.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const money = (label: string, value: string, set: (t: string) => void, signed = false) => (
    <Input value={value} onChangeText={set} keyboardType={signed ? 'numbers-and-punctuation' : 'decimal-pad'} placeholder="0"
      accessibilityLabel={label} className={`${input} w-24 text-right`} />
  );

  return (
    <View className="gap-2">
      {state.rows.map((r, idx) => (
        <Row key={r.id} index={idx}><View className="rounded-xl bg-surface p-3">
          {/* Name gets the full width (long dish names); quantity and price sit underneath */}
          <View className="flex-row items-center gap-2">
            <Input value={r.name} onChangeText={(t) => setRow(r.id, { name: t })} placeholder={`Item ${idx + 1}`} maxLength={120}
              accessibilityLabel={`Item ${idx + 1} name`} className={`${input} min-w-0 flex-1`} />
            <IconButton icon="close-circle" color="#aaa195" label={`Remove item ${idx + 1}`} onPress={() => onChange({ ...state, rows: state.rows.filter((x) => x.id !== r.id) })} />
          </View>
          <View className="mt-2 flex-row items-center gap-2">
            <Text className="text-sm text-muted">Qty</Text>
            <Input value={r.qtyText} onChangeText={(t) => setRow(r.id, { qtyText: t.replace(/[^0-9.]/g, '') })} keyboardType="decimal-pad" accessibilityLabel={`Item ${idx + 1} quantity`}
              className={`${input} w-14 text-center`} />
            <View className="flex-1" />
            <Text className="text-sm text-muted">{symbolOf(currency)}</Text>
            {money(`Item ${idx + 1} price (line total)`, r.priceText, (t) => setRow(r.id, { priceText: t }))}
          </View>
          {people && name && (() => {
            const on = people.filter((p) => (r.weights[p] ?? 0) > 0);
            const portions = on.some((p) => r.weights[p] > 1);
            // "You 2, Sarad 1, Bashistha 1": portions read at a glance without opening the sheet
            const summary = !on.length ? 'Tap to add who had it' : portions ? on.map((p) => `${name(p)} ${r.weights[p]}`).join(', ') : on.length === people.length ? 'Everyone' : on.length === 1 ? name(on[0]) : `${on.length} people`;
            return (
              <Pressable onPress={() => { haptics.tap(); setSheetFor(r.id); }} hitSlop={4} accessibilityRole="button" accessibilityLabel={`Who had ${r.name || `item ${idx + 1}`}: ${summary}`}
                className="mt-2 min-h-11 flex-row items-center active:opacity-70">
                {on.length > 0 && <AvatarStack users={on.map((p) => users.find((u) => u.id === p))} size={30} max={5} />}
                <View className={`${on.length ? '-ml-1.5' : ''} h-[30px] w-[30px] items-center justify-center rounded-full bg-brand-soft`}>
                  <Icon name="add" size={18} color="#447acb" />
                </View>
                <Text className={`ml-2 flex-1 text-[14px] ${on.length ? 'text-muted' : 'text-brand'}`} numberOfLines={1}>{summary}</Text>
              </Pressable>
            );
          })()}
        </View></Row>
      ))}
      {sheetRow && people && name && (
        <ItemPeopleSheet row={sheetRow} title={sheetRow.name.trim() || 'Item'} people={people} name={name} currency={currency} onAddPerson={onAddPerson}
          onChange={(weights) => setRow(sheetRow.id, { weights })} onClose={() => setSheetFor(null)} />
      )}
      <Button small variant="secondary" icon="add" title="Add item" onPress={() => onChange({ ...state, rows: [...state.rows, emptyItemRow(people)] })} />

      <View className="mt-2 gap-2 rounded-xl bg-surface p-3">
        {([['Tax / VAT', 'taxText'], ['Service charge / tip', 'serviceText'], ['Discount', 'discountText']] as const).map(([label, key]) => (
          <View key={key} className="flex-row items-center justify-between">
            <Text className="text-sm text-ink">{label}</Text>
            {money(label, state[key], (t) => onChange({ ...state, [key]: t }))}
          </View>
        ))}
      </View>
      {people && name && (
        <>
          <Text className="mt-2 text-[14px] text-muted">Tax, service and discount are shared</Text>
          <Segmented value={state.allocation} onChange={(allocation) => onChange({ ...state, allocation })}
            options={[{ value: 'proportional', label: 'By what each had' }, { value: 'manual', label: 'By hand' }]} />
          {state.allocation === 'manual' && people.map((p) => (
            <View key={p} className="flex-row items-center justify-between">
              <Text className="flex-1 text-sm text-ink">{name(p)} pays extra (− for less)</Text>
              {money(`${name(p)} extra`, state.manualText[p] ?? '', (t) => onChange({ ...state, manualText: { ...state.manualText, [p]: t } }), true)}
            </View>
          ))}
        </>
      )}
    </View>
  );
}
