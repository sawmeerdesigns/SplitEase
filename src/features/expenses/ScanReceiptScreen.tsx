import { useState } from 'react';
import { Image, Platform, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useStore } from '@/store';
import { UNREADABLE_PHOTO, imageDecodes } from '@/shared/imageDecodes';
import { recognizeText } from '@/infrastructure/ocr';
import { putPrefill } from '.';
import { parseReceipt } from '@/core/parsing/receiptParser';
import { editorToItemSplit, type ItemEditorState } from '@/core/splitting/itemSplit';
import { formatMoney, minorToInput, parseMoney, symbolOf } from '@/core/money/currency';
import { uid } from '@/core/ids/id';
import { scanScope } from '@/core/splitting/expenseForm';
import { DEMO_RECEIPT_TEXT } from '@/demo';
import type { Currency } from '@/core/types';
import { Text } from '@/shared/components/Text';
import { ItemSplitEditor, emptyItemRow } from './ItemSplitEditor';
import { Banner, Button, Empty, Field, Footer, SectionTitle, notify, Input, KeyboardScreen, KeyboardScroll } from '@/shared/components/ui';
import { useDesktop } from '@/shared/hooks/useDesktop';
import { Dropzone } from '@/shared/components/DesktopViews';
import { haptics } from '@/infrastructure/haptics';

type Stage = 'pick' | 'preview' | 'review';

/**
 * Photo -> preview (retake) -> on-device OCR -> editable review. Assigning people and the final confirm
 * happen in the Add Expense form (items mode). Nothing is saved here.
 */
export default function ScanReceiptScreen() {
  const params = useLocalSearchParams<{ groupId?: string; friendId?: string }>();
  const { groups, defaultCurrency, session } = useStore();
  const desktop = useDesktop();
  const group = groups.find((g) => g.id === params.groupId);
  const [stage, setStage] = useState<Stage>('pick');
  const [image, setImage] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);
  const [demo, setDemo] = useState(false);
  const [currency, setCurrency] = useState<Currency>(group?.currency ?? defaultCurrency);
  const [day, setDay] = useState('');
  const [totalText, setTotalText] = useState('');
  const [items, setItems] = useState<ItemEditorState>({ merchant: '', rows: [emptyItemRow()], taxText: '', serviceText: '', discountText: '', allocation: 'proportional', manualText: {} });
  const [error, setError] = useState('');

  const pick = async (camera: boolean) => {
    const web = Platform.OS === 'web';
    if (camera && !web) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return notify('Camera access needed', 'Allow camera access in Settings, or choose a photo from your gallery.');
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, base64: web };
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (r.canceled || !r.assets?.[0]) return;
    const a = r.assets[0];
    const uri = web && a.base64 ? `data:${a.mimeType ?? 'image/jpeg'};base64,${a.base64}` : a.uri;
    // Chrome and Firefox can't open iPhone HEIC photos: say so instead of showing a blank preview
    if (!(await imageDecodes(uri))) return notify('Can’t open that photo', UNREADABLE_PHOTO);
    setImage(uri);
    setDemo(false);
    setStage('preview');
  };

  const fill = (lines: string[], extra: string[]) => {
    const p = parseReceipt(lines, { fallbackCurrency: group?.currency ?? defaultCurrency });
    setItems({
      merchant: p.merchant ?? '',
      rows: p.items.length ? p.items.map((i) => ({ id: uid(), name: i.name, qtyText: String(i.quantity), priceText: minorToInput(i.price), weights: {} })) : [emptyItemRow()],
      taxText: minorToInput(p.tax ?? 0), serviceText: minorToInput(p.serviceCharge ?? 0), discountText: minorToInput(p.discount ?? 0),
      allocation: 'proportional', manualText: {},
    });
    if (p.currency) setCurrency(p.currency);
    setDay(p.date ?? '');
    setTotalText(p.total ? minorToInput(p.total) : '');
    setNotes([...extra, ...p.warnings]);
    setStage('review');
  };

  const scan = async () => {
    if (!image) return;
    setScanning(true);
    const r = await recognizeText(image);
    setScanning(false);
    const read = r.ok && r.lines.some((l) => l.trim());
    if (read) haptics.success(); else haptics.warn();
    if (!r.ok) return fill([], [r.reason]);
    fill(r.lines, read ? [] : ['We couldn’t read any text in that photo. Try a sharper, well-lit one, or type the items in.']);
  };

  const split = editorToItemSplit(items);
  const itemsSum = split.items.reduce((a, i) => a + i.price, 0);
  const computed = itemsSum + split.tax + split.serviceCharge - split.discount;
  const total = parseMoney(totalText);
  const fmt = (v: number) => formatMoney(v, currency);

  const next = () => {
    setError('');
    const named = split.items.filter((i) => i.name && i.price > 0);
    if (!named.length) return setError('Add at least one item with a name and a price');
    if (split.items.some((i) => !i.name && i.price > 0)) return setError('Every priced item needs a name');
    if (total <= 0) return setError('Enter the receipt total');
    if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return setError('Enter the date as YYYY-MM-DD, or leave it empty');
    const scope = scanScope(group?.id, params.friendId);
    const key = putPrefill({
      source: 'receipt', description: (items.merchant.trim() || 'Receipt').slice(0, 200) + (demo && !/demo/i.test(items.merchant) ? ' (demo receipt)' : ''), amount: total, currency,
      ...scope.prefill, mode: 'items', itemSplit: { ...split, items: split.items.filter((i) => i.name || i.price > 0) }, receiptUri: demo ? null : image, day: day || undefined,
    });
    router.replace({ pathname: '/expense/add', params: { prefill: key, ...scope.params } });
  };

  const demoReceipt = session?.mode === 'demo' && (
    <Button variant="ghost" title="Try a sample receipt (demo data)" onPress={() => { setDemo(true); fill(DEMO_RECEIPT_TEXT.split('\n'), ['Demo: this is sample receipt text, not a scan of your photo.']); }} />
  );

  return (
    <KeyboardScreen>
      <Stack.Screen options={{ title: 'Scan a receipt' }} />
      <KeyboardScroll contentContainerClassName={`px-4 pt-2 ${stage === 'pick' && !desktop ? 'flex-grow' : 'pb-16'}`}>
        {stage === 'pick' && (
          <View className={desktop ? 'gap-3' : 'flex-1'}>
            {desktop ? (
              <>
                <Text className="mt-4 text-sm leading-5 text-muted">
                  Text is read in this browser (the first scan downloads the free open-source reader). You check every item before anything is saved.
                </Text>
                <Dropzone tall label="Add a photo of the receipt" onPick={(uri) => { setImage(uri); setDemo(false); setStage('preview'); }} />
                <Button variant="ghost" title="Enter items by hand" onPress={() => fill([], [])} />
                {demoReceipt}
              </>
            ) : (
              // Phones: a calm explanation in the middle; the three ways in sit together at the bottom, under the thumb
              <Empty fill icon="receipt" title="Snap the bill, we’ll split it"
                body={`fracX reads each item and price ${Platform.OS === 'web' ? 'in this browser' : 'on your phone'}. You check everything before it’s saved.`} />
            )}
          </View>
        )}

        {stage === 'preview' && image && (
          <View className="gap-3">
            <Image source={{ uri: image }} className="mt-2 h-96 w-full rounded-xl bg-surface" resizeMode="contain" accessibilityLabel="Receipt photo preview" />
            <Button title="Scan receipt" pending={scanning && 'Reading…'} onPress={scan} />
            <Button variant="secondary" icon="refresh" title="Retake" onPress={() => { setImage(null); setStage('pick'); }} />
          </View>
        )}

        {stage === 'review' && (
          <View>
            {/* A total that doesn't add up comes first, in red, and only while it doesn't; it updates as prices are fixed */}
            {total > 0 && computed !== total && (
              <>
                <Banner ok={false} text={`The items add up to ${fmt(computed)}, but the receipt total is ${fmt(total)}. Recheck the prices against the receipt, or use the items’ total.`} />
                {computed > 0 && <Button small variant="secondary" title={`Use ${fmt(computed)}, the items’ total`} onPress={() => setTotalText(minorToInput(computed))} />}
              </>
            )}
            {/* What the reader wasn't sure of: things to check against the photo, not errors. The scanner's own
                total check is left out: the red line above says the same and stays current */}
            {notes.filter((n) => !n.startsWith('The printed total')).map((n) => <Banner key={n} ok={false} note text={n} />)}
            <SectionTitle>Merchant and date</SectionTitle>
            <Field value={items.merchant} onChangeText={(merchant) => setItems({ ...items, merchant })} placeholder="Merchant" maxLength={120} accessibilityLabel="Merchant" />
            <Field value={day} onChangeText={setDay} placeholder="Date YYYY-MM-DD (optional)" maxLength={10} keyboardType="numbers-and-punctuation" accessibilityLabel="Receipt date" />

            <SectionTitle>Items (line totals)</SectionTitle>
            <ItemSplitEditor state={items} onChange={setItems} currency={currency} />

            <SectionTitle>Total on the receipt</SectionTitle>
            <View className="h-14 flex-row items-center rounded-lg bg-surface px-4">
              <Text className="mr-2 text-lg text-muted">{symbolOf(currency)}</Text>
              <Input value={totalText} onChangeText={setTotalText} keyboardType="decimal-pad" placeholder="0.00"
                accessibilityLabel="Receipt total" className="h-full flex-1 text-[20px] font-semibold text-ink" />
            </View>
            {total > 0 && computed === total && <Banner ok text="Items + tax + service − discount match the total" />}

            <View className="mt-6 gap-3">
              {!!error && <Banner ok={false} text={error} />}
              {image && <Button variant="ghost" title="Retake photo" onPress={() => setStage('preview')} />}
            </View>
          </View>
        )}
      </KeyboardScroll>
      {stage === 'pick' && !desktop && (
        <Footer>
          <View className="gap-2">
            <Button icon="camera" title="Take a photo" onPress={() => pick(true)} />
            <Button variant="secondary" icon="images" title="Choose from gallery" onPress={() => pick(false)} />
            <Button variant="ghost" title="Enter items by hand" onPress={() => fill([], [])} />
            {demoReceipt}
          </View>
        </Footer>
      )}
      {stage === 'review' && <Footer><Button title="Next: who had what" onPress={next} /></Footer>}
    </KeyboardScreen>
  );
}

