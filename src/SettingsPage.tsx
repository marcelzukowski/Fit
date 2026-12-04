import { Activity, BookOpen, ClipboardList, Cloud, Cpu, Dumbbell, Heart, RefreshCw, Settings as SettingsIcon, ShoppingBasket, Utensils } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { downloadConfiguration, readConfiguration } from './configuration';
import type { Settings } from './sheets';
import { useFit } from './state';
import { Empty, MenuLink, PageHeader, stamp } from './ui';

export function MorePage() {
  return <><PageHeader title="Więcej" />
    <div className="menu-grid">
      <MenuLink icon={<ShoppingBasket />} title="Lista zakupów" to="/zakupy" />
      <MenuLink icon={<Heart />} title="Ulubione przepisy" to="/?ulubione=1" />
      <MenuLink icon={<Utensils />} title="Własne posiłki" to="/szablony" />
      <MenuLink icon={<Activity />} title="Cele żywieniowe" to="/cele" />
      <MenuLink icon={<BookOpen />} title="Historia treningów" to="/historia" />
      <MenuLink icon={<Dumbbell />} title="Zarządzaj planem" to="/plan" />
      <MenuLink icon={<ClipboardList />} title="Baza składników" to="/skladniki" />
      <MenuLink icon={<SettingsIcon />} title="Ustawienia" to="/ustawienia" detail="Źródła danych i synchronizacja" />
    </div>
  </>;
}

export function SettingsPage() {
  const fit = useFit();
  const { data, authorization, online, status, identityError, identityReady, prepareIdentity, useMode } = fit;
  const [settings, setSettings] = useState<Settings>(data.settings);
  const cloud = data.mode === 'cloud' ? fit.cloud : undefined;
  const [confirmClear, setConfirmClear] = useState(false);
  const [configurationStatus, setConfigurationStatus] = useState<{ text: string; error: boolean }>();
  const [readingConfiguration, setReadingConfiguration] = useState(false);
  const configurationInput = useRef<HTMLInputElement>(null);
  const busy = status?.kind === 'busy';
  const configurationComplete = [settings.clientId, settings.book, settings.diary, settings.tracker].every(value => value.trim());
  const google = data.mode === 'google';
  useEffect(() => { if (google && online && !identityReady && !identityError) prepareIdentity(); }, [google, identityReady, identityError, online, prepareIdentity]);

  const showConfigurationError = (error: unknown) => setConfigurationStatus({
    text: error instanceof Error ? error.message : 'Nie udało się odczytać konfiguracji Fit.', error: true,
  });

  const loadConfiguration = async (file: File) => {
    setReadingConfiguration(true);
    try {
      setSettings(await readConfiguration(file));
      setConfigurationStatus({ text: 'Konfiguracja została wczytana.', error: false });
    } catch (error) { showConfigurationError(error); }
    finally { setReadingConfiguration(false); }
  };

  return <>
    <PageHeader title="Ustawienia" description="Źródła danych i stan synchronizacji" back={{ to: '/wiecej', label: 'Więcej' }} />
    <div className="detail-grid">
      <section className="panel flow">
        <div className="section-heading"><h2>{cloud ? 'Konto Fit' : 'Tryb aplikacji'}</h2>{google ? <Cloud size={21} /> : <Cpu size={21} />}</div>
        {!cloud && <div className="chips">
          <button type="button" className="chip" aria-pressed={!google} disabled={busy} onClick={() => void useMode('demo')}>Demo</button>
          <button type="button" className="chip" aria-pressed={google} disabled={busy} onClick={() => void useMode('google')}>Google Sheets</button>
        </div>}
        {!cloud && !google && <p className="muted">W trybie demonstracyjnym korzystasz z przykładowych danych, a zmiany zapisują się na tym urządzeniu.</p>}
        {cloud && <>
          {!cloud.signedIn ? (cloud.hasSession ? <div className="row">
            <button className="button primary" disabled={!online} onClick={() => void fit.refresh()}>Sprawdź połączenie</button>
            <button className="button secondary" onClick={() => void cloud.signOut()}>Wyloguj</button>
          </div> : <form className="flow narrow" onSubmit={event => {
            event.preventDefault();
            if (busy || !online) return;
            const fields = new FormData(event.currentTarget);
            void cloud.signIn(String(fields.get('email')).trim(), String(fields.get('password')));
          }}>
            <label>E-mail<input name="email" type="email" autoComplete="username" required /></label>
            <label>Hasło<input name="password" type="password" autoComplete="current-password" required /></label>
            <button type="submit" className="button primary" disabled={busy || !online || cloud.initializing}>Zaloguj się</button>
          </form>) : <>
            <p className="muted">{!online ? 'Zapis offline' : cloud.live ? 'Synchronizacja na żywo' : 'Synchronizacja okresowa'} · {cloud.pendingCount} oczekujących zapisów</p>
            <div className="row">
              <button className="button secondary" disabled={busy || cloud.initializing} onClick={() => void cloud.exportData()}>Pobierz raport</button>
              <button className="button secondary" disabled={busy || cloud.initializing} onClick={() => void cloud.signOut()}>Wyloguj</button>
            </div>
            {cloud.conflicted && <div className="status error" role="alert"><p>Ten sam wpis zmienił się na innym urządzeniu. Fit pokazuje wersję z bazy i zachowuje konfliktowy zapis w kolejce.</p>
              <button className="button secondary danger" disabled={busy || !online} onClick={() => {
                if (window.confirm('Odrzucić lokalny zapis powodujący konflikt i wczytać dane z chmury? Tej operacji nie można cofnąć.')) void cloud.discardConflict();
              }}>Odrzuć konfliktowy zapis lokalny</button></div>}
            {cloud.canImport && <>
              <button className="button secondary" disabled={busy || !online || cloud.initializing} onClick={() => void cloud.importBackup()}>Przenieś lokalną kopię Fit</button>
              <p className="muted">Użyj przeglądarki lub Fit.exe, w których wcześniej zapisano dane z arkuszy.</p>
            </>}
          </>}
        </>}
        {google && <>
          <h3>Połącz trzy arkusze</h3>
          <label>Identyfikator klienta Google OAuth<input type="text" autoComplete="off" spellCheck={false} value={settings.clientId} onChange={event => setSettings({ ...settings, clientId: event.target.value })} /></label>
          {([['book', 'Książka przepisów'], ['diary', 'Dziennik żywieniowy'], ['tracker', 'Tracker treningu i wagi']] as const).map(([role, label]) =>
            <label key={role}>{label}<input type="text" spellCheck={false} autoComplete="off" placeholder="Adres URL lub ID" value={settings[role]}
              onChange={event => setSettings({ ...settings, [role]: event.target.value })} /></label>)}
          <div className="row"><button className="button primary" disabled={busy || readingConfiguration || !online || !identityReady}
            onClick={() => void fit.connect(settings, true)}>{authorization === 'none' ? 'Połącz z Google' : 'Autoryzuj ponownie'}</button>
            <button className="button secondary" disabled={busy || readingConfiguration || !online || !identityReady}
              onClick={() => void fit.connect(settings, false)}>Tylko odczyt</button></div>
          <div className="row">
            <button type="button" className="button secondary" disabled={busy || readingConfiguration} onClick={() => configurationInput.current?.click()}>Wczytaj konfigurację</button>
            <button type="button" className="button secondary" disabled={busy || readingConfiguration || !configurationComplete} onClick={() => {
              setConfigurationStatus(undefined);
              try { downloadConfiguration(settings); } catch (error) { showConfigurationError(error); }
            }}>Pobierz konfigurację</button>
            <input ref={configurationInput} type="file" accept=".json,application/json" aria-label="Plik konfiguracji Fit" hidden onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void loadConfiguration(file);
            }} />
          </div>
          {configurationStatus && <p className={configurationStatus.error ? 'status error' : 'muted'} role={configurationStatus.error ? 'alert' : 'status'}>{configurationStatus.text}</p>}
          {identityError && <div className="row"><p className="status error">{identityError}</p><button className="button secondary" type="button" disabled={!online} onClick={prepareIdentity}>Ponów połączenie z Google</button></div>}
          {online && !identityReady && !identityError && <p className="muted">Ładowanie logowania Google…</p>}
          <p className="muted">Dziennik musi zawierać zakładki Posiłki, Własne posiłki i Cele z nagłówkami Fit.</p>
        </>}
        {(!cloud || cloud.signedIn) && <label className="inline"><input type="checkbox" checked={data.keepAwake} onChange={event => void fit.update({ keepAwake: event.target.checked })} /> Utrzymuj ekran aktywny podczas gotowania</label>}
      </section>
      <section className="flow">
        <div className="panel flow"><div className="section-heading"><h2>Synchronizacja</h2><span className="muted">{online ? 'Online' : 'Offline'}</span></div>
          <dl className="status-list">
            <dt>Autoryzacja</dt><dd>{cloud ? (cloud.signedIn ? 'Konto właściciela' : 'Brak autoryzacji') : authorization === 'write' ? 'Odczyt i zapis' : authorization === 'read' ? 'Odczyt' : 'Brak autoryzacji'}</dd>
            <dt>Ostatni odczyt</dt><dd>{stamp(data.readAt)}</dd>
            <dt>Książka przepisów</dt><dd>{data.book.recipes.length} przepisów · {stamp(data.bookAt)}</dd>
            <dt>Ostatni potwierdzony zapis</dt><dd>{stamp(data.writeAt)}</dd>
            <dt>Oczekujące zapisy</dt><dd>{cloud?.pendingCount ?? data.pending.length}</dd>
          </dl>
          {google && <div className="row">
            <button className="button secondary" onClick={() => void fit.refresh()} disabled={busy || !online || authorization === 'none'}><RefreshCw size={17} /> Odśwież dane</button>
            <button className="button secondary" onClick={() => void fit.refresh(true)} disabled={busy || !online || authorization === 'none'}>Odśwież książkę</button>
          </div>}
          {!!data.book.warnings.length && <Link to="/">Uwagi do książki przepisów ({data.book.warnings.length})</Link>}
          {!!data.tracker.warnings.length && <details><summary>Uwagi do trackera ({data.tracker.warnings.length})</summary><ul>{data.tracker.warnings.map((w, index) => <li key={index}>{w}</li>)}</ul></details>}
        </div>
        {!cloud && !!data.pending.length && <div className="panel flow"><h2>Oczekujące zapisy</h2>
          {data.pending.map(item => <article key={item.id} className="flow queued-item">
            <strong>{item.role === 'diary' ? 'Dziennik żywieniowy' : 'Tracker treningu i wagi'}</strong>
            <small>{stamp(item.createdAt)} · {item.role === 'diary' ? item.operations.map(operation => operation.kind === 'goal'
              ? 'Cele ' + operation.id : operation.next?.name ?? operation.expected?.name ?? 'Usunięcie').join(', ') : item.operation.kind === 'weight'
                ? 'Waga ' + item.operation.weight.date : item.operation.kind === 'workout' ? item.operation.workout.day : 'Edycja trackera'}</small>
            <div className="row"><button className="button primary" disabled={busy || !online || authorization !== 'write'} onClick={() => void fit.send(item.id)}>Ponów zapis</button>
              <button className="button secondary danger" disabled={busy} onClick={() => {
                if (window.confirm('Usunąć oczekującą operację z tego urządzenia?')) void fit.discard(item.id);
              }}>Usuń z kolejki</button></div>
          </article>)}
        </div>}
        {!cloud && <div className="panel flow"><h2>Dane na urządzeniu</h2>
          {confirmClear ? <>
            <Empty title="Usunąć lokalną kopię?">Usuniesz lokalne ustawienia oraz {data.pending.length} oczekujących zapisów, {Object.keys(data.drafts).length} wersji roboczych{data.workout ? ' i rozpoczęty trening' : ''}.</Empty>
            <div className="row"><button className="button secondary" onClick={() => setConfirmClear(false)}>Anuluj</button>
              <button className="button secondary danger" onClick={() => void fit.clear().then(() => setConfirmClear(false))}>Potwierdź usunięcie</button></div>
          </> : <button className="button secondary danger" disabled={busy} onClick={() => setConfirmClear(true)}>Wyczyść lokalną kopię</button>}
        </div>}
      </section>
    </div>
  </>;
}
