import { applyCloudRecords, decodeCloud, diffCloud, rebaseCloud, type CloudData, type CloudSnapshot, type RecordChange, type RecordEdit } from './cloudRecords';

type Attempt = { revision: number; changes: RecordChange[] };
type Queued = { id: string; edits: RecordEdit[]; initial?: boolean; attempt?: Attempt };
export type CloudCache = { snapshot: CloudSnapshot; queue: Queued[]; verified: boolean; conflict?: string };
type Saved = { applied: boolean; revision: number; updated_at: string | null };
export type CloudTransport = { read(): Promise<CloudSnapshot>; apply(id: string, attempt: Attempt): Promise<Saved> };
export type CloudStore = {
  load(): Promise<CloudCache | undefined>;
  update(update: (previous: CloudCache | undefined) => CloudCache): Promise<CloudCache>;
};

const empty = (): CloudCache => ({ snapshot: { revision: 0, updated_at: null, records: [] }, queue: [], verified: false });
const visibleRecords = (cache: CloudCache) => cache.conflict || !cache.queue.length ? cache.snapshot.records :
  applyCloudRecords(cache.snapshot.records, cache.queue.flatMap(item => item.edits.map(edit => edit.change)));
const view = (cache: CloudCache) => decodeCloud(visibleRecords(cache));

export class CloudSync {
  private cache = empty();
  private serial: Promise<unknown> = Promise.resolve();
  private task: Promise<void> | undefined;
  private requested = false;
  private closed = false;

  constructor(private store: CloudStore, private transport: CloudTransport, private online: () => boolean,
    private notify: (cache: CloudCache, data: CloudData) => void, private failed: (error: unknown) => void) {}

  async load() {
    const saved = await this.store.load();
    if (!this.closed) {
      this.cache = saved ?? empty();
      this.notify(this.cache, view(this.cache));
    }
  }

  get data() { return view(this.cache); }
  get confirmedData() { return decodeCloud(this.cache.snapshot.records); }
  get pendingCount() { return this.cache.queue.length; }

  private commit(pick: (cache: CloudCache) => CloudCache) {
    const next = this.serial.catch(() => undefined).then(async () => {
      if (this.closed) return;
      this.cache = await this.store.update(previous => pick(previous ?? empty()));
      if (!this.closed) this.notify(this.cache, view(this.cache));
    });
    this.serial = next;
    return next;
  }

  async enqueue(update: (data: CloudData) => CloudData, initial = false) {
    if (this.closed || !this.cache.verified) throw new Error('Zaloguj się do Fit przed zapisem.');
    await this.commit(cache => {
      if (cache.conflict) throw new Error('Rozwiąż konflikt zapisu w ustawieniach Fit.');
      if (initial && (cache.snapshot.revision || cache.queue.length)) throw new Error('Baza Fit zawiera już dane.');
      const records = visibleRecords(cache);
      const current = decodeCloud(records);
      const edits = diffCloud(records, current, update(current));
      return edits.length ? { ...cache, queue: [...cache.queue, { id: crypto.randomUUID(), edits, initial }] } : cache;
    });
    void this.sync();
  }

  async discardConflict() {
    await this.commit(cache => cache.conflict ? { ...cache, queue: cache.queue.filter(item => item.id !== cache.conflict), conflict: undefined } : cache);
    void this.sync();
  }

  sync(): Promise<void> {
    if (this.closed || !this.online()) return Promise.resolve();
    this.requested = true;
    if (this.task) return this.task;
    this.task = this.run().catch(error => { if (!this.closed) this.failed(error); }).finally(() => {
      this.task = undefined;
      if (this.requested && !this.closed && this.online()) void this.sync();
    });
    return this.task;
  }

  close() { this.closed = true; }

  private async pull() {
    const snapshot = await this.transport.read();
    await this.commit(cache => ({ ...cache, verified: true, snapshot: snapshot.revision >= cache.snapshot.revision ? snapshot : cache.snapshot }));
  }

  private async run() {
    while (this.requested && !this.closed && this.online()) {
      this.requested = false;
      await this.pull();
      let races = 0;
      while (!this.closed && this.online() && !this.cache.conflict && this.cache.queue.length) {
        const head = this.cache.queue[0];
        if (!head.attempt) {
          await this.commit(cache => {
            const first = cache.queue[0];
            if (first?.id !== head.id || first.attempt) return cache;
            if (first.initial && cache.snapshot.revision) return { ...cache, conflict: first.id };
            const changes = rebaseCloud(cache.snapshot.records, first.edits);
            if (changes === null) return { ...cache, conflict: first.id };
            if (!changes.length) return { ...cache, queue: cache.queue.slice(1) };
            return { ...cache, queue: [{ ...first, attempt: { revision: cache.snapshot.revision, changes } }, ...cache.queue.slice(1)] };
          });
        }
        const current = this.cache.queue[0];
        if (this.closed || this.cache.conflict || current?.id !== head.id || !current.attempt) continue;
        const attempt = current.attempt;
        // The exact in-flight request is saved before sending. A retry can recover a lost success response.
        const response = await this.transport.apply(current.id, attempt);
        if (!response.applied) {
          await this.commit(cache => cache.queue[0]?.id === current.id && cache.queue[0].attempt?.revision === attempt.revision ?
            { ...cache, queue: [{ ...cache.queue[0], attempt: undefined }, ...cache.queue.slice(1)] } : cache);
          await this.pull();
          if (++races === 5) throw new Error('Inne urządzenie zapisuje dane. Fit spróbuje ponownie.');
          continue;
        }
        races = 0;
        await this.commit(cache => {
          if (cache.queue[0]?.id !== current.id) return cache;
          const snapshot = cache.snapshot.revision === attempt.revision ? {
            revision: response.revision, updated_at: response.updated_at, records: applyCloudRecords(cache.snapshot.records, attempt.changes),
          } : cache.snapshot;
          return { ...cache, snapshot, queue: cache.queue.slice(1), conflict: undefined };
        });
        // A replay can refer to an older revision if another device saved in the meantime.
        if (this.cache.snapshot.revision < response.revision) await this.pull();
      }
    }
  }
}
