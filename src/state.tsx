import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { applyDiary, type Diary, type DiaryOperation, diaryChanges, parseDiary, readDiaryRaw } from './diary';
import { demoBook, demoDiary, demoTracker } from './demo';
import { loadLocal, saveLocal } from './local';
import type { Book } from './recipes';
import { GoogleError, googleToken, loadIdentity, readBook, readTracker, type Settings, sheetsClient, sourceIds, type Sources, type Token } from './sheets';
import { parseTracker, type Tracker, trackerChanges, type TrackerOperation, type Workout } from './tracker';

type PendingPayload = { role: 'diary'; operations: DiaryOperation[] } | { role: 'tracker'; operation: TrackerOperation };
type Pending = PendingPayload & { id: string; createdAt: string };
export type Shopping = { selected: Record<string, number>; checked: string[] };
export type Workspace = {
  mode: 'demo' | 'google';
  settings: Settings;
  book: Book;
  diary: Diary;
  tracker: Tracker;
  bookAt?: string;
  readAt?: string;
  writeAt?: string;
  pending: Pending[];
  favorites: string[];
  shopping: Shopping;
  workout?: Workout;
  drafts: Record<string, unknown>;
  keepAwake: boolean;
};
type Status = { kind: 'busy' | 'ok' | 'error' | 'info'; text: string };
const emptyData = { book: { products: [], recipes: [], warnings: [] }, diary: { meals: [], templates: [], goals: [] }, tracker: { history: [], positions: [], weights: [], warnings: [] } };
const make = (mode: Workspace['mode']): Workspace => ({
  mode, settings: { clientId: import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '', book: '', diary: '', tracker: '' },
  ...(mode === 'demo' ? { book: demoBook, diary: demoDiary, tracker: demoTracker } : emptyData),
  shopping: { selected: {}, checked: [] }, pending: [], favorites: [], drafts: {}, keepAwake: true,
});
const message = (error: unknown) => error instanceof Error ? error.message : 'Nieznany błąd.';
type Fit = {
  data: Workspace;
  ready: boolean;
  online: boolean;
  authorization: 'none' | 'read' | 'write';
  identityReady: boolean;
  identityError: string;
  status: Status | null;
  prepareIdentity: () => void;
  useMode: (mode: Workspace['mode']) => Promise<void>;
  update: (patch: Partial<Workspace>) => Promise<void>;
  draft: (key: string, value: unknown) => Promise<void>;
  connect: (draft: Settings, writable: boolean) => Promise<void>;
  refresh: (bookOnly?: boolean) => Promise<void>;
  submit: (payload: PendingPayload) => Promise<boolean>;
  send: (id: string) => Promise<boolean>;
  discard: (id: string) => Promise<void>;
  clear: () => Promise<void>;
};
const AppContext = createContext<Fit | null>(null);
export function useFit() {
  const fit = useContext(AppContext);
  if (!fit) throw new Error('FitProvider jest wymagany.');
  return fit;
}

function applyDemo(state: Workspace, payload: PendingPayload): Partial<Workspace> {
  if (payload.role === 'diary') return { diary: applyDiary(state.diary, payload.operations) };
  const op = payload.operation;
  const tracker = structuredClone(state.tracker);
  if (op.kind === 'weight') {
    tracker.weights = [...tracker.weights.filter(item => item.date !== op.weight.date), op.weight];
  } else if (op.kind === 'plan') {
    tracker.positions = [...tracker.positions.filter(item => item.id !== op.position.id), op.position];
  } else if (op.kind === 'history') {
    const existing = tracker.history.find(item => item.number === op.entry.number);
    if (!existing || existing.mode !== 'Plan') throw new Error('Zmieniaj tylko zapisane sesje planu.');
    tracker.history = tracker.history.map(item => item.number === op.entry.number ? structuredClone(op.entry) : item);
  } else if (op.kind === 'workout') {
    const w = op.workout;
    if (tracker.history.some(item => item.date === w.date && item.mode === 'Plan')) throw new Error('Na ten dzień jest już zapisana sesja.');
    let number = Math.max(0, ...tracker.history.map(item => item.number));
    for (const pos of w.positions) {
      if (!(pos.id in w.results)) throw new Error('Uzupełnij lub pomiń wszystkie pozycje.');
      const result = w.results[pos.id];
      if (!result) continue;
      const variant = pos.variants.find(item => item.id === result.variantId);
      if (!variant) throw new Error('Brak wariantu w pozycji.');
      if (!result.sets.length || result.sets.length > 4) throw new Error('Zapisz od jednej do czterech serii.');
      tracker.history.push({ number: ++number, date: w.date, sessionId: w.id, mode: 'Plan', day: w.day, variantId: variant.id,
        result: result.sets.map(set => (set.kg == null ? variant.loadType : set.kg + ' kg') + ' × ' + set.reps).join(' / '),
        loadType: variant.loadType, sets: result.sets, settings: result.settings, notes: result.notes, status: 'OK' });
      const current = tracker.positions.find(item => item.id === pos.id);
      if (current && !current.variants.some(item => item.id === variant.id)) current.variants = pos.variants;
    }
    if (!tracker.history.some(item => item.sessionId === w.id)) throw new Error('Wymagane jest jedno wykonane ćwiczenie.');
  }
  return { tracker };
}

export function FitProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Workspace>(() => make('demo'));
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [status, setStatus] = useState<Status | null>(null);
  const [token, setToken] = useState<Token | null>(null);
  const [oauth, setOAuth] = useState<Awaited<ReturnType<typeof loadIdentity>> | null>(null);
  const [identityError, setIdentityError] = useState('');
  const current = useRef(data);
  const serial = useRef<Promise<unknown>>(Promise.resolve());
  const cloudBusy = useRef(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const mode = await loadLocal<Workspace['mode']>('mode') ?? 'demo';
        const snapshot = await loadLocal<Workspace>('workspace:' + mode) ?? make(mode);
        if (alive) { current.current = snapshot; setData(snapshot); }
      } catch (error) { if (alive) setStatus({ kind: 'error', text: 'Nie udało się odczytać pamięci urządzenia. ' + message(error) }); }
      finally { if (alive) setReady(true); }
    })();
    const updateOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => { alive = false; window.removeEventListener('online', updateOnline); window.removeEventListener('offline', updateOnline); };
  }, []);
  useEffect(() => {
    if (!token) return;
    const timeout = setTimeout(() => setToken(null), Math.max(0, token.expires - Date.now()));
    return () => clearTimeout(timeout);
  }, [token]);

  const persist = (pick: (data: Workspace) => Partial<Workspace>) => {
    const task = serial.current.catch(() => undefined).then(async () => {
      const next = { ...current.current, ...pick(current.current) };
      await saveLocal('workspace:' + next.mode, next);
      current.current = next;
      setData(next);
    });
    serial.current = task;
    return task.catch(error => {
      setStatus({ kind: 'error', text: 'Nie udało się zapisać danych na urządzeniu. ' + message(error) });
      throw error;
    });
  };
  const update = (patch: Partial<Workspace>) => persist(() => patch);
  const draft = (key: string, value: unknown) => persist(state => {
    const drafts = { ...state.drafts };
    if (value === undefined) delete drafts[key]; else drafts[key] = value;
    return { drafts };
  });
  const changedTracker = (operation: TrackerOperation) =>
    operation.kind === 'workout' && current.current.workout?.id === operation.workout.id ? { workout: undefined } : {};
  const runCloud = async <T,>(work: () => Promise<T>): Promise<T> => {
    if (cloudBusy.current) throw new Error('Poczekaj na zakończenie synchronizacji.');
    cloudBusy.current = true;
    try {
      return navigator.locks ? await navigator.locks.request('fit-google-mutation', work) : await work();
    } finally { cloudBusy.current = false; }
  };
  const fail = (error: unknown) => {
    if (error instanceof GoogleError && error.status === 401) setToken(null);
    setStatus({ kind: 'error', text: message(error) });
  };
  const refreshWith = async (session: Token, settings: Settings, bookOnly = false) => {
    const client = sheetsClient(session, settings);
    const book = await readBook(client);
    if (settings.book === current.current.settings.book && book.invalidRecipeIds?.some(id => current.current.book.recipes.some(recipe => recipe.id === id))) {
      throw new Error('Niektóre wcześniej dostępne karty nie przeszły walidacji. Zachowano poprzednią kopię książki.');
    }
    const time = new Date().toISOString();
    if (bookOnly) {
      await update({ book, bookAt: time });
      return;
    }
    const [diary, tracker] = await Promise.all([readDiaryRaw(client).then(parseDiary), readTracker(client).then(parseTracker)]);
    await update({ settings, book, diary, tracker, bookAt: time, readAt: time });
  };

  const send = async (id: string): Promise<boolean> => {
    const task = current.current.pending.find(item => item.id === id);
    if (!task) return false;
    if (!token || !token.writable || !navigator.onLine) {
      setStatus({ kind: 'info', text: 'Zapis oczekuje na połączenie z Google z uprawnieniem do zapisu.' });
      return false;
    }
    setStatus({ kind: 'busy', text: 'Weryfikuję zapis w Google Sheets…' });
    try {
      return await runCloud(async () => {
        if (!current.current.pending.some(item => item.id === id)) return false;
        const client = sheetsClient(token, current.current.settings);
        const checked = async <R,>(read: () => Promise<R>, changes: (raw: R) => { requests: unknown[]; verify: (raw: R) => boolean }) => {
          const before = await read();
          const modification = changes(before);
          let sendError: unknown;
          try { await client.write(task.role, modification.requests); }
          catch (error) { sendError = error; }
          const after = await read();
          if (!modification.verify(after)) throw sendError ?? new Error('Google Sheets nie potwierdził zapisu. Sprawdź dane i ponów ręcznie.');
          return after;
        };
        let patch: Partial<Workspace>;
        if (task.role === 'diary') {
          patch = { diary: parseDiary(await checked(() => readDiaryRaw(client), raw => {
            parseDiary(raw);
            return diaryChanges(raw, task.operations);
          })) };
        } else {
          patch = { tracker: parseTracker(await checked(() => readTracker(client), raw => trackerChanges(raw, task.operation))), ...changedTracker(task.operation) };
        }
        await persist(state => ({ ...patch, pending: state.pending.filter(item => item.id !== id), writeAt: new Date().toISOString() }));
        setStatus({ kind: 'ok', text: 'Zapis potwierdzony w Google Sheets.' });
        return true;
      });
    } catch (error) { fail(error); return false; }
  };
  const api: Fit = {
    data, ready, online, status, identityError, identityReady: !!oauth,
    authorization: token ? token.writable ? 'write' : 'read' : 'none',
    prepareIdentity: () => { if (!oauth && navigator.onLine) void loadIdentity().then(setOAuth).catch(error => setIdentityError(message(error))); },
    update, draft, send,
    useMode: async mode => {
      if (current.current.mode === mode || cloudBusy.current) return;
      await serial.current.catch(() => undefined);
      const next = await loadLocal<Workspace>('workspace:' + mode) ?? make(mode);
      await saveLocal('mode', mode);
      current.current = next;
      setData(next);
      setStatus(null);
      setToken(null);
    },
    connect: async (input, writable) => {
      if (!oauth || !navigator.onLine || cloudBusy.current) return;
      try {
        const sources: Sources = sourceIds(input);
        const settings = { ...sources, clientId: input.clientId.trim() };
        const before = current.current;
        const changed = (Object.keys(sources) as (keyof Sources)[]).some(key => before.settings[key] !== sources[key]);
        if (changed && (before.pending.length || before.workout || Object.keys(before.drafts).length)) throw new Error('Zakończ lub usuń lokalne wersje robocze przed zmianą źródeł.');
        // The popup opens synchronously inside the click handler.
        const tokenRequest = googleToken(oauth, settings.clientId, writable);
        await runCloud(async () => {
          setStatus({ kind: 'busy', text: 'Sprawdzam dostęp i strukturę trzech arkuszy…' });
          const session = await tokenRequest;
          await refreshWith(session, settings);
          setToken(session);
          if (changed) await update({ favorites: [], shopping: { selected: {}, checked: [] } });
          setStatus({ kind: 'ok', text: session.writable ? 'Odczyt trzech arkuszy potwierdzony. Uprawnienie do zapisu sprawdzimy przy pierwszym zapisie.' : 'Potwierdzono odczyt trzech arkuszy.' });
        });
      } catch (error) { fail(error); }
    },
    refresh: async (bookOnly = false) => {
      if (!token || !navigator.onLine) { setStatus({ kind: 'info', text: 'Odświeżanie wymaga połączenia i autoryzacji Google.' }); return; }
      try {
        await runCloud(async () => {
          setStatus({ kind: 'busy', text: 'Pobieram dane z Google Sheets…' });
          await refreshWith(token, current.current.settings, bookOnly);
          setStatus({ kind: 'ok', text: bookOnly ? 'Odświeżono książkę przepisów.' : 'Odświeżono dane z Google Sheets.' });
        });
      } catch (error) { fail(error); }
    },
    submit: async payload => {
      if (current.current.mode === 'demo') {
        try {
          await persist(state => ({ ...applyDemo(state, payload), ...(payload.role === 'tracker' ? changedTracker(payload.operation) : {}) }));
          setStatus({ kind: 'ok', text: 'Zapisano lokalnie w trybie demonstracyjnym.' });
          return true;
        } catch (error) { fail(error); return false; }
      }
      const item: Pending = { ...payload, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
      try {
        await persist(state => {
          if (!state.settings.diary) throw new Error('Najpierw skonfiguruj źródła Google Sheets.');
          if (state.pending.some(pending => {
            if (pending.role !== item.role) return false;
            if (pending.role === 'diary' && item.role === 'diary') return pending.operations.some(operation =>
              item.operations.some(next => next.kind === operation.kind && next.id === operation.id));
            if (pending.role !== 'tracker' || item.role !== 'tracker') return false;
            const prior = pending.operation, next = item.operation;
            return (prior.kind === 'weight' && next.kind === 'weight' && prior.weight.date === next.weight.date) ||
              (prior.kind === 'workout' && next.kind === 'workout' && prior.workout.date === next.workout.date) ||
              (prior.kind === 'plan' && next.kind === 'plan' && prior.position.id === next.position.id) ||
              (prior.kind === 'history' && next.kind === 'history' && prior.entry.number === next.entry.number);
          })) throw new Error('Dla tego rekordu jest już oczekujący zapis. Sprawdź kolejkę w ustawieniach.');
          return { pending: [...state.pending, item] };
        });
      } catch (error) { fail(error); return false; }
      await send(item.id);
      return true;
    },
    discard: async id => { if (!cloudBusy.current) await persist(state => ({ pending: state.pending.filter(item => item.id !== id) })); },
    clear: async () => {
      if (cloudBusy.current) return;
      const mode = current.current.mode;
      await update({ ...make(mode), workout: undefined, readAt: undefined, writeAt: undefined, bookAt: undefined });
      setToken(null);
      setStatus({ kind: 'info', text: 'Wyczyszczono lokalne dane.' });
    },
  };
  return <AppContext.Provider value={api}>{children}</AppContext.Provider>;
}
