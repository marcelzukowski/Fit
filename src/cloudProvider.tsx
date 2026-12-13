import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { applyCloudOperation, cloudData, cloudEqual, updateBookRecipe, updateWorkoutVariant, type CloudData, type CloudSnapshot } from './cloudRecords';
import { CloudSync, type CloudCache } from './cloudSync';
import { downloadCloudReport, readCloudImport } from './cloudTransfer';
import { loadLocal, updateLocal } from './local';
import { addBookProduct, makeWorkspace, message, updateBookProduct, type Fit, type PendingPayload, type Status, type Workspace } from './workspace';
import type { Ingredient } from './nutrition';

const url = import.meta.env.VITE_FIT_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_FIT_SUPABASE_PUBLISHABLE_KEY?.trim();
export const cloudClient = url && key ? createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
}) : null;

function rpcError(error: { code: string }) {
  return error.code === '42501' ? new Error('Dostęp do bazy Fit ma wyłącznie konto właściciela.', { cause: error.code }) :
    new Error('Baza Fit jest chwilowo niedostępna. Fit ponowi synchronizację.');
}

export function CloudFitProvider({ client, render }: { client: SupabaseClient; render: (fit: Fit) => ReactNode }) {
  const [session, setSession] = useState<Session | null>();
  const [online, setOnline] = useState(navigator.onLine);
  const [authStatus, setAuthStatus] = useState<Status | null>(null);

  useEffect(() => {
    let active = true;
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, current) => {
      if (active) setSession(current);
    });
    void client.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setAuthStatus({ kind: 'error', text: 'Nie udało się przywrócić logowania. Połącz konto Fit ponownie.' });
      setSession(current => current === undefined ? data.session : current);
    }).catch(() => {
      if (!active) return;
      setSession(current => current ?? null);
      setAuthStatus({ kind: 'error', text: 'Nie udało się sprawdzić logowania Fit.' });
    });
    const connection = () => setOnline(navigator.onLine);
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    return () => {
      active = false;
      subscription.unsubscribe();
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
    };
  }, [client]);

  const signIn = async (email: string, password: string) => {
    setAuthStatus({ kind: 'busy', text: 'Loguję do Fit…' });
    try {
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      setAuthStatus(null);
    } catch {
      setAuthStatus({ kind: 'error', text: 'Nie udało się zalogować. Sprawdź adres e-mail i hasło.' });
    }
  };
  const signOut = async () => {
    try {
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw error;
      setAuthStatus(null);
    } catch { setAuthStatus({ kind: 'error', text: 'Nie udało się wylogować z Fit. Spróbuj ponownie.' }); }
  };
  return <CloudWorkspace key={session?.user.id ?? 'anonymous'} client={client} uid={session?.user.id}
    authLoading={session === undefined} authStatus={authStatus} online={online} signIn={signIn} signOut={signOut} render={render} />;
}

function CloudWorkspace({ client, uid, authLoading, authStatus, online, signIn, signOut, render }: {
  client: SupabaseClient; uid?: string; authLoading: boolean; authStatus: Status | null; online: boolean;
  signIn: (email: string, password: string) => Promise<void>; signOut: () => Promise<void>; render: (fit: Fit) => ReactNode;
}) {
  const engine = useRef<CloudSync>(null);
  const [view, setView] = useState<{ cache: CloudCache; data: CloudData }>();
  const [status, setStatus] = useState<Status | null>(null);
  const [connectionError, setConnectionError] = useState('');
  const [denied, setDenied] = useState(false);
  const [readAt, setReadAt] = useState<string>();
  const [live, setLive] = useState(false);

  useEffect(() => {
    if (!uid) return;
    let active = true;
    const cacheKey = 'fit-cloud:v1:' + url + ':' + uid;
    const sync = new CloudSync({
      load: () => loadLocal<CloudCache>(cacheKey),
      update: pick => updateLocal<CloudCache>(cacheKey, pick),
    }, {
      async read() {
        const { data, error } = await client.rpc('fit_cloud_get');
        if (error) throw rpcError(error);
        if (active) {
          setDenied(false);
          setConnectionError('');
          setReadAt(new Date().toISOString());
        }
        return data as CloudSnapshot;
      },
      async apply(id, attempt) {
        const { data, error } = await client.rpc('fit_cloud_apply', {
          p_expected_revision: attempt.revision, p_mutation_id: id, p_changes: attempt.changes,
        });
        if (error) throw rpcError(error);
        return data;
      },
    }, () => navigator.onLine, (cache, data) => setView({ cache, data }), error => {
      if (error instanceof Error && error.cause === '42501') setDenied(true);
      setConnectionError(message(error));
    });
    engine.current = sync;
    const loaded = sync.load().catch(error => {
      if (active) setConnectionError('Nie udało się odczytać danych na tym urządzeniu. ' + message(error));
    });
    const refresh = () => { if (active) void loaded.then(() => sync.sync()); };
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    const channel = client.channel('fit-cloud:' + uid)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fit_cloud_workspaces', filter: 'owner_id=eq.' + uid }, refresh)
      .subscribe(state => {
        if (!active) return;
        setLive(state === 'SUBSCRIBED');
        if (state === 'SUBSCRIBED') refresh();
      });
    refresh();
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(onVisible, 30_000);
    return () => {
      active = false;
      sync.close();
      engine.current = null;
      void client.removeChannel(channel);
      window.removeEventListener('online', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [client, uid]);

  const signedIn = Boolean(uid && view?.cache.verified && !denied);
  const pendingCount = signedIn ? view?.cache.queue.length ?? 0 : 0;
  const conflicted = Boolean(signedIn && view?.cache.conflict);
  const canImport = signedIn && !view?.cache.snapshot.revision && !pendingCount;
  const data = { ...makeWorkspace('cloud'), ...(signedIn ? view?.data : undefined),
    bookAt: signedIn && view?.cache.snapshot.revision ? readAt : undefined,
    readAt: signedIn ? readAt : undefined, writeAt: signedIn ? view?.cache.snapshot.updated_at ?? undefined : undefined };
  const refresh = async () => { await engine.current?.sync(); };
  const perform = async (update: (current: CloudData) => CloudData) => {
    try {
      if (!signedIn || !engine.current) throw new Error('Zaloguj się do Fit przed zapisem.');
      await engine.current.enqueue(update);
      if (status?.kind === 'error') setStatus(null);
      return true;
    } catch (error) {
      setStatus({ kind: 'error', text: message(error) });
      return false;
    }
  };
  const update = async (patch: Partial<Workspace>, expected: Pick<Workspace, 'workout'> = data) => {
    const saved = await perform(current => {
      // Check the workout displayed to the user before replacing its snapshot.
      if ('workout' in patch && !cloudEqual(current.workout, expected.workout)) {
        throw new Error('Trening zmienił się na innym ekranie. Sprawdź aktualne serie.');
      }
      return cloudData({ ...makeWorkspace('cloud'), ...current, ...patch });
    });
    if (!saved && 'workout' in patch) throw new Error('Zapis nie został dodany do kolejki.');
  };
  const submit = (payload: PendingPayload) => perform(current => applyCloudOperation(current, payload));
  const importBackup = async () => {
    const sync = engine.current;
    if (!canImport || !sync) return;
    setStatus({ kind: 'busy', text: 'Odczytuję lokalną kopię Fit…' });
    try {
      const { data: imported, readAt } = await readCloudImport();
      const warningSample = [...imported.book.warnings, ...imported.tracker.warnings];
      const review = [
        `Zapisać lokalną kopię Fit z ${new Date(readAt).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' })} w pustej bazie?`,
        `Przepisy: ${imported.book.recipes.length}, składniki: ${imported.book.products.length}, posiłki: ${imported.diary.meals.length}, szablony: ${imported.diary.templates.length}, cele: ${imported.diary.goals.length}.`,
        `Pozycje planu: ${imported.tracker.positions.length}, wpisy treningu: ${imported.tracker.history.length}, pomiary wagi: ${imported.tracker.weights.length}.`,
        ...(warningSample.length ? [`Uwagi parsera (${warningSample.length}):\n${warningSample.slice(0, 5).join('\n')}`] : []),
      ].join('\n\n');
      if (!window.confirm(review)) { setStatus(null); return; }
      if (sync !== engine.current) return;
      await sync.enqueue(() => imported, true);
      await sync.sync();
      setStatus({ kind: 'ok', text: sync.pendingCount ? 'Import oczekuje na zapis. Sprawdź stan w ustawieniach.' : 'Lokalną kopię zapisano w bazie Fit.' });
    } catch (error) { setStatus({ kind: 'error', text: message(error) }); }
  };
  const empty = async () => {};
  return render({
    cloud: {
      signedIn, canImport, pendingCount, conflicted, live, hasSession: Boolean(uid),
      initializing: authLoading || Boolean(uid && !signedIn && !connectionError && online),
      signIn, signOut, importBackup, exportData: async () => {
        if (!signedIn || !engine.current) return;
        try { downloadCloudReport(engine.current.confirmedData); }
        catch { setStatus({ kind: 'error', text: 'Nie udało się pobrać raportu Fit.' }); }
      },
      discardConflict: async () => {
        try { await engine.current?.discardConflict(); }
        catch (error) { setStatus({ kind: 'error', text: message(error) }); }
      },
    },
    data, ready: true, online, authorization: signedIn ? 'write' : 'none', identityReady: false, identityError: '', prepareIdentity: () => {},
    status: authStatus ?? (connectionError ? { kind: 'error', text: connectionError } : status),
    addProduct: (product: Ingredient) => perform(current => ({ ...current, book: addBookProduct(current.book, product) })),
    editProduct: (expected, next) => perform(current => ({ ...current, book: updateBookProduct(current.book, expected, next) })),
    editRecipe: (expected, ingredients, finalGrams) => perform(current => ({ ...current, book: updateBookRecipe(current.book, expected, ingredients, finalGrams) })),
    changeWorkoutVariant: change => perform(current => ({ ...current, ...updateWorkoutVariant(current, change) })),
    useMode: empty, update, draft: async (id, value) => { await perform(current => ({ ...current, drafts: { ...current.drafts, [id]: value } })); },
    connect: empty, refresh, submit, send: async () => { await refresh(); return true; }, discard: empty, clear: empty,
  });
}
