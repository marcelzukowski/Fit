import { Activity, BookOpen, ClipboardList, Cloud, Cpu, Dumbbell, Heart, RefreshCw, Settings as SettingsIcon, ShoppingBasket, Utensils } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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
  const [confirmClear, setConfirmClear] = useState(false);
  const busy = status?.kind === 'busy';
  const google = data.mode === 'google';
  useEffect(() => { if (google && online && !identityReady) prepareIdentity(); }, [google, identityReady, online, prepareIdentity]);

  return <>
    <PageHeader title="Ustawienia" description="Źródła danych i stan synchronizacji" back={{ to: '/wiecej', label: 'Więcej' }} />
    <div className="detail-grid">
      <section className="panel flow">
        <div className="section-heading"><h2>Tryb aplikacji</h2>{google ? <Cloud size={21} /> : <Cpu size={21} />}</div>
        <div className="chips">
          <button type="button" className="chip" aria-pressed={!google} disabled={busy} onClick={() => void useMode('demo')}>Demo</button>
          <button type="button" className="chip" aria-pressed={google} disabled={busy} onClick={() => void useMode('google')}>Google Sheets</button>
        </div>
        {!google && <p className="muted">W trybie demonstracyjnym korzystasz z przykładowych danych, a zmiany zapisują się na tym urządzeniu.</p>}
        {google && <>
          <h3>Połącz trzy arkusze</h3>
          <label>Identyfikator klienta Google OAuth<input type="text" autoComplete="off" spellCheck={false} value={settings.clientId} onChange={event => setSettings({ ...settings, clientId: event.target.value })} /></label>
          {([['book', 'Książka przepisów'], ['diary', 'Dziennik żywieniowy'], ['tracker', 'Tracker treningu i wagi']] as const).map(([role, label]) =>
            <label key={role}>{label}<input type="text" spellCheck={false} autoComplete="off" placeholder="Adres URL lub ID" value={settings[role]}
              onChange={event => setSettings({ ...settings, [role]: event.target.value })} /></label>)}
          <div className="row"><button className="button primary" disabled={busy || !online || !identityReady}
            onClick={() => void fit.connect(settings, true)}>{authorization === 'none' ? 'Połącz z Google' : 'Autoryzuj ponownie'}</button>
            <button className="button secondary" disabled={busy || !online || !identityReady}
              onClick={() => void fit.connect(settings, false)}>Tylko odczyt</button></div>
          {identityError && <p className="status error">{identityError}</p>}
          {online && !identityReady && !identityError && <p className="muted">Ładowanie logowania Google…</p>}
          <p className="muted">Dziennik musi zawierać zakładki Posiłki, Własne posiłki i Cele z nagłówkami Fit.</p>
        </>}
        <label className="inline"><input type="checkbox" checked={data.keepAwake} onChange={event => void fit.update({ keepAwake: event.target.checked })} /> Utrzymuj ekran aktywny podczas gotowania</label>
      </section>
      <section className="flow">
        <div className="panel flow"><div className="section-heading"><h2>Synchronizacja</h2><span className="muted">{online ? 'Online' : 'Offline'}</span></div>
          <dl className="status-list">
            <dt>Autoryzacja</dt><dd>{authorization === 'write' ? 'Odczyt i zapis' : authorization === 'read' ? 'Odczyt' : 'Brak autoryzacji'}</dd>
            <dt>Ostatni odczyt</dt><dd>{stamp(data.readAt)}</dd>
            <dt>Książka przepisów</dt><dd>{data.book.recipes.length} przepisów · {stamp(data.bookAt)}</dd>
            <dt>Ostatni potwierdzony zapis</dt><dd>{stamp(data.writeAt)}</dd>
            <dt>Oczekujące zapisy</dt><dd>{data.pending.length}</dd>
          </dl>
          {google && <div className="row">
            <button className="button secondary" onClick={() => void fit.refresh()} disabled={busy || !online || authorization === 'none'}><RefreshCw size={17} /> Odśwież dane</button>
            <button className="button secondary" onClick={() => void fit.refresh(true)} disabled={busy || !online || authorization === 'none'}>Odśwież książkę</button>
          </div>}
          {!!data.book.warnings.length && <Link to="/">Uwagi do książki przepisów ({data.book.warnings.length})</Link>}
          {!!data.tracker.warnings.length && <details><summary>Uwagi do trackera ({data.tracker.warnings.length})</summary><ul>{data.tracker.warnings.map((w, index) => <li key={index}>{w}</li>)}</ul></details>}
        </div>
        {!!data.pending.length && <div className="panel flow"><h2>Oczekujące zapisy</h2>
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
        <div className="panel flow"><h2>Dane na urządzeniu</h2>
          {confirmClear ? <>
            <Empty title="Usunąć lokalną kopię?">Usuniesz lokalne ustawienia oraz {data.pending.length} oczekujących zapisów, {Object.keys(data.drafts).length} wersji roboczych{data.workout ? ' i rozpoczęty trening' : ''}.</Empty>
            <div className="row"><button className="button secondary" onClick={() => setConfirmClear(false)}>Anuluj</button>
              <button className="button secondary danger" onClick={() => void fit.clear().then(() => setConfirmClear(false))}>Potwierdź usunięcie</button></div>
          </> : <button className="button secondary danger" disabled={busy} onClick={() => setConfirmClear(true)}>Wyczyść lokalną kopię</button>}
        </div>
      </section>
    </div>
  </>;
}
