import { describe, expect, it } from 'vitest';
import { applyCloudRecords, applyCloudOperation, cloudData, decodeCloud, encodeCloud, type CloudSnapshot } from './cloudRecords';
import { CloudSync, type CloudCache, type CloudStore, type CloudTransport } from './cloudSync';
import { makeWorkspace } from './workspace';

const date = '2026-12-04';
const weight = (kg: number) => ({ date, kg, note: '' });
const weigh = (kg: number, expected: ReturnType<typeof weight> | null = null) =>
  (data: ReturnType<typeof cloudData>) => applyCloudOperation(data, { role: 'tracker', operation: { kind: 'weight', weight: weight(kg), expected } });

function setup(initialRevision = 1) {
  const existing = cloudData(makeWorkspace('demo'));
  existing.tracker.weights = [];
  const records = encodeCloud(existing);
  let snapshot: CloudSnapshot = { revision: initialRevision, updated_at: null, records: initialRevision ? records : [] };
  const receipts = new Map<string, Awaited<ReturnType<CloudTransport['apply']>>>();
  const faults = { loseNextResponse: false };
  const transport: CloudTransport = {
    read: async () => structuredClone(snapshot),
    async apply(id, attempt) {
      const received = receipts.get(id);
      if (received) return received;
      if (attempt.revision !== snapshot.revision) return { applied: false, revision: snapshot.revision, updated_at: snapshot.updated_at };
      snapshot = { revision: snapshot.revision + 1, updated_at: date, records: applyCloudRecords(snapshot.records, attempt.changes) };
      const result = { applied: true, revision: snapshot.revision, updated_at: snapshot.updated_at };
      receipts.set(id, result);
      if (faults.loseNextResponse) { faults.loseNextResponse = false; throw new Error('dropped response'); }
      return result;
    },
  };
  function device() {
    let cache: CloudCache | undefined;
    const connection = { online: true };
    const failures: unknown[] = [];
    const store: CloudStore = {
      load: async () => structuredClone(cache),
      update: async pick => {
        cache = pick(structuredClone(cache));
        return structuredClone(cache);
      },
    };
    const open = async () => {
      const engine = new CloudSync(store, transport, () => connection.online, () => {}, error => failures.push(error));
      await engine.load();
      await engine.sync();
      return engine;
    };
    return { connection, failures, open, current: () => cache };
  }
  return { device, faults, server: () => decodeCloud(snapshot.records) };
}

describe('synchronizacja Fit', () => {
  it('synchronizuje wagę, rozpoczęty trening, serie i zakończenie na drugim urządzeniu', async () => {
    const { device } = setup();
    const phone = await device().open(), pc = await device().open();
    const position = phone.data.tracker.positions[0];
    const variant = position.variants[0];
    const workout = {
      id: 'workout-one', day: position.day, date, positions: [position],
      results: { [position.id]: { variantId: variant.id, sets: [], notes: '', settings: '' } },
    };
    await phone.enqueue(weigh(72.5));
    await phone.enqueue(data => ({ ...data, workout }));
    await phone.sync();
    await pc.sync();
    expect(pc.data.tracker.weights).toEqual([weight(72.5)]);
    expect(pc.data.workout).toEqual(workout);
    const completed = { ...workout, results: { [position.id]: { ...workout.results[position.id], sets: [{ reps: 12, kg: 22.5, rir: null }] } } };
    await pc.enqueue(data => ({ ...data, workout: completed }));
    await pc.sync();
    await phone.sync();
    expect(phone.data.workout?.results[position.id]?.sets[0].reps).toBe(12);
    await phone.enqueue(data => applyCloudOperation(data, { role: 'tracker', operation: { kind: 'workout', workout: completed } }));
    await phone.sync();
    await pc.sync();
    expect(pc.data.workout).toBeUndefined();
    expect(pc.data.tracker.history.find(entry => entry.sessionId === workout.id)?.sets[0].kg).toBe(22.5);
  });

  it('odtwarza kolejkę po ponownym otwarciu offline i odzyskuje potwierdzenie utraconego zapisu', async () => {
    const { device, faults, server } = setup();
    const phone = device(), pc = await device().open();
    let fit = await phone.open();
    phone.connection.online = false;
    await fit.enqueue(weigh(78));
    expect(server().tracker.weights).toEqual([]);
    await pc.enqueue(data => ({ ...data, keepAwake: false }));
    await pc.sync();
    fit.close();
    fit = await phone.open();
    expect(fit.data.tracker.weights).toEqual([weight(78)]);
    phone.connection.online = true;
    faults.loseNextResponse = true;
    await fit.sync();
    expect(phone.failures).toHaveLength(1);
    expect(phone.current()?.queue[0].attempt).toBeTruthy();
    fit.close();
    fit = await phone.open();
    expect(fit.pendingCount).toBe(0);
    expect(fit.data.tracker.weights).toEqual([weight(78)]);
    expect(fit.data.keepAwake).toBe(false);
    expect(server().tracker.weights).toEqual([weight(78)]);
  });

  it('zachowuje konkurencyjny lokalny zapis w kolejce bez nadpisywania nowszej wagi', async () => {
    const { device, server } = setup();
    const phone = device(), pc = await device().open();
    const fit = await phone.open();
    phone.connection.online = false;
    await fit.enqueue(weigh(79));
    await pc.enqueue(weigh(80));
    await pc.sync();
    phone.connection.online = true;
    await fit.sync();
    expect(phone.current()?.conflict).toBeTruthy();
    expect(fit.pendingCount).toBe(1);
    expect(fit.data.tracker.weights).toEqual([weight(80)]);
    await fit.discardConflict();
    await fit.sync();
    expect(fit.pendingCount).toBe(0);
    expect(server().tracker.weights).toEqual([weight(80)]);
  });

  it('chroni przed drugim importem zainicjowanym równolegle na innym urządzeniu', async () => {
    const { device, server } = setup(0);
    const phone = device(), pc = await device().open();
    const fit = await phone.open();
    phone.connection.online = false;
    await fit.enqueue(data => ({ ...data, keepAwake: false }), true);
    await pc.enqueue(weigh(72), true);
    await pc.sync();
    phone.connection.online = true;
    await fit.sync();
    expect(phone.current()?.conflict).toBeTruthy();
    expect(server().keepAwake).toBe(true);
    expect(server().tracker.weights).toEqual([weight(72)]);
  });
});
