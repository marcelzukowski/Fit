import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../.test-runtime/node_modules/@electric-sql/pglite/dist/index.js';

const db = new PGlite();
const owner = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
let serial = 0;
const mutation = () => `10000000-0000-4000-8000-${String(++serial).padStart(12, '0')}`;
const migration = await readFile(new URL('../migrations/202612040002_fit_cloud.sql', import.meta.url), 'utf8');
await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  create table public.fit_google_sessions(id int primary key);
  insert into public.fit_google_sessions values (42);
  create publication supabase_realtime for table public.fit_google_sessions;
`);
await db.exec(migration);
await db.query('insert into auth.users values ($1), ($2)', [owner, other]);
await db.query('insert into public.fit_cloud_owners values ($1)', [owner]);
const identity = async (id, role = 'authenticated') => {
  await db.exec(`reset role; set role ${role}`);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id ?? '']);
};
const get = async () => (await db.query('select public.fit_cloud_get() result')).rows[0].result;
const apply = async (revision, changes, id = mutation()) => (await db.query(
  'select public.fit_cloud_apply($1, $2, $3::jsonb) result', [revision, id, JSON.stringify(changes)],
)).rows[0].result;
const denied = async (fn, code = '42501') => assert.rejects(fn, error => error.code === code);
await identity(null, 'anon');
await denied(get);
await denied(() => apply(0, []));
await identity(null);
await denied(get);
await identity(other);
await denied(get);
await denied(() => apply(0, []));
await identity(owner);
assert.deepEqual(await get(), { revision: 0, updated_at: null, records: [] });
for (const table of ['owners', 'workspaces', 'records', 'receipts']) {
  await denied(() => db.query(`delete from public.fit_cloud_${table}`));
}
await denied(() => db.query('select * from public.fit_cloud_owners'));
await denied(() => db.query('select * from public.fit_cloud_receipts'));
await denied(() => db.query('select * from public.fit_cloud_records'));
const initial = [
  { kind: 'weight', id: '2026-12-04', value: { date: '2026-12-04', kg: 80 } },
  { kind: 'history', id: 'row-1', value: { session: 'same', day: '2026-12-04' } },
  { kind: 'history', id: 'row-2', value: { session: 'same', day: '2026-12-04' } },
  { kind: 'draft', id: 'current', value: null },
];
const id = mutation();
const first = await apply(0, initial, id);
assert.equal(first.applied, true);
assert.equal(first.revision, 1);
assert.deepEqual(await apply(0, initial, id), first);
await denied(() => apply(0, [], id), '22023');
assert.equal((await apply(0, [])).applied, false);
assert.equal((await get()).records.length, 4);
assert.equal((await get()).records.find(r => r.kind === 'draft').value, null);
await apply(1, [{ kind: 'weight', id: '2026-12-04', value: { date: '2026-12-04', kg: 81 } }]);
assert.deepEqual(await apply(0, initial, id), first); // Receipt survives subsequent mutations.
assert.equal((await get()).records.filter(r => r.kind === 'weight').length, 1);
const invalid = [
  [{ kind: 'unknown', id: 'x', value: 1 }],
  [{ kind: 'draft', id: '', value: 1 }],
  [{ kind: 'draft', id: 'x' }],
  [{ kind: 'draft', id: 'x', value: null, remove: true }],
  [{ kind: 'draft', id: 'x', remove: false }],
  [{ kind: 'draft', id: 'x', value: 1, extra: true }],
  [{ kind: 'weight', id: '2026-12-04', value: { date: '2026-12-05' } }],
  [{ kind: 'weight', id: '2026-12-04', value: null }],
  [{ kind: 'workout', id: 'another', value: {} }],
  [{ kind: 'draft', id: 'x', value: 1 }, { kind: 'draft', id: 'x', remove: true }],
];
for (const changes of invalid) await denied(() => apply(2, changes), '22023');
await assert.rejects(() => apply(2, [{ kind: 'weight', id: '2026-02-30', value: { date: '2026-02-30' } }]));
assert.equal((await get()).revision, 2);
await apply(2, [{ kind: 'draft', id: 'current', remove: true }]);
assert.equal((await get()).records.length, 3);
assert.equal((await db.query('select * from public.fit_cloud_workspaces')).rows.length, 1);
await identity(other);
assert.equal((await db.query('select * from public.fit_cloud_workspaces')).rows.length, 0);
await db.exec('reset role');
assert.equal((await db.query('select * from public.fit_google_sessions')).rows[0].id, 42);
assert.deepEqual((await db.query("select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by tablename")).rows.map(r => r.tablename), ['fit_cloud_workspaces', 'fit_google_sessions']);
await db.query('delete from public.fit_cloud_owners where user_id = $1', [owner]);
await identity(owner);
await denied(get);
await denied(() => apply(3, []));
assert.equal((await db.query('select * from public.fit_cloud_workspaces')).rows.length, 0);
await db.close();
console.log('PASS: owner isolation, direct-write denial, CAS, retries, null/delete, validation, weight uniqueness, history preservation, publication addition, revocation');
