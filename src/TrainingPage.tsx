import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Check, ChevronDown, Plus, Save, SkipForward, Trash2 } from 'lucide-react';
import { parseNumber, warsawDate } from './nutrition';
import { useFit } from './state';
import { type HistoryEntry, type Position, type SetResult, type Variant, type Workout, isPlan, strengthProgress } from './tracker';
import { dateLabel, Empty, num, PageHeader, searchKey } from './ui';

const weekdayNames = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];
const todayWarsaw = warsawDate;
const dayWarsaw = () => new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', weekday: 'long' }).format(new Date());
const planDays = (positions: Position[]) => [...new Set(positions.filter(p => !p.archived).map(p => p.day))];
const activePositions = (positions: Position[], day: string) => positions.filter(p => p.day === day && !p.archived).sort((a, b) => a.order - b.order);
const createResult = (position: Position): NonNullable<Workout['results'][string]> => ({
  variantId: position.variants.find(v => v.status === 'active')?.id ?? '', sets: [], settings: position.variants.find(v => v.status === 'active')?.settings ?? '', notes: '',
});
const clone = <T,>(value: T): T => structuredClone(value);
const input = (label: string, value: string | number, onChange: (value: string) => void, props: Record<string, unknown> = {}) => <label className="field">{label}<input value={value} onChange={event => onChange(event.target.value)} {...props} /></label>;
const muscles = ['Klatka piersiowa', 'Plecy', 'Barki', 'Ramiona', 'Nogi', 'Brzuch', 'Całe ciało'];
const draftVariant = { name: '', muscle: '', goal: '', equipment: '', settings: '', technique: '', loadType: 'kg', increment: '' };
const nextLabel = (variants: Variant[]) => {
  for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (!variants.some(item => item.label === letter || item.label.startsWith('Wariant ' + letter))) return letter;
  }
  return String(variants.length + 1);
};

export function TrainingPage() {
  const { data, update } = useFit();
  const navigate = useNavigate();
  const days = planDays(data.tracker.positions);
  const scheduled = data.tracker.positions.find(p => !p.archived && p.weekday.toLocaleLowerCase('pl-PL') === dayWarsaw().toLocaleLowerCase('pl-PL'))?.day;
  const [picked, setPicked] = useState(scheduled ?? days[0] ?? '');
  const day = days.includes(picked) ? picked : scheduled ?? days[0] ?? '';
  const positions = activePositions(data.tracker.positions, day);
  const existing = data.workout;
  const todayDone = data.tracker.history.some(h => isPlan(h.mode) && h.date === todayWarsaw());
  const todayQueued = data.pending.some(item => item.role === 'tracker' && item.operation.kind === 'workout' && item.operation.workout.date === todayWarsaw());
  const begin = async (target: string) => {
    if (todayDone || todayQueued) return;
    const same = data.workout?.date === todayWarsaw() && data.workout.day === target;
    const scheduledPositions = activePositions(data.tracker.positions, target);
    const workout: Workout = same ? data.workout! : { id: crypto.randomUUID(), date: todayWarsaw(), day: target, positions: scheduledPositions, results: Object.fromEntries(scheduledPositions.map(p => [p.id, createResult(p)])) };
    if (!same) {
      try { await update({ workout }); } catch { return; }
    }
    navigate('/trening/' + encodeURIComponent(workout.id));
  };
  return <>
    <PageHeader title="Trening" description="Plan na dziś i rozpoczęta sesja." actions={<Link className="button secondary" to="/plan">Edytuj plan</Link>} />
    {existing && <section className="panel flow"><div className="row"><div><strong>Masz rozpoczęty trening</strong><p className="muted">{existing.day} · {dateLabel(existing.date)}</p></div><Link className="button primary" to={'/trening/' + encodeURIComponent(existing.id)}>Wznów</Link><button className="plain" onClick={() => { if (window.confirm('Porzucić rozpoczęty trening?')) void update({ workout: undefined }).catch(() => undefined); }} disabled={todayQueued}>Porzuć</button></div></section>}
    {!scheduled && <p className="status info">Dzień regeneracji. Nadal możesz wybrać dowolny plan.</p>}
    <section className="panel flow"><div className="section-heading"><div><h2>{scheduled ? 'Plan na dziś' : 'Wybierz trening'}</h2><p className="muted">{dayWarsaw()}, {dateLabel(todayWarsaw())}</p></div></div>
      <label className="field">Dzień planu<select value={day} onChange={event => setPicked(event.target.value)}>{days.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      {!positions.length ? <Empty title="Ten dzień jest wolny"><p>Wybierz inny plan albo dodaj pozycje w edytorze.</p></Empty> : <div className="list">{positions.map(position => <div className="line-item" key={position.id}><div><strong>{position.name}</strong><p className="muted">{position.muscle || position.day} · {position.sets} serii · {position.reps} powt.</p></div><span className="chip">{position.variants.filter(v => v.status === 'active').length} wariantów</span></div>)}</div>}
      <div className="row"><span className="muted">{todayDone ? 'Na dziś jest już zapisana sesja.' : todayQueued ? 'Zapis tej sesji oczekuje.' : ''}</span><button className="button primary" type="button" disabled={!positions.length || !!existing || todayDone || todayQueued} onClick={() => void begin(day)}>Rozpocznij trening</button><Link className="button secondary" to="/historia">Historia treningów</Link></div>
    </section>
  </>;
}

function NumericField({ label, value, onChange, mode = 'decimal' }: { label: string; value: number | null; onChange: (value: number | null) => void; mode?: 'decimal' | 'numeric' }) {
  const [raw, setRaw] = useState<string>();
  return <label>{label}<input inputMode={mode} value={raw ?? value?.toString().replace('.', ',') ?? ''} onChange={event => {
    setRaw(event.target.value);
    onChange(parseNumber(event.target.value));
  }} onBlur={() => setRaw(undefined)} /></label>;
}

function SetEditor({ sets, onChange, loadType }: { sets: SetResult[]; onChange: (sets: SetResult[]) => void; loadType: string }) {
  const edit = (index: number, patch: Partial<SetResult>) => onChange(sets.map((set, i) => i === index ? { ...set, ...patch } : set));
  return <div className="flow"><div className="list">{sets.map((set, index) => <div className="set-row flow" key={index}><strong>Seria {index + 1}</strong><div className="field-grid">
    {loadType !== 'BW' && <NumericField label="Ciężar (kg)" value={set.kg} onChange={kg => edit(index, { kg })} />}
    <NumericField label="Powtórzenia" mode="numeric" value={set.reps || null} onChange={reps => edit(index, { reps: reps ?? 0 })} />
    <NumericField label="RIR (opcjonalnie)" value={set.rir} onChange={rir => edit(index, { rir })} />
    {input('Uwagi do serii', set.note ?? '', note => edit(index, { note }))}
    <button className="icon-btn" type="button" aria-label="Usuń serię" onClick={() => onChange(sets.filter((_, i) => i !== index))}><Trash2 size={16} /></button>
  </div></div>)}</div><button className="button secondary" type="button" disabled={sets.length >= 4} onClick={() => onChange([...sets, { kg: null, reps: 0, rir: null }])}><Plus size={16} /> Dodaj serię</button></div>;
}

export function SessionPage() {
  const { id = '' } = useParams();
  const { data, update, submit, status } = useFit();
  const navigate = useNavigate();
  const [working, setWorking] = useState<Workout>();
  const workout = data.workout?.id === id ? working ?? data.workout : undefined;
  const [confirm, setConfirm] = useState(false);
  const [replacement, setReplacement] = useState(draftVariant);
  const [replacementFor, setReplacementFor] = useState('');
  const [compatible, setCompatible] = useState(false);
  const [message, setMessage] = useState('');
  if (!workout) {
    const records = data.tracker.history.filter(h => h.sessionId === id);
    return <><PageHeader title="Zapisana sesja" back={{ to: '/historia', label: 'Historia' }} />{records.length ? <HistorySession entries={records} editable /> : <Empty title="Nie znaleziono sesji" />}</>;
  }
  const updateWorkout = (next: Workout) => {
    setWorking(next);
    void update({ workout: next }, { workout }).catch(() => undefined).finally(() => {
      if (data.mode === 'cloud') setWorking(current => current === next ? undefined : current);
    });
  };
  const setPositionResult = (positionId: string, value: NonNullable<Workout['results'][string]> | null) => updateWorkout({ ...workout, results: { ...workout.results, [positionId]: value } });
  const queued = data.pending.some(item => item.role === 'tracker' && item.operation.kind === 'workout' && item.operation.workout.id === id);
  const complete = (pos: Position) => {
    const result = workout.results[pos.id], variant = pos.variants.find(item => item.id === result?.variantId);
    return !!result && !!variant && result.sets.length > 0 && result.sets.length <= 4 && result.sets.every(s =>
      Number.isInteger(s.reps) && s.reps > 0 && (s.kg == null ? variant.loadType === 'BW' : s.kg >= 0) && (s.rir == null || s.rir >= 0 && s.rir <= 10));
  };
  const completed = workout.positions.filter(complete);
  const incomplete = workout.positions.filter(p => workout.results[p.id] !== null && !complete(p));
  const ready = !incomplete.length && completed.length > 0 && !queued;
  const finish = async () => {
    setMessage('');
    if (!ready) { setMessage('Uzupełnij każdą pozycję lub ją pomiń. Zapis wymaga co najmniej jednego ćwiczenia i poprawnych serii.'); return; }
    const ok = await submit({ role: 'tracker', operation: { kind: 'workout', workout } });
    if (ok) { setConfirm(false); navigate('/historia'); }
  };
  const original = workout.positions.find(item => item.id === replacementFor);
  const duplicate = original?.variants.find(item => item.status === 'active' && searchKey(item.name) === searchKey(replacement.name.trim()));
  const addReplacement = async () => {
    if (!original || !replacement.name.trim() || !compatible) return;
    const alternatives = original.variants.map(item => item.label ? item : { ...item, label: 'A' });
    const increment = parseNumber(replacement.increment);
    if (replacement.increment.trim() && (increment == null || increment <= 0)) { setMessage('Podaj dodatni skok obciążenia.'); return; }
    if (workout.results[original.id]?.sets.length && !window.confirm('Zmiana wariantu wyczyści serie tej pozycji. Kontynuować?')) return;
    const variant: Variant = duplicate ?? { id: crypto.randomUUID(), positionId: original.id, status: 'active', label: nextLabel(alternatives),
      name: replacement.name.trim(), settings: replacement.settings, equipment: replacement.equipment, technique: replacement.technique,
      loadType: replacement.loadType, increment, notes: [replacement.muscle || original.muscle, replacement.goal || original.goal].filter(Boolean).join(' · ') };
    const variants = duplicate ? original.variants : [...alternatives, variant];
    updateWorkout({ ...workout, positions: workout.positions.map(item => item.id === original.id ? { ...item, variants } : item),
      results: { ...workout.results, [original.id]: { ...createResult(original), variantId: variant.id, settings: variant.settings } } });
    setReplacement(draftVariant); setReplacementFor(''); setCompatible(false);
    setMessage(duplicate ? 'Wybrano istniejący wariant.' : 'Dodano roboczy wariant. Do planu trafi po zapisie wykonanej sesji.');
  };
  if (queued) return <><PageHeader title="Sesja oczekuje na zapis" back={{ to: '/trening', label: 'Trening' }} /><Link className="button primary" to="/ustawienia">Otwórz kolejkę zapisów</Link></>;
  return <>
    <PageHeader title={confirm ? 'Potwierdź trening' : workout.day} description={dateLabel(workout.date)} back={{ to: '/trening', label: 'Trening' }} actions={!confirm && <button className="button primary" type="button" onClick={() => setConfirm(true)}>Podsumowanie</button>} />
    {confirm ? <section className="panel flow"><h2>Podsumowanie sesji</h2><div className="list">{workout.positions.map(position => <div className="line-item" key={position.id}><strong>{position.name}</strong><span className="status">{complete(position) ? 'Wykonano' : workout.results[position.id] === null ? 'Pominięto' : 'Do uzupełnienia'}</span><span>{workout.results[position.id]?.sets.length ?? 0} serii</span></div>)}</div>
      {!!incomplete.length && <button className="button secondary" onClick={() => updateWorkout({ ...workout, results: { ...workout.results, ...Object.fromEntries(incomplete.map(item => [item.id, null])) } })}>Pomiń pozostałe pozycje</button>}
      {message && <p role="alert" className="status">{message}</p>}<div className="row"><button className="button secondary" onClick={() => setConfirm(false)}>Wróć do edycji</button><button className="button primary" disabled={!ready || status?.kind === 'busy'} onClick={() => void finish()}><Check size={16} /> Zakończ trening</button></div></section> : <>
      <div className="status info" role="status">Wykonane pozycje: {completed.length} z {workout.positions.length}</div>
      <div className="workout-layout">
        <aside className="panel flow workout-map" aria-label="Pozycje sesji"><h2>Pozycje planu</h2>{workout.positions.map(position => <button key={position.id}
          className="list-choice" onClick={() => document.getElementById('workout-' + position.id)?.scrollIntoView({ block: 'start' })}>
          <span>{position.name}</span><small>{complete(position) ? 'Wykonano' : workout.results[position.id] === null ? 'Pominięto' : 'Do zrobienia'}</small>
        </button>)}</aside>
        <div className="flow">
      {workout.positions.map(position => {
        const result = workout.results[position.id];
        const variants = position.variants.filter(v => v.status === 'active');
        return <section className="panel flow" id={'workout-' + position.id} key={position.id}><div className="section-heading"><div><span className="chip">{position.order}</span><h2>{position.name}</h2><p className="muted">{position.sets} serii · {position.reps} powt. · przerwa {position.rest || '—'}</p></div><button className="button secondary" type="button" onClick={() => setPositionResult(position.id, result ? null : createResult(position))}><SkipForward size={15} />{result ? 'Pomiń' : 'Wznów pozycję'}</button></div>
          {result && <><label className="field">Wariant<select value={result.variantId} onChange={event => {
            const selected = variants.find(v => v.id === event.target.value);
            if (selected && (!result.sets.length || window.confirm('Zmiana wariantu wyczyści serie tej pozycji. Kontynuować?'))) {
              setPositionResult(position.id, { variantId: selected.id, settings: selected.settings, sets: [], notes: '' });
            }
          }}>{variants.map(v => <option key={v.id} value={v.id}>{v.label ? `${v.label} · ` : ''}{v.name}</option>)}</select></label>
            <div className="flow">{variants.map(variant => { const last = data.tracker.history.filter(item => isPlan(item.mode) && item.variantId === variant.id).at(-1); return <div key={variant.id} className="line-item"><span>{variant.label || variant.name}: {last?.result || 'Brak wcześniejszego wyniku'}</span><Link to={'/progres/' + encodeURIComponent(variant.id)}>Progres</Link></div>; })}</div>
            <p className="muted">{variants.find(v => v.id === result.variantId)?.technique || position.technique}</p>
            <p className="muted">{strengthProgress(data.tracker.history, result.variantId, position).recommendation}</p>
            <SetEditor key={result.variantId} sets={result.sets} onChange={sets => setPositionResult(position.id, { ...result, sets })} loadType={variants.find(v => v.id === result.variantId)?.loadType || 'kg'} />
            <div className="field-grid">{input('Ustawienia', result.settings, value => setPositionResult(position.id, { ...result, settings: value }))}<label className="field">Notatki<textarea value={result.notes} onChange={event => setPositionResult(position.id, { ...result, notes: event.target.value })} /></label></div>
          </>}
        </section>;
      })}
      </div></div>
      <section className="panel flow"><h2>Dodaj zamiennik</h2>
        <label>Pozycja planu<select value={replacementFor} onChange={e => { setReplacementFor(e.target.value); setCompatible(false); }}><option value="">Wybierz pozycję</option>{workout.positions.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        {original && <><div className="field-grid">{(Object.keys(replacement) as Array<keyof typeof replacement>).filter(key => key !== 'loadType').map(key => {
          const labels = { name: 'Nazwa zamiennika', muscle: 'Partia mięśniowa', goal: 'Cel lub rodzaj ruchu', equipment: 'Sprzęt', settings: 'Ustawienia', technique: 'Wskazówki', increment: 'Skok ciężaru (kg)' };
          return <div key={key}>{input(labels[key], replacement[key], value => setReplacement({ ...replacement, [key]: value }), key === 'increment' ? { inputMode: 'decimal' } : {})}</div>;
        })}<label>Typ obciążenia<select value={replacement.loadType} onChange={e => setReplacement({ ...replacement, loadType: e.target.value })}><option>kg</option><option>BW</option><option>BW + kg</option></select></label></div>
        <label className="inline"><input type="checkbox" checked={compatible} onChange={e => setCompatible(e.target.checked)} /> Potwierdzam zgodność z celem pozycji</label>
        <button className="button secondary" disabled={!replacement.name.trim() || !compatible} onClick={() => void addReplacement()}><Plus size={16} /> {duplicate ? 'Użyj istniejącego wariantu' : 'Dodaj wersję roboczą'}</button></>}
      </section>
      {message && <p role="status" className="status">{message}</p>}{status?.kind === 'error' && <p role="alert" className="status">{status.text}</p>}
    </>}
  </>;
}

function HistorySession({ entries, editable = false }: { entries: HistoryEntry[]; editable?: boolean }) {
  const { data, submit } = useFit();
  const [rows, setRows] = useState(entries.map(clone));
  const [original, setOriginal] = useState(entries);
  const [editing, setEditing] = useState(false);
  const save = async () => {
    for (let i = 0; i < rows.length; i++) {
      if (JSON.stringify(rows[i]) === JSON.stringify(original[i])) continue;
      if (!await submit({ role: 'tracker', operation: { kind: 'history', entry: rows[i], expected: original[i] } })) return;
    }
    setEditing(false);
  };
  const variant = (id: string) => data.tracker.positions.flatMap(p => p.variants).find(v => v.id === id);
  return <section className="panel flow">{editable && <div className="row"><strong>{entries[0]?.day} · {dateLabel(entries[0]?.date)}</strong>{entries.every(entry => isPlan(entry.mode)) && <button className="button secondary" onClick={() => {
    if (editing) { void save(); return; }
    setRows(entries.map(clone)); setOriginal(entries); setEditing(true);
  }}>{editing ? <><Save size={16} /> Zapisz korekty</> : 'Popraw zapis'}</button>}</div>}
    {(editing ? rows : entries).map((entry, rowIndex) => <div className="line-item flow" key={entry.number}><div><strong>{variant(entry.variantId)?.name ?? (entry.variantId || 'Ćwiczenie archiwalne')}</strong><span className="chip">{entry.mode === 'Freestyle' ? 'Freestyle' : entry.day}</span></div><p>{entry.sets.map((set, index) => `S${index + 1}: ${set.kg == null ? entry.loadType : num(set.kg)} × ${set.reps}${set.rir == null ? '' : ` · RIR ${num(set.rir)}`}${set.note ? ' · ' + set.note : ''}`).join(' / ') || entry.result}</p>
      {editing && <><SetEditor sets={entry.sets} onChange={sets => setRows(current => current.map((item, index) => index === rowIndex ? { ...item, sets } : item))} loadType={entry.loadType} /><label className="field">Ustawienia<input value={entry.settings} onChange={e => setRows(current => current.map((item, index) => index === rowIndex ? { ...item, settings: e.target.value } : item))} /></label><label className="field">Notatki<textarea value={entry.notes} onChange={e => setRows(current => current.map((item, index) => index === rowIndex ? { ...item, notes: e.target.value } : item))} /></label></>}</div>)}
  </section>;
}

export function HistoryPage() {
  const { data } = useFit();
  const [day, setDay] = useState('');
  const [query, setQuery] = useState('');
  const q = searchKey(query);
  const days = [...new Set(data.tracker.history.map(h => h.day).filter(Boolean))];
  const entries = [...data.tracker.history].filter(h => (!day || h.day === day) && (!q || [h.day, variantName(data.tracker.positions, h.variantId) ?? '', h.result].some(value => searchKey(value).includes(q))))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.number - a.number);
  const sessions = new Map<string, HistoryEntry[]>();
  for (const entry of entries) { const key = entry.sessionId || 'entry-' + entry.number; sessions.set(key, [...(sessions.get(key) ?? []), entry]); }
  return <><PageHeader title="Historia treningów" description="Zapisane sesje i archiwalne wpisy." back={{ to: '/trening', label: 'Trening' }} /><section className="panel flow"><div className="field-grid"><label className="field">Filtr planu<select value={day} onChange={e => setDay(e.target.value)}><option value="">Wszystkie plany</option>{days.map(x => <option key={x}>{x}</option>)}</select></label>{input('Szukaj ćwiczenia lub wariantu', query, setQuery)}</div>
    {!sessions.size ? <Empty title="Brak pasujących wpisów" /> : <div className="list">{[...sessions].map(([id, group]) => <Link className="line-item training-history-row" to={'/historia/' + encodeURIComponent(id)} key={id}><div><strong>{group[0].day || 'Sesja'} · {dateLabel(group[0].date)}</strong><p className="muted">{group.length} {group.length === 1 ? 'ćwiczenie' : group.length < 5 ? 'ćwiczenia' : 'ćwiczeń'} · {group.map(h => variantName(data.tracker.positions, h.variantId) ?? h.variantId).join(', ')}</p></div><span className="button secondary">Szczegóły</span></Link>)}</div>}</section></>;
}

function variantName(positions: Position[], id: string) { return positions.flatMap(p => p.variants).find(v => v.id === id)?.name; }

export function PlanPage() {
  const { data, submit, draft, status } = useFit();
  const [selected, setSelected] = useState(data.tracker.positions.find(p => !p.archived)?.id ?? '');
  const stored = data.drafts.plan as Record<string, { next: Position; expected: Position | null }> | undefined;
  const [drafts, setDrafts] = useState(stored ?? {});
  const [notice, setNotice] = useState('');
  const [duringSave, setDuringSave] = useState(false);
  const positions = data.tracker.positions;
  const position = drafts[selected]?.next ?? positions.find(p => p.id === selected);
  const storeDraft = (next: typeof drafts) => { setDrafts(next); void draft('plan', Object.keys(next).length ? next : undefined).catch(() => undefined); };
  const change = (patch: Partial<Position>) => {
    if (!position) return;
    storeDraft({ ...drafts, [position.id]: { next: { ...position, ...patch },
      expected: drafts[position.id]?.expected ?? positions.find(p => p.id === position.id) ?? null } });
  };
  const variants = position?.variants ?? [];
  const updateVariant = (variantId: string, patch: Partial<Variant>) => change({ variants: variants.map(v => v.id === variantId ? { ...v, ...patch } : v) });
  const save = async () => {
    if (!position) return;
    const original = drafts[position.id]?.expected ?? positions.find(p => p.id === position.id) ?? null;
    setDuringSave(true);
    try {
      const success = await submit({ role: 'tracker', operation: { kind: 'plan', position, expected: original } });
      if (success) { const next = { ...drafts }; delete next[position.id]; storeDraft(next); setNotice('Sprawdź stan zapisu powyżej.'); }
    } finally { setDuringSave(false); }
  };
  const addPositionDraft = () => {
    const positionId = crypto.randomUUID();
    const fresh: Position = { id: positionId, day: positions[0]?.day ?? 'Nowy plan', weekday: weekdayNames[1], order: positions.length + 1, name: 'Nowe ćwiczenie', muscle: '', goal: '', sets: 3, reps: '8–12', rest: '90 s', technique: '', archived: false, variants: [{ id: crypto.randomUUID(), positionId, label: 'A', name: 'Wariant A', status: 'active', equipment: '', settings: '', technique: '', loadType: 'kg', increment: 2.5 }] };
    storeDraft({ ...drafts, [positionId]: { next: fresh, expected: null } }); setSelected(positionId); setNotice('');
  };
  return <><PageHeader title="Plan treningowy" description="Edytuj pozycje, harmonogram i warianty." back={{ to: '/trening', label: 'Trening' }} actions={<button className="button secondary" onClick={addPositionDraft}><Plus size={16} /> Dodaj pozycję</button>} />
    <section className="panel flow"><label className="field">Pozycja<select value={selected} onChange={e => { setSelected(e.target.value); setNotice(''); }}><option value="">Wybierz pozycję planu</option>{positions.map(p => <option key={p.id} value={p.id}>{p.archived ? 'Archiwum · ' : ''}{p.day} · {p.name}</option>)}{Object.values(drafts).map(item => item.next).filter(p => !positions.some(old => old.id === p.id)).map(p => <option key={p.id} value={p.id}>{p.day} · {p.name} (wersja robocza)</option>)}</select></label>
      {!position ? <Empty title="Brak pozycji planu" /> : <><div className="field-grid">
        {input('Nazwa', position.name, value => change({ name: value }))}{input('Dzień planu', position.day, value => change({ day: value }))}
        <label className="field">Dzień tygodnia<select value={position.weekday} onChange={e => change({ weekday: e.target.value })}>{weekdayNames.map(w => <option key={w}>{w}</option>)}</select></label>
        {input('Kolejność', String(position.order), value => change({ order: parseNumber(value) ?? position.order }), { type: 'number', min: 1 })}
        <label>Partia mięśniowa<select value={position.muscle} onChange={e => change({ muscle: e.target.value })}><option value="">Wybierz partię</option>{[...new Set([...muscles, ...(position.muscle ? [position.muscle] : [])])].map(m => <option key={m}>{m}</option>)}</select></label>{input('Cel', position.goal, value => change({ goal: value }))}
        {input('Serie', String(position.sets), value => change({ sets: parseNumber(value) ?? position.sets }), { type: 'number', min: 1, max: 4 })}
        {input('Powtórzenia', position.reps, value => change({ reps: value }))}{input('Przerwa', position.rest, value => change({ rest: value }))}{input('Technika', position.technique, value => change({ technique: value }))}
      </div><div className="row"><strong>Warianty ćwiczenia</strong><button className="button secondary" onClick={() => {
        if (!window.confirm('Czy zamiennik będzie realizował cel tej pozycji?')) return;
        const existing = variants.map(variant => variant.label ? variant : { ...variant, label: 'A' });
        change({ variants: [...existing, { id: crypto.randomUUID(), positionId: position.id, label: nextLabel(existing), name: 'Nowy wariant', status: 'active', equipment: '', settings: '', technique: '', loadType: 'kg', increment: null }] });
      }}><Plus size={15} /> Dodaj wariant</button></div>
        <div className="list">{variants.map(v => <details className="line-item" key={v.id}><summary><span className="chip">{v.label}</span> {v.name} <span className="muted">{v.status === 'active' ? 'Aktywny' : 'Archiwalny'}</span><ChevronDown size={16} /></summary><div className="field-grid">
          {input('Nazwa wariantu', v.name, value => updateVariant(v.id, { name: value }))}{input('Etykieta', v.label, value => updateVariant(v.id, { label: value }))}{input('Sprzęt', v.equipment, value => updateVariant(v.id, { equipment: value }))}{input('Ustawienia', v.settings, value => updateVariant(v.id, { settings: value }))}{input('Rodzaj obciążenia', v.loadType, value => updateVariant(v.id, { loadType: value }))}{input('Przyrost', v.increment == null ? '' : String(v.increment), value => updateVariant(v.id, { increment: value === '' ? null : parseNumber(value) }), { inputMode: 'decimal' })}
          <label className="field">Aktywność<select value={v.status} onChange={e => updateVariant(v.id, { status: e.target.value as Variant['status'] })}><option value="active">Aktywny</option><option value="archived">Archiwalny</option></select></label>{input('Technika', v.technique, value => updateVariant(v.id, { technique: value }))}{input('Notatki', v.notes ?? '', value => updateVariant(v.id, { notes: value }))}
        </div></details>)}</div><div className="row"><button className="button secondary" onClick={() => change({ archived: !position.archived })}>{position.archived ? 'Przywróć pozycję' : 'Archiwizuj pozycję'}</button>
          <button className="button primary" disabled={!drafts[position.id] || duringSave || status?.kind === 'busy'} onClick={() => void save()}><Save size={16} /> Zapisz plan</button>
          {drafts[position.id] && <button className="plain" onClick={() => { const next = { ...drafts }; delete next[position.id]; storeDraft(next); if (!positions.some(item => item.id === position.id)) setSelected(''); }}>Porzuć zmiany</button>}</div>
      </>}{notice && <p className="muted" role="status">{notice}</p>}</section>
  </>;
}

export function ProgressPage() {
  const { id = '' } = useParams();
  const { data } = useFit();
  const positions = data.tracker.positions;
  const variants = positions.flatMap(position => position.variants.map(variant => ({ position, variant })));
  const [variantId, setVariantId] = useState(id || variants[0]?.variant.id || '');
  const selected = variants.find(item => item.variant.id === variantId) ?? variants[0];
  const progress = useMemo(() => selected ? strengthProgress(data.tracker.history, selected.variant.id, selected.position) : null, [data.tracker.history, selected]);
  const [metric, setMetric] = useState<'bestKg' | 'bestReps'>('bestKg');
  const series = progress?.series ?? [];
  const plotted = series.filter(point => point.date && point[metric] != null);
  const max = Math.max(1, ...plotted.map(point => point[metric] ?? 0));
  const min = Math.min(...plotted.map(point => point[metric] ?? 0)) - 1;
  const start = Date.parse(plotted[0]?.date ?? ''), span = Date.parse(plotted.at(-1)?.date ?? '') - start;
  const coordinates = plotted.map(point => [span ? 22 + (Date.parse(point.date!) - start) / span * 408 : 226,
    133 - ((point[metric] ?? min) - min) / Math.max(1, max - min) * 113]);
  const points = coordinates.map(point => point.join(',')).join(' ');
  return <><PageHeader title="Postęp siłowy" description="Wyniki są rozdzielone według wariantu ćwiczenia." back={{ to: '/trening', label: 'Trening' }} /><section className="panel flow"><label className="field">Ćwiczenie i wariant<select value={selected?.variant.id ?? ''} onChange={e => setVariantId(e.target.value)}>{variants.map(({ position, variant }) => <option key={variant.id} value={variant.id}>{position.name} · {variant.label} {variant.name}</option>)}</select></label>
    {!selected || !series.length ? <Empty title="Brak danych dla tego wariantu"><p>Postęp pojawi się po zapisaniu pierwszej sesji.</p></Empty> : <>
      <div className="line-item"><span>Wykonania: {series.length}</span><strong>Najlepszy ciężar: {num(series.reduce<number | null>((value, point) => point.bestKg == null ? value : Math.max(value ?? point.bestKg, point.bestKg), null))} kg</strong></div>
      <p className="muted">{progress?.recommendation}</p><div className="chips"><button className="chip" aria-pressed={metric === 'bestKg'} onClick={() => setMetric('bestKg')}>Ciężar roboczy</button><button className="chip" aria-pressed={metric === 'bestReps'} onClick={() => setMetric('bestReps')}>Suma powtórzeń</button></div>
      {plotted.length ? <div className="panel flow"><svg viewBox="0 0 452 160" role="img" aria-label={metric === 'bestKg' ? 'Maksymalny ciężar roboczy w czasie' : 'Suma powtórzeń w czasie'} className="progress-chart">
        <path d="M22 133H430" stroke="#b6c8b7" /><polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {coordinates.map(([x, y], i) => <circle key={plotted[i].number} cx={x} cy={y} r="3" fill="currentColor"><title>{dateLabel(plotted[i].date)}: {num(plotted[i][metric])}</title></circle>)}</svg></div> : <Empty title="Brak pomiarów dla tego przebiegu" />}
      <div className="list">{[...series].reverse().map(point => <Link className="line-item" key={point.number} to={'/historia/' + encodeURIComponent(point.sessionId)}><span>{dateLabel(point.date)}</span><strong>{num(point.bestKg)} {selected.variant.loadType}</strong><span>{point.bestReps} powt. · {data.tracker.history.find(h => h.number === point.number)?.sets.length ?? 0} serii</span></Link>)}</div></>}
  </section></>;
}
