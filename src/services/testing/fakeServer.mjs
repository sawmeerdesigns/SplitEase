// Just enough of the server for sync tests: tables in memory, guest foreign keys, save_expense. srv.inject[key]
// (e.g. 'guest_profiles:upsert', 'rpc:save_expense', 'storage.upload') can answer a call instead.
export const ME = '11111111-1111-4111-8111-111111111111';
export function makeServer() {
  const t = { groups: [], group_members: [], expenses: [], expense_payers: [], expense_splits: [], expense_comments: [], settlements: [], activity: [],
    guest_profiles: [], notifications: [], payment_profiles: [], expense_receipts: [], receipt_items: [], receipt_item_assignments: [],
    profiles: [{ id: ME, email: 'me@x.io', name: 'Me', color: '#000', default_currency: 'NPR', notification_prefs: {} }] };
  const srv = { t, inject: {} };
  const ok = (data = null) => ({ data, error: null });
  const fk = { data: null, error: { code: '23503', message: 'violates foreign key constraint' } };
  const guestKnown = (id) => !id || t.guest_profiles.some((g) => g.id === id);
  globalThis.__auth = () => ({ data: { session: { user: { id: ME } } }, error: null });
  globalThis.__handler = (op) => {
    const key = op.kind === 'rpc' ? `rpc:${op.fn}` : op.kind.startsWith('storage') ? op.kind : `${op.table}:${op.kind}`;
    const injected = srv.inject[key]?.(op);
    if (injected) return injected;
    if (op.kind === 'select') return ok(op.range?.[0] > 0 ? [] : t[op.table] ?? []);
    if (op.kind === 'upsert') {
      for (const r of [op.row].flat()) {
        if (op.table === 'group_members') {
          if (!guestKnown(r.guest_id)) return fk;
          t.group_members.push({ user_id: null, guest_id: null, ...r });
          continue;
        }
        if (op.table === 'settlements' && (!guestKnown(r.from_guest_id) || !guestKnown(r.to_guest_id))) return fk;
        if (!t[op.table].some((x) => x.id === r.id)) t[op.table].push({ created_by: ME, ...r });
      }
      return ok();
    }
    if (op.kind === 'rpc' && op.fn === 'save_expense') {
      const { e, payers, splits } = op.args;
      if (![...payers, ...splits].every((p) => guestKnown(p.guest_id))) return { data: null, error: { code: 'P0001', message: 'unknown or already linked guest' } };
      if (e.group_id && !t.groups.some((g) => g.id === e.group_id)) return { data: null, error: { code: 'P0001', message: 'you are not a member of this group' } };
      t.expenses = t.expenses.filter((x) => x.id !== e.id).concat({ created_by: ME, ...e });
      t.expense_payers = t.expense_payers.filter((x) => x.expense_id !== e.id).concat(payers.map((p) => ({ expense_id: e.id, user_id: null, guest_id: null, ...p })));
      t.expense_splits = t.expense_splits.filter((x) => x.expense_id !== e.id).concat(splits.map((p) => ({ expense_id: e.id, user_id: null, guest_id: null, ...p })));
      return ok();
    }
    if (op.kind === 'storage.upload') return ok({ path: op.path });
    return ok();
  };
  return srv;
}
