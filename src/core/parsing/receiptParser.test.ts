/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanOcrLine, detectCurrency, detectDate, parseAmountToken, parseReceipt } from './receiptParser.ts';

const NEPALI = `BHOJAN GRIHA RESTAURANT
Dillibazar Marg, Kathmandu
PAN: 301234567
ABBREVIATED TAX INVOICE
Bill No: 1234   Date: 2024-11-15
Table: 5   Pax: 3
Particulars        Qty  Rate   Amount
Chicken Momo        2   250.00  500.00
Veg Thukpa          1   220.00  220.00
Coke 500ml          3    80.00  240.00
Sub Total                        960.00
Discount                          60.00
Service Charge 10%                90.00
Taxable Amount                   990.00
VAT 13%                          128.70
Grand Total                   Rs 1,118.70
Cash                            1,200.00
Change                             81.30
Thank you! Visit again`;

const INDIAN = `CAFE COFFEE DAY
GSTIN: 29ABCDE1234F1Z5
Date: 15/11/2024  Time: 13:45
2 x Cappuccino      ₹ 360.00
Choco Muffin           150.00
Subtotal               510.00
CGST @2.5%              12.75
SGST @2.5%              12.75
Total               ₹ 535.50
UPI                    535.50`;

const US = `JOE'S DINER
123 Main St, Springfield
11/15/2024 7:42 PM
Burger            1   $12.99
Fries             2    $7.98
Soda                   $2.50
SUBTOTAL              $23.47
TAX                    $1.94
TIP                    $4.00
TOTAL                 $29.41
VISA ****1234         $29.41`;

test('Nepali restaurant bill with VAT, service charge and discount', () => {
  const r = parseReceipt(NEPALI);
  assert.equal(r.merchant, 'BHOJAN GRIHA RESTAURANT');
  assert.equal(r.date, '2024-11-15');
  assert.equal(r.currency, 'NPR');
  assert.deepEqual(r.items, [
    { name: 'Chicken Momo', quantity: 2, price: 50000 },
    { name: 'Veg Thukpa', quantity: 1, price: 22000 },
    { name: 'Coke 500ml', quantity: 3, price: 24000 },
  ]);
  assert.equal(r.subtotal, 96000);
  assert.equal(r.discount, 6000);
  assert.equal(r.serviceCharge, 9000);
  assert.equal(r.tax, 12870);
  assert.equal(r.total, 111870);
  assert.deepEqual(r.warnings, []);
});

test('Indian cafe bill: CGST + SGST add up, leading quantity, ₹', () => {
  const r = parseReceipt(INDIAN);
  assert.equal(r.merchant, 'CAFE COFFEE DAY');
  assert.equal(r.currency, 'INR');
  assert.equal(r.date, '2024-11-15');
  assert.deepEqual(r.items, [{ name: 'Cappuccino', quantity: 2, price: 36000 }, { name: 'Choco Muffin', quantity: 1, price: 15000 }]);
  assert.equal(r.tax, 2550);
  assert.equal(r.total, 53550);
  assert.deepEqual(r.warnings, []);
});

test('US diner: month/day date, tip counted as service, card line ignored', () => {
  const r = parseReceipt(US);
  assert.equal(r.merchant, "JOE'S DINER");
  assert.equal(r.currency, 'USD');
  assert.equal(r.date, '2024-11-15');
  assert.deepEqual(r.items.map((i) => [i.name, i.quantity, i.price]), [['Burger', 1, 1299], ['Fries', 2, 798], ['Soda', 1, 250]]);
  assert.equal(r.subtotal, 2347);
  assert.equal(r.tax, 194);
  assert.equal(r.serviceCharge, 400);
  assert.equal(r.total, 2941);
  assert.deepEqual(r.warnings, []);
});

test('noisy OCR: O for 0, l for 1, T0TAL', () => {
  const r = parseReceipt(['H0TEL EVEREST', 'Momo   25O.OO', 'Chowmein  l80.00', 'T0TAL  43O.OO']);
  assert.equal(r.merchant, 'HOTEL EVEREST');
  assert.deepEqual(r.items.map((i) => i.price), [25000, 18000]);
  assert.equal(r.total, 43000);
});

test('missing values: no total -> computed with a warning; no tax stays null', () => {
  const r = parseReceipt('Tea 50\nSamosa 2 x 30');
  assert.deepEqual(r.items, [{ name: 'Tea', quantity: 1, price: 5000 }, { name: 'Samosa', quantity: 2, price: 6000 }]);
  assert.equal(r.tax, null);
  assert.equal(r.total, 11000);
  assert.ok(r.warnings.some((w) => /No total/.test(w)));
  assert.ok(r.warnings.some((w) => /Currency/.test(w)));
});

test('mismatch between printed total and items is flagged, never fixed', () => {
  const r = parseReceipt('Rs\nDal Bhat 300\nTea 40\nTotal 400');
  assert.equal(r.total, 40000);
  assert.ok(r.warnings.some((w) => /doesn’t match/.test(w)));
});

test('column layout from OCR blocks is re-paired', () => {
  const r = parseReceipt(['Himalayan Java', 'Americano', 'Croissant', 'Total', '250.00', '180.00', '430.00']);
  assert.equal(r.merchant, 'Himalayan Java');
  assert.deepEqual(r.items.map((i) => [i.name, i.price]), [['Americano', 25000], ['Croissant', 18000]]);
  assert.equal(r.total, 43000);
  assert.ok(r.warnings.some((w) => /printed apart/.test(w)));
});

test('Bikram Sambat date is not mistaken for AD', () => {
  const r = parseReceipt('Mart\nMiti: 2081/08/15\nRice 1,500.00\nTotal 1,500.00');
  assert.equal(r.date, null);
  assert.ok(r.warnings.some((w) => /Bikram Sambat/.test(w)));
});

test('empty and garbage input never throws', () => {
  for (const x of ['', '\n\n', '@@@ ### %%%', 'x'.repeat(10000), '9'.repeat(40)]) {
    const r = parseReceipt(x);
    assert.equal(r.items.length, 0);
  }
});

test('helpers: amounts, currency, dates', () => {
  assert.equal(parseAmountToken('1,20,000.50'), 12000050);
  assert.equal(parseAmountToken('12,50'), 1250);
  assert.equal(parseAmountToken('1,200'), 120000);
  assert.equal(parseAmountToken('1.234'), null);
  assert.equal(detectCurrency('Total Rs. 500'), 'NPR');
  assert.equal(detectCurrency('Total Rs. 500', 'INR'), 'INR');
  assert.equal(detectCurrency('NPR 500'), 'NPR');
  assert.equal(detectCurrency('€ 12,50'), 'EUR');
  assert.equal(detectCurrency('£4.20'), 'GBP');
  assert.equal(detectCurrency('nothing'), null);
  assert.equal(detectDate(['15 Nov 2024'], null).date, '2024-11-15');
  assert.equal(detectDate(['Nov 15, 2024'], null).date, '2024-11-15');
  assert.equal(detectDate(['03/04/2024'], 'NPR').date, '2024-04-03');
  assert.equal(detectDate(['03/04/2024'], 'USD').date, '2024-03-04');
  assert.equal(detectDate(['31/02/2024'], null).date, null);
  assert.equal(cleanOcrLine('Rs l2O0'), 'Rs 1200');
  assert.equal(cleanOcrLine('Combo2 300'), 'Combo2 300');
});

test('discount printed as negative, EUR decimal comma', () => {
  const r = parseReceipt('Café Luna\nPasta 12,50\nWine 6,00\nDiscount -2,00\nTotal € 16,50');
  assert.equal(r.currency, 'EUR');
  assert.deepEqual(r.items.map((i) => i.price), [1250, 600]);
  assert.equal(r.discount, 200);
  assert.equal(r.total, 1650);
  assert.deepEqual(r.warnings.filter((w) => !/date/i.test(w)), []);
});

test('the demo sample receipt parses cleanly and matches its itemised demo expense', async () => {
  // eslint-disable-next-line import/no-restricted-paths -- follow-up: test reads the demo receipt text from src/demo (plain Node can't load src/demo/index.ts); move the fixture into core or load it via the test loader
  const { DEMO_RECEIPT_TEXT } = await import('../../demo/demoReceipt.ts');
  const r = parseReceipt(DEMO_RECEIPT_TEXT);
  assert.equal(r.merchant, 'THAKALI KITCHEN (DEMO)');
  assert.deepEqual(r.items.map((i) => [i.name, i.quantity, i.price]), [['Thakali Set', 3, 195000], ['Buff Momo', 2, 60000], ['Lemon Tea', 4, 32000]]);
  assert.deepEqual([r.subtotal, r.serviceCharge, r.tax, r.total], [287000, 28700, 41041, 356741]);
  assert.deepEqual(r.warnings, []);
});

test('QA: Total Qty / Total Savings lines are not the bill total', () => {
  assert.equal(parseReceipt('Shop\nMomo 2 150 300\nTea 1 50 50\nTotal 350\nTotal Qty 3').total, 35000);
  assert.equal(parseReceipt('Shop\nMomo 1250\nTOTAL 1250\nTotal Savings 100').total, 125000);
});

test('QA: the /- rupee suffix is an amount', () => {
  const r = parseReceipt('Shop\nMomo Rs. 1,250/-\nTotal Rs. 1,250/-');
  assert.deepEqual(r.items.map((i) => [i.name, i.price]), [['Momo', 125000]]);
  assert.equal(r.total, 125000);
});

test('QA: column re-pairing keeps a trailing Total out of the items', () => {
  const r = parseReceipt('Cafe\nMomo\nTea\nCoke\n300\n50\n60\nTotal\n410');
  assert.deepEqual(r.items.map((i) => [i.name, i.price]), [['Momo', 30000], ['Tea', 5000], ['Coke', 6000]]);
  assert.equal(r.total, 41000);
});

test('QA: void / negative lines cancel instead of adding', () => {
  for (const t of ['Cafe X\nMomo 150\nVoid Momo -150\nTea 50\nTotal 50', 'Cafe X\nMomo 150\nMomo 150-\nTea 50\nTotal 50']) {
    const r = parseReceipt(t);
    assert.equal(r.items.reduce((a, i) => a + i.price, 0), 5000, t);
    assert.ok(r.items.every((i) => i.price > 0));
  }
});

test('QA review: a hyphen glued to an item name is a separator, not a minus', () => {
  const r = parseReceipt(['Momo 150', 'Chicken Roll-150', 'Coke - 60', 'Total 360']);
  assert.deepEqual(r.items.map((i) => i.price), [15000, 15000, 6000]);
});

test('Apple Vision thermal receipt: price lines under item lines, R$/RS and comma decimals, key/value columns', () => {
  // Real iOS OCR output (phone number line removed): each row comes back as a label line then a price line.
  const r = parseReceipt([
    "CHIYA PASAL",
    "ESTIMATE INVOICE",
    "ORDER ID",
    "TAKEN BY",
    "STATUS",
    "TABLE",
    "ORDERED AT",
    "PRINTED AT",
    "; ORD~10395",
    ": Apple tab",
    ": PENDING",
    ": T1",
    ": 2026-12-10, 01:38:11 pm",
    ": 2026-12-10, 07:45:40 pm",
    "ITEMS",
    "1 x Black Tea",
    "RS,30,00",
    "1 x Chicken Keema Noodles",
    "R$.200,00",
    "5 x Masala Tea",
    "Rs.400.00",
    "1 x 04. Lady Killer Cloud HookahRs.600.00",
    "1 x Coke",
    "R$. 70.00",
    "1 x Milk Tea",
    "Rs.40.00",
    "SUBTOTAL",
    ": RS. 1340,00",
    "TAX (13%) : Rs.0.00",
    "DISCOUNT",
    ": Rs.0.00",
    "Add. Charge: Rs.0.00",
    "TOTAL",
    ": Rs. 1340.00",
    "THANK YOU FOR YOUR VISIT!",
  ], { fallbackCurrency: 'NPR' });
  assert.deepEqual(r.items.map((i) => [i.name, i.quantity, i.price]), [
    ['Black Tea', 1, 3000], ['Chicken Keema Noodles', 1, 20000], ['Masala Tea', 5, 40000],
    ['Lady Killer Cloud Hookah', 1, 60000], ['Coke', 1, 7000], ['Milk Tea', 1, 4000],
  ]);
  assert.equal(r.merchant, 'CHIYA PASAL');
  assert.equal(r.date, '2026-12-10');
  assert.equal(r.currency, 'NPR');
  assert.equal(r.subtotal, 134000);
  assert.equal(r.total, 134000);
  assert.deepEqual(r.warnings, []);
});

test('labels then prices in a column still pair by position, not with their neighbour', () => {
  const r = parseReceipt(['Cafe Mitra', 'Momo', 'Tea', 'Coke', '150', '40', '60', 'Total', '250']);
  assert.deepEqual(r.items.map((i) => [i.name, i.price]), [['Momo', 15000], ['Tea', 4000], ['Coke', 6000]]);
  assert.equal(r.total, 25000);
});

const CHIYA_ITEMS = [['Black Tea', 1, 3000], ['Chicken Keema Noodles', 1, 20000], ['Masala Tea', 5, 40000], ['Lady Killer Cloud Hookah', 1, 60000], ['Coke', 1, 7000], ['Milk Tea', 1, 4000]];

test('real Apple Vision output of the same receipt photographed tilted (+4° / −7°), at full size and at 800 px', () => {
  // Lines as macOS Vision returned them for rotated/resized copies of the CHIYA PASAL photo (header trimmed, phone number replaced).
  const head = ['CHIYA PASAL', 'ESTIMATE INVOICE', 'Mobile: 9800000000 | PAN/No:', 'ORDER ID', 'TABLE', ': ORD-10395', ': T1', ': 2026-12-10, 07:45:40 pm'];
  const variants = {
    rot4: ['ITEMS', '1 x Black Tea', 'R$,30,00 *', '1 x Chicken Keema Noodles', 'R$,200.00', '5 x Masala Tea', 'Rs.400,00º', '1 x 04, Lady Killer Cloud HookahRs.600,00', '1 x Coke', 'Rs.70.00', '1 x Milk Tea', 'RS.40.00', 'SUBTOTAL', ': RS. 1340.00', 'TAX (13%) : RS.0.00', 'DISCOUNT', ': RS,0.00', 'Add. Charge: Rs.0.00', 'TOTAL', ': RS. 1340.00', 'THANK YOU FOR YOUR VISIT!'],
    rotm7: ['1 x Black Tea', "Rs.30,00 '", '1 x Chicken Keema Noodles', 'Rs.200,00', '5 x Masala Tea', 'Rs.400,00', '1 x 04, Lady Killer Cloud HookahRs.600,00', '1 x Coke', 'Rs. 70,00', '1 x Milk Tea', 'Rs.40.00', 'SUBTOTAL', ': RS. 1340,00', 'TAX (13%) : RS.0,00', 'DISCOUNT', '; RS, 0,00', 'Add. Charge: Rs,0.00', 'TOTAL', ': Rs. 1340.00'],
    // full resolution: SUBTOTAL read as SUSTOTAL
    full: ['ITEMS', '1 x Black Tea', 'RS,30,00', '1 x Chicken Keema Noodles', 'R$.200,00', '5 x Masala Tea', 'Rs. 400.00', '1 x 04. Lady Killer Cloud HookahRs.600.00', '1 x Coke', 'R$. 70.00', '1 x Milk Tea', 'RS.40.00', 'SUSTOTAL', ': RS. 1340,00', 'TAX (13%) : Rs.0.00', 'DISCOUNT', ': Rs. 0,00', 'Add. Charge: Rs.0.00', 'TOTAL', ': R$. 1340.00'],
    // 800 px: the menu code is glued to the name and a price has a stray full stop
    small: ['1 x 04.Lady Killer Cloud HookahRs.600.00', '1 x Milk Tea', 'Rs.40.00.', 'TOTAL', ': Rs. 640.00'],
  };
  for (const [k, lines] of Object.entries(variants)) {
    const r = parseReceipt([...head, ...lines], { fallbackCurrency: 'NPR' });
    assert.equal(r.merchant, 'CHIYA PASAL', k);
    assert.equal(r.date, '2026-12-10', k);
    if (k === 'small') {
      assert.deepEqual(r.items.map((i) => [i.name, i.quantity, i.price]), [['Lady Killer Cloud Hookah', 1, 60000], ['Milk Tea', 1, 4000]], k);
      assert.equal(r.total, 64000, k);
    } else {
      assert.deepEqual(r.items.map((i) => [i.name, i.quantity, i.price]), CHIYA_ITEMS, k);
      assert.deepEqual([r.subtotal, r.total], [134000, 134000], k);
    }
    assert.deepEqual(r.warnings, [], k);
  }
});

test('Nepali restaurant: PAN, bill no, table, cashier, time and phone lines are not items; S.C. 10% and VAT 13%; Net Amount', () => {
  const r = parseReceipt([
    'HOTEL TIBET', 'Lazimpat, Kathmandu', 'Ph: 01-4412345', 'Mobile: 9841234567', 'PAN No: 600123456', 'Bill No: 2231',
    'Date: 12/11/2024', 'Table No: 7', 'Cashier: Ram', 'Time: 08:15 PM',
    'Mutton Sekuwa 1 650.00', 'Chicken Chilly 1 520.00',
    'Sub Total 1,170.00', 'S.C. 10% 117.00', 'VAT 13% 167.31', 'Net Amount 1,454.31',
  ], { fallbackCurrency: 'NPR' });
  assert.equal(r.merchant, 'HOTEL TIBET');
  assert.equal(r.date, '2024-11-12');
  assert.deepEqual(r.items.map((i) => [i.name, i.quantity, i.price]), [['Mutton Sekuwa', 1, 65000], ['Chicken Chilly', 1, 52000]]);
  assert.deepEqual([r.subtotal, r.serviceCharge, r.tax, r.total], [117000, 11700, 16731, 145431]);
  assert.deepEqual(r.warnings, []);
});

test('Svc Chg, Sub-total, Vat @ 13%, Total Amount', () => {
  const r = parseReceipt('Kathmandu Kitchen\n12-11-2024\nPizza 900\nPasta 600\nSub-total 1500\nSvc Chg 10% 150\nVat @ 13% 214.50\nTotal Amount 1864.50', { fallbackCurrency: 'NPR' });
  assert.deepEqual([r.subtotal, r.serviceCharge, r.tax, r.total], [150000, 15000, 21450, 186450]);
  assert.deepEqual(r.warnings, []);
});

test('qty × rate × amount rows (with and without "x", after a serial number), Gross Amount, Discount, Payable', () => {
  const r = parseReceipt([
    'Bakery Cafe', 'Date: 2024-11-15', 'SN Particulars Qty Rate Amount',
    '1 Coffee 2 x 150.00 300.00', '2 Cake 2 150 300', '3 Cookies 3 40.00 120.00',
    'Gross Amount 720.00', 'Discount 10% 72.00', 'Payable 648.00',
  ], { fallbackCurrency: 'NPR' });
  assert.deepEqual(r.items.map((i) => [i.name, i.quantity, i.price]), [['Coffee', 2, 30000], ['Cake', 2, 30000], ['Cookies', 3, 12000]]);
  assert.deepEqual([r.subtotal, r.discount, r.total], [72000, 7200, 64800]);
  assert.deepEqual(r.warnings, []);
});

test('thousands separators: 1,340.00 and Indian 1,34,000.00; Bill Amount; Grand Total beats Total', () => {
  const r = parseReceipt('Hamro Electronics\n15 Nov 2024\nLED TV 1 1,34,000.00 1,34,000.00\nHDMI Cable 2 670.00 1,340.00\nTotal 1,35,340.00\nBill Amount 1,35,340.00', { fallbackCurrency: 'NPR' });
  assert.deepEqual(r.items.map((i) => [i.name, i.quantity, i.price]), [['LED TV', 1, 13400000], ['HDMI Cable', 2, 134000]]);
  assert.equal(r.total, 13534000);
  assert.deepEqual(r.warnings, []);
  assert.equal(parseReceipt('Cafe\nMomo 300\nTotal 300\nVAT 39\nGrand Total 339').total, 33900);
});

test('item names wrapped onto two lines', () => {
  const r = parseReceipt([
    'Roadhouse Cafe', '2024-11-15', 'Particulars Qty Rate Amount',
    'Chicken Tandoori Pizza', 'Large 1 1,050.00 1,050.00', // the name continues on the price line
    'Basmati Rice 5kg', '2 x 650.00 1,300.00', // the price line has no name at all
    'Virgin Mojito 1 350.00 350.00',
    'Total 2,700.00',
  ], { fallbackCurrency: 'NPR' });
  assert.deepEqual(r.items.map((i) => [i.name, i.quantity, i.price]), [['Chicken Tandoori Pizza Large', 1, 105000], ['Basmati Rice 5kg', 2, 130000], ['Virgin Mojito', 1, 35000]]);
  assert.equal(r.total, 270000);
  assert.deepEqual(r.warnings, []);
});

test('OCR confusions inside amounts: S for 5, l for 1, O for 0, R5 / Rs, for Rs, stray specks', () => {
  const r = parseReceipt(['Momo Hut', '2024-11-15', 'Buff Momo R5 2S0.00', 'Tea Rs, l2O', 'Coke Rs.l6O', 'TOTAL Rs S30.00']);
  assert.deepEqual(r.items.map((i) => [i.name, i.price]), [['Buff Momo', 25000], ['Tea', 12000], ['Coke', 16000]]);
  assert.equal(r.total, 53000);
  assert.equal(r.currency, 'NPR');
  assert.equal(cleanOcrLine('Rs.40.00.'), 'Rs.40.00');
  assert.equal(cleanOcrLine('R$,30,00 *'), 'R$,30,00');
  assert.equal(cleanOcrLine('Size S 30'), 'Size S 30');
});

test('Devanagari digits and words', () => {
  const r = parseReceipt('नमस्ते पसल\nमिति: २०८१/०८/२५\nचाउचाउ १२०\nचिया २ x ४०\nजम्मा रु. २००');
  assert.equal(r.merchant, 'नमस्ते पसल');
  assert.deepEqual(r.items.map((i) => [i.name, i.quantity, i.price]), [['चाउचाउ', 1, 12000], ['चिया', 2, 8000]]);
  assert.equal(r.total, 20000);
  assert.equal(r.currency, 'NPR');
  assert.equal(r.date, null); // २०८१ is a BS year
  assert.ok(r.warnings.some((w) => /Bikram Sambat/.test(w)));
  assert.equal(cleanOcrLine('१,३४०.००'), '1,340.00');
});

test('BS and AD dates both printed: the AD one wins, in either order; BS only stays empty', () => {
  assert.equal(parseReceipt('Shop\nMiti: 2081/08/25\nDate: 10/12/2024\nRice 100\nTotal 100').date, '2024-12-10');
  assert.equal(parseReceipt('Shop\nDate: 2024-12-10\n25/08/2081 BS\nRice 100\nTotal 100').date, '2024-12-10');
  assert.equal(parseReceipt('Shop\nDate: 2081-08-25\nRice 100\nTotal 100').date, null);
});

test('items that do not add up: the printed total is kept and the mismatches are flagged', () => {
  const r = parseReceipt('Cafe\n2024-11-15\nMomo 300\nTea 50\nSub Total 400\nVAT 13% 52\nGrand Total 452');
  assert.equal(r.total, 45200);
  assert.equal(r.subtotal, 40000);
  assert.ok(r.warnings.some((w) => /subtotal/.test(w)));
});

test('Apple Vision columns: "2 x Item" names, then a Rs price column; order id and Add. Charge are not items', () => {
  // Real OCR output (Apple Vision) of a Chiya Pasal estimate invoice, photographed as HEIC on an iPhone.
  const lines = [
    "CHIYA PASAL",
    "ESTIMATE INVOICE",
    "Mobile: 9863181047 | PAN/No:",
    "ORDER ID",
    "ORD-10510",
    "TAKEN BY",
    "Apple tab",
    "STATUS",
    "PENDING",
    "TABLE",
    "ORDERED AT",
    "PRINTED AT",
    "2026-12-12, 11:38:31 am",
    "2026-12-12, 02:54:49 pm",
    "ITEMS",
    "2 x Milk Tea",
    "1 x Black Tea",
    "2 x Chicken Thukpa",
    "1 x Surya Light",
    "1 x Kadak Black Tea",
    "Rs,80.00",
    "Rs.30.00",
    "Rs.490.00",
    "Rs.30.00",
    "Rs.60.00",
    "SUBTOTAL : R$.690.00",
    "TAX (13%) : Rs.0,00",
    "DISCOUNT : Rs.0,00",
    "Add. Charge: Rs.0.00",
    "TOTAL",
    ": R$.690.00",
    "THANK YOU FOR YOUR VISIT!"
  ];
  const r = parseReceipt(lines, { fallbackCurrency: 'NPR' });
  assert.deepEqual(r.items, [
    { name: 'Milk Tea', quantity: 2, price: 8000 },
    { name: 'Black Tea', quantity: 1, price: 3000 },
    { name: 'Chicken Thukpa', quantity: 2, price: 49000 },
    { name: 'Surya Light', quantity: 1, price: 3000 },
    { name: 'Kadak Black Tea', quantity: 1, price: 6000 },
  ]);
  assert.equal(r.subtotal, 69000);
  assert.equal(r.total, 69000);
  assert.equal(r.merchant, 'CHIYA PASAL');
  assert.equal(r.date, '2026-12-12');
  assert.ok(!r.warnings.some((w) => /add up|match/.test(w)), r.warnings.join('; '));
});

test('tesseract (web) on the same receipt: "Rs ,80.00" / "Rs,30.00", "1 % Item" for "1 x", ORDER ID line', () => {
  const lines = ['CHIYA PASAL', 'ESTIMATE INVOICE', 'Bi 1c: 863181047 | PAN/No:', '', 'ORDER ID: ORO-10510', '', 'TAKEN BY : Apple tab', '', 'STATUS : PENDING', '', 'TABLE YET', '',
    'ORDERED AT 1 2026-12-12, 11:38:31 am', 'PRINTED AT : 2026-12-12, 02;54:49 pm', 'ITEMS', '', '2 x Milk Tea Rs ,80.00', '', '1 % Black Tea Rs.30.00', '2 x Chicken Thukpa Rs.480.00',
    '1% Surya Light Rs,30.00', '1 x Kadak Black Tea Rs, 80.00', 'SUBTOTAL  : Rs.B90.00', '', 'TAX (13%) : Rs.0,00', 'DISCOUNT + Rs.C,00', 'Add, Charge; Rs,0.00', 'TOTAL : Rs.690.00', '',
    'he THANK YOU FOR YOUR VISIT!', '~ .', '~', ''];
  const r = parseReceipt(lines);
  // 480 and 80 are tesseract misreading 490 and 60: the parser keeps what was read, and the total check flags it
  assert.deepEqual(r.items.map((i) => [i.name, i.quantity, i.price]), [
    ['Milk Tea', 2, 8000], ['Black Tea', 1, 3000], ['Chicken Thukpa', 2, 48000], ['Surya Light', 1, 3000], ['Kadak Black Tea', 1, 8000],
  ]);
  assert.equal(r.total, 69000);
  assert.ok(r.warnings.includes('The printed total 690 doesn’t match items + tax + service − discount (700). Check the prices against the photo'), r.warnings.join('; '));
});
