import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearToasts, toast, toasts } from './toasts.ts';

test('a sticky error survives three newer toasts; clearToasts empties the stack', () => {
  toast('Change undone', 'rolled back');
  toast('Synced'); toast('Saved'); toast('Linked');
  assert.deepEqual(toasts().map((t) => t.title), ['Change undone', 'Saved', 'Linked']);
  clearToasts();
  assert.equal(toasts().length, 0);
});
