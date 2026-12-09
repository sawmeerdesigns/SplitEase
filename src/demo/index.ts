// The one entry point for demo data (rule 16): import demo data only from '@/demo'.
// Exception: core/parsing/receiptParser.test.ts imports demoReceipt.ts directly, because it runs
// in plain Node, which can't resolve this index's '@/' imports (see the follow-up list).
export { buildDemoWorkspace } from './demoData';
export { DEMO_RECEIPT_TEXT } from './demoReceipt';
