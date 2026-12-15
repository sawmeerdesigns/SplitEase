// Stand-ins for react-native, expo-linking, expo-web-browser, AsyncStorage, infrastructure/supabase/client and shared/components/ui under node:test.
// The fake Supabase client sends every awaited call to globalThis.__handler(op) and logs it in globalThis.__log.
export const AppState = { addEventListener() {} };
export const Platform = { OS: 'ios', select: (o) => o.ios ?? o.native ?? o.default };
export const createURL = (path = '') => `fracx://${path}`; // a Release build's shape: '/x' gives fracx:///x
const mem = new Map();
export default { getItem: async (k) => mem.get(k) ?? null, setItem: async (k, v) => void mem.set(k, v), removeItem: async (k) => void mem.delete(k) };

globalThis.__notes = [];
export const notify = (title, message) => globalThis.__notes.push([title, message]);

globalThis.__log = [];
const call = (op) => { globalThis.__log.push(op); return Promise.resolve(globalThis.__handler(op)); };
function table(name) {
  const op = { table: name, kind: 'select', filters: [] };
  const b = {
    select(columns) { op.columns = columns; return b; },
    upsert(row, opts) { Object.assign(op, { kind: 'upsert', row, opts }); return b; },
    update(row) { Object.assign(op, { kind: 'update', row }); return b; },
    insert(row) { Object.assign(op, { kind: 'insert', row }); return b; },
    delete() { op.kind = 'delete'; return b; },
    eq(k, v) { op.filters.push([k, v]); return b; },
    in(k, v) { op.filters.push([k, v]); return b; },
    order() { return b; },
    range(a, z) { op.range = [a, z]; return b; },
    then(res, rej) { return call(op).then(res, rej); },
  };
  return b;
}
export const supabase = {
  from: table,
  rpc: (fn, args) => call({ kind: 'rpc', fn, args }),
  // tests replace methods here (signInWithPassword, setSession, …) as needed
  auth: { getSession: async () => globalThis.__auth(), signOut: async () => ({ error: null }) },
  storage: { from: (bucket) => ({
    upload: (path) => call({ kind: 'storage.upload', bucket, path }),
    remove: (paths) => call({ kind: 'storage.remove', bucket, paths }),
    createSignedUrl: async () => ({ data: null }), createSignedUrls: async () => ({ data: [] }),
  }) },
};
export const openAuthSessionAsync = async () => ({ type: 'cancel' });
