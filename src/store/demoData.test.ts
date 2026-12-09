/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({ resolve: (await import('../services/testing/hooks.mjs')).resolve });
const { buildDemoWorkspace } = await import('./demoData.ts');
const { groupTransfers } = await import('../core/balances/balances.ts');

test('demo payments waiting for confirmation never exceed what the payer owes in that group', () => {
  const w = buildDemoWorkspace();
  for (const p of w.settlements.filter((s) => s.status === 'pending' && s.groupId)) {
    const owed = groupTransfers(w, w.groups.find((g) => g.id === p.groupId)!).find((t) => t.from === p.fromId && t.to === p.toId)?.amount ?? 0;
    assert.ok(p.amount <= owed, `pending ${p.amount} but only ${owed} owed`);
  }
});
