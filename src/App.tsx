import { Activity, BookOpen, CircleHelp, ClipboardList, Dumbbell, Ellipsis, Scale, Settings, WifiOff } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { DiaryPage, GoalsPage, MealPage, TemplateEdit, TemplatesPage } from './DiaryPage';
import { RecipeEditPage } from './RecipeEditPage';
import { Cooking, IngredientsPage, RecipeDetail, RecipesPage, ShoppingPage } from './RecipesPage';
import { MorePage, SettingsPage } from './SettingsPage';
import { useFit } from './state';
import { HistoryPage, PlanPage, ProgressPage, SessionPage, TrainingPage } from './TrainingPage';
import { Empty } from './ui';
import { WeightEntry, WeightPage } from './WeightPage';

const nav = [['/', 'Przepisy', BookOpen], ['/dziennik', 'Dziennik', ClipboardList], ['/trening', 'Trening', Dumbbell], ['/waga', 'Waga', Scale], ['/wiecej', 'Więcej', Ellipsis]] as const;

function WeightEditor() {
  const [params] = useSearchParams();
  return <WeightEntry initialDate={params.get('data') ?? undefined} />;
}

function ResetOnNavigate({ children }: { children: ReactNode }) {
  const location = useLocation();
  return <div className="route-content" key={location.pathname + location.search}>{children}</div>;
}

export function App() {
  const { data, ready, status, online, authorization, cloud } = useFit();
  const loc = useLocation();
  const gated = data.mode === 'cloud' && (!cloud?.signedIn || cloud.initializing);
  const pendingCount = data.mode === 'cloud' ? cloud?.pendingCount ?? 0 : data.pending.length;
  const activeWorkout = !gated && !!data.workout && loc.pathname === '/trening/' + encodeURIComponent(data.workout.id);
  const cooking = !gated && loc.pathname.endsWith('/gotuj');
  const [worker, setWorker] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    // Safari can allow pinch zoom even when the viewport asks for a fixed scale.
    const preventZoom = (event: Event) => event.preventDefault();
    document.addEventListener('gesturestart', preventZoom, { passive: false });
    document.addEventListener('gesturechange', preventZoom, { passive: false });
    return () => {
      document.removeEventListener('gesturestart', preventZoom);
      document.removeEventListener('gesturechange', preventZoom);
    };
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let active = true;
    const updated = () => window.location.reload();
    void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').then(registration => {
      if (!active) return;
      if (registration.waiting && navigator.serviceWorker.controller) setWorker(registration.waiting);
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        installing?.addEventListener('statechange', () => {
          if (active && installing.state === 'installed' && navigator.serviceWorker.controller) setWorker(installing);
        });
      });
    }).catch(() => undefined);
    const onMessage = () => { if (sessionStorage.getItem('fit-refresh') === 'yes') { sessionStorage.removeItem('fit-refresh'); updated(); } };
    navigator.serviceWorker.addEventListener('controllerchange', onMessage);
    return () => { active = false; navigator.serviceWorker.removeEventListener('controllerchange', onMessage); };
  }, []);
  return <div className={'app' + (cooking ? ' focus-mode' : '')}>
    <a className="skip" href="#tresc" onClick={event => { event.preventDefault(); document.getElementById('tresc')?.focus(); }}>Przejdź do treści</a>
    {!cooking && <aside className="sidebar">
      <Link to="/" className="brand" aria-label="Fit — Przepisy"><span><Activity size={26} strokeWidth={2.2} /></span><strong>Fit</strong></Link>
      <nav className="navigation" aria-label="Nawigacja główna">
        {nav.map(([to, label, Icon]) => <NavLink key={to} to={to} end={to === '/'}><Icon size={21} strokeWidth={1.8} /><span>{label}</span></NavLink>)}
      </nav>
      <div className="sidebar-bottom">
        <p>Odżywianie.<br />Trening. Progres.</p>
        <Link className="sidebar-setting" to="/ustawienia"><Settings size={19} /> Ustawienia</Link>
      </div>
    </aside>}
    <div className="workspace">
      {!cooking && <div className="topline">
        <Link to="/" className="brand mobile-brand"><span><Activity size={21} /></span><strong>Fit</strong></Link>
        <div className="top-actions">
          <Link className={'connection ' + (!online ? 'offline' : '')} to="/ustawienia">
            {!online ? <WifiOff size={16} /> : <i aria-hidden="true" />}
            {activeWorkout && pendingCount > 0 ? `${pendingCount} do zapisu` : !online ? 'Offline' : data.mode === 'demo' ? 'Tryb demo' : data.mode === 'cloud' ? gated ? 'Połącz konto' : cloud?.live ? 'Synchronizacja na żywo' : 'Fit w chmurze' : authorization === 'none' ? 'Połącz Google' : 'Google Sheets'}
          </Link>
          <Link className="icon-btn help" to="/ustawienia" aria-label="Ustawienia i stan połączenia"><CircleHelp size={20} /></Link>
        </div>
      </div>}
      <main id="tresc" tabIndex={-1} className="main">
        {worker && <div className="status info row">Dostępna jest nowa wersja Fit.<button className="button secondary" onClick={() => {
          sessionStorage.setItem('fit-refresh', 'yes');
          worker.postMessage({ type: 'FIT_ACTIVATE' });
        }}>Zaktualizuj</button></div>}
        {pendingCount > 0 && !activeWorkout && <div className="status info row"><span>{pendingCount} {pendingCount === 1 ? 'zapis oczekuje' : 'zapisów oczekuje'}</span><Link to="/ustawienia">Sprawdź kolejkę</Link></div>}
        {status && <div className={'status ' + status.kind} role={status.kind === 'error' ? 'alert' : 'status'}>{status.text}</div>}
        {!ready || (data.mode === 'cloud' && cloud?.initializing) ? <Empty title="Wczytuję dane Fit…" /> : gated ? <SettingsPage key={data.mode} /> : <Routes>
          <Route path="/" element={<RecipesPage />} />
          <Route path="/przepis/:id" element={<ResetOnNavigate><RecipeDetail /></ResetOnNavigate>} />
          <Route path="/przepis/:id/edytuj" element={<ResetOnNavigate><RecipeEditPage /></ResetOnNavigate>} />
          <Route path="/przepis/:id/gotuj" element={<ResetOnNavigate><Cooking /></ResetOnNavigate>} />
          <Route path="/skladniki" element={<IngredientsPage />} />
          <Route path="/zakupy" element={<ShoppingPage />} />
          <Route path="/dziennik" element={<DiaryPage />} />
          <Route path="/posilek/:id" element={<ResetOnNavigate><MealPage /></ResetOnNavigate>} />
          <Route path="/cele" element={<ResetOnNavigate><GoalsPage /></ResetOnNavigate>} />
          <Route path="/szablony" element={<TemplatesPage />} />
          <Route path="/szablony/:id" element={<ResetOnNavigate><TemplateEdit /></ResetOnNavigate>} />
          <Route path="/trening" element={<TrainingPage />} />
          <Route path="/trening/:id" element={<ResetOnNavigate><SessionPage /></ResetOnNavigate>} />
          <Route path="/plan" element={<PlanPage />} />
          <Route path="/historia" element={<HistoryPage />} />
          <Route path="/historia/:id" element={<ResetOnNavigate><SessionPage /></ResetOnNavigate>} />
          <Route path="/progres/:id?" element={<ProgressPage />} />
          <Route path="/waga" element={<WeightPage />} />
          <Route path="/waga/historia" element={<WeightPage history />} />
          <Route path="/waga/dodaj" element={<ResetOnNavigate><WeightEditor /></ResetOnNavigate>} />
          <Route path="/wiecej" element={<MorePage />} />
          <Route path="/ustawienia" element={<SettingsPage key={data.mode} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>}
      </main>
    </div>
  </div>;
}
