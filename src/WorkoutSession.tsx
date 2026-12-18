import { Check, ChevronDown, ChevronUp, Minus, Plus } from 'lucide-react';
import { type ChangeEvent, type PointerEvent, useId, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { parseNumber } from './nutrition';
import { useFit } from './state';
import type { HistoryEntry, Position, SetResult, Variant, Workout } from './tracker';
import { dateLabel, num, PageHeader, searchKey } from './ui';
import { cloudEqual } from './workspace';
import { createWorkoutResult, currentWorkoutPositions, isWorkoutSetDone, isWorkoutSetReady, suggestWorkout, variantDisplayName, withoutVariantLetter, workoutPlannedSetCount, type WorkoutResult } from './workoutPlan';

export function nextVariantLabel(variants: Variant[]) {
  const taken = new Set(variants.map((item, index) => item.label.replace(/^Wariant\s+/i, '') || (index === 0 ? 'A' : '')));
  return [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find(label => !taken.has(label)) ?? String(variants.length + 1);
}

function summary(sets: SetResult[]) {
  return sets.length ? sets.map(set => (set.kg === null ? '' : num(set.kg) + ' kg × ') + num(set.reps)).join(' / ') : 'Brak potwierdzonych serii';
}

function WorkoutSets({ sets, variant, stepKg, change }: {
  sets: SetResult[]; variant: Variant; stepKg: number; change: (sets: SetResult[]) => void;
}) {
  const [picked, setPicked] = useState<number>();
  const next = sets.findIndex(set => !isWorkoutSetDone(set, variant));
  const editing = picked ?? next;
  const update = (index: number, set: SetResult) => change(sets.map((old, i) => i === index ? set : old));
  return <div className="workout-sets flow">
    {sets.map((set, index) => index === editing
      ? <WorkoutSet key={index} index={index} total={sets.length} set={set} variant={variant} stepKg={stepKg}
        draft={next => update(index, next)} confirm={next => { update(index, next); setPicked(undefined); }} />
      : <button key={index} type="button" className={'list-choice workout-set-summary' + (isWorkoutSetDone(set, variant) ? ' workout-set-done' : '')}
        aria-label={'Edytuj serię ' + (index + 1)} onClick={() => setPicked(index)}>
        <strong>Seria {index + 1}</strong><span>{set.reps ? summary([set]) : 'Do uzupełnienia'}</span>
        {isWorkoutSetDone(set, variant) && <Check size={16} aria-label="Potwierdzona" />}
      </button>)}
  </div>;
}

const numericText = (value: number | null) => value === null ? '' : String(value).replace('.', ',');

function WorkoutSet({ index, total, set, variant, stepKg, draft, confirm }: {
  index: number; total: number; set: SetResult; variant: Variant; stepKg: number;
  draft: (set: SetResult) => void; confirm: (set: SetResult) => void;
}) {
  const [kgText, setKgText] = useState<string>();
  const [repsText, setRepsText] = useState<string>();
  const fieldId = useId();
  const current: SetResult = {
    ...set, kg: variant.loadType === 'BW' ? null : kgText === undefined ? set.kg : parseNumber(kgText),
    reps: repsText === undefined ? set.reps : parseNumber(repsText) ?? 0,
  };
  const changed = current.kg !== set.kg || current.reps !== set.reps;
  const label = 'Potwierdź serię ' + (index + 1);
  const keepInputFocused = (event: PointerEvent<HTMLButtonElement>) => {
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && active.form === event.currentTarget.form) event.preventDefault();
  };
  const adjust = (key: 'kg' | 'reps', direction: number, form: HTMLFormElement | null) => {
    const input = form?.elements.namedItem(key);
    const text = input instanceof HTMLInputElement ? input.value.trim() : numericText(current[key]);
    const base = parseNumber(text);
    if (text && base === null) return;
    const step = key === 'kg' ? stepKg : 1;
    const value = Math.max(0, Math.round(((base ?? 0) + step * direction) * 1000) / 1000);
    if (value !== set[key] || changed) draft({ ...current, [key]: value, done: false });
    setKgText(undefined);
    setRepsText(undefined);
  };
  const numberControl = (key: 'kg' | 'reps', label: string) => {
    const kg = key === 'kg', raw = kg ? kgText : repsText;
    return <div className="workout-number">
      <label htmlFor={fieldId + '-' + key}>{label}</label>
      <div className="workout-number-control">
        <button className="icon-btn" type="button" aria-label={'Zmniejsz ' + label} onPointerDown={keepInputFocused} onClick={event => adjust(key, -1, event.currentTarget.form)}><Minus size={16} /></button>
        <input id={fieldId + '-' + key} name={key} aria-label={label} inputMode={kg ? 'decimal' : 'numeric'}
          value={raw ?? numericText(kg ? set.kg : set.reps || null)} onChange={event => {
            if (kg) setKgText(event.target.value); else setRepsText(event.target.value);
          }} onBlur={event => {
            if (event.currentTarget.form?.contains(event.relatedTarget) || !changed) return;
            draft({ ...current, done: false });
            setKgText(undefined);
            setRepsText(undefined);
          }} />
        <button className="icon-btn" type="button" aria-label={'Zwiększ ' + label} onPointerDown={keepInputFocused} onClick={event => adjust(key, 1, event.currentTarget.form)}><Plus size={16} /></button>
      </div>
    </div>;
  };
  return <form className="flow workout-set-edit" onSubmit={event => {
    event.preventDefault();
    if (isWorkoutSetReady(current, variant)) confirm({ ...current, rir: null, done: true });
  }}>
    <strong>Seria {index + 1} z {total}</strong>
    <div className="workout-set-values">{variant.loadType !== 'BW' && numberControl('kg', 'Ciężar (kg)')}{numberControl('reps', 'Powtórzenia')}</div>
    <button type="submit" className="button primary" disabled={!isWorkoutSetReady(current, variant)}>{label}</button>
  </form>;
}

function WorkoutText({ label, value, change, multiline = false }: {
  label: string; value: string; change: (value: string) => void; multiline?: boolean;
}) {
  const [text, setText] = useState<string>();
  const props = { value: text ?? value, placeholder: multiline ? 'Dodaj notatkę' : 'np. siedzisko 3',
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setText(event.target.value),
    onBlur: () => { if (text !== undefined && text !== value) change(text); setText(undefined); } };
  return <label className="field">{label}{multiline ? <textarea {...props} /> : <input {...props} />}</label>;
}

function VariantForm({ variant, position, editing, cancel, save }: {
  variant?: Variant; position: Position; editing: boolean; cancel: () => void; save: (variant: Variant) => Promise<boolean>;
}) {
  const [name, setName] = useState(editing ? withoutVariantLetter(variant?.name ?? '') : '');
  const [settings, setSettings] = useState(editing ? variant?.settings ?? '' : '');
  const [loadType, setLoadType] = useState(variant?.loadType || 'kg');
  const [increment, setIncrement] = useState(variant?.increment == null ? '' : numericText(variant.increment));
  const [busy, setBusy] = useState(false);
  const step = parseNumber(increment);
  const invalidIncrement = loadType !== 'BW' && !!increment.trim() && !(step !== null && step > 0);
  const duplicate = position.variants.some(item => (!editing || item.id !== variant?.id) && searchKey(item.name) === searchKey(name.trim()));
  return <form className="workout-variant-form flow" onSubmit={async event => {
    event.preventDefault();
    if (!name.trim() || duplicate || busy || invalidIncrement) return;
    const updated: Variant = editing && variant ? { ...variant, name: name.trim(), settings: settings.trim(),
      increment: loadType === 'BW' ? variant.increment : step } : {
      id: crypto.randomUUID(), positionId: position.id, name: name.trim(), label: nextVariantLabel(position.variants),
      status: 'active', settings: settings.trim(), loadType, increment: loadType === 'BW' ? null : step, equipment: '', technique: '',
    };
    setBusy(true);
    try { if (await save(updated)) cancel(); }
    finally { setBusy(false); }
  }}>
    <h3>{editing ? 'Edytuj wariant' : 'Nowy wariant'}</h3>
    <label>Nazwa wariantu<input value={name} onChange={event => setName(event.target.value)} required /></label>
    <label>{editing ? 'Ustawienia wariantu' : 'Ustawienia nowego wariantu'}<input value={settings} onChange={event => setSettings(event.target.value)} /></label>
    {!editing && <label>Typ obciążenia<select value={loadType} onChange={event => setLoadType(event.target.value)}>
      <option>kg</option><option>BW</option><option>BW + kg</option>
    </select></label>}
    {loadType !== 'BW' && <label>Skok ciężaru (kg)<input inputMode="decimal" value={increment} onChange={event => setIncrement(event.target.value)} placeholder="2,5" /></label>}
    {duplicate && <p className="status info">W tym ćwiczeniu jest już wariant o tej nazwie.</p>}
    {invalidIncrement && <p className="status info">Podaj dodatni skok ciężaru.</p>}
    <div className="row"><button className="button primary" disabled={busy || !name.trim() || duplicate || invalidIncrement}>
      {editing ? 'Zapisz wariant' : 'Dodaj wariant'}</button><button type="button" className="button secondary" onClick={cancel}>Anuluj</button></div>
  </form>;
}

function normalizeResult(result: WorkoutResult | null | undefined, position: Position, history: HistoryEntry[]) {
  if (result === null) return null;
  if (!result || !result.variantId) return { ...createWorkoutResult(position, history), notes: result?.notes ?? '' };
  const count = workoutPlannedSetCount(position);
  if (result.sets.length >= count) return result;
  const selected = position.variants.find(item => item.id === result.variantId);
  const proposed = suggestWorkout(history, position, selected);
  return { ...result, sets: [...result.sets, ...proposed.sets.slice(result.sets.length)] };
}

export function WorkoutSession({ saved }: { saved: Workout }) {
  const { data, update, submit, changeWorkoutVariant, status } = useFit();
  const navigate = useNavigate();
  const [working, setWorking] = useState<Workout>();
  const [confirm, setConfirm] = useState(false);
  const [expanded, setExpanded] = useState<string>();
  const [variantEditor, setVariantEditor] = useState<{ id: string; original?: Variant }>();
  const [message, setMessage] = useState('');
  const workout = working ?? saved;
  const positions = currentWorkoutPositions(workout, data.tracker.positions);
  const history = data.tracker.history.filter(item => !item.date || item.date < workout.date);
  const results = new Map(positions.map(position => [position.id, normalizeResult(workout.results[position.id], position, history)]));
  const variantFor = (position: Position, result: WorkoutResult | null | undefined) => position.variants.find(item => item.id === result?.variantId);
  const complete = (position: Position) => {
    const result = results.get(position.id), variant = variantFor(position, result);
    const planned = workoutPlannedSetCount(position);
    return !!result && !!variant && planned > 0 && result.sets.length >= planned && result.sets.every(set => isWorkoutSetDone(set, variant));
  };
  const confirmedSets = (position: Position) => {
    const result = results.get(position.id), variant = variantFor(position, result);
    return variant ? result?.sets.filter(set => isWorkoutSetDone(set, variant)) ?? [] : [];
  };
  const completed = positions.filter(complete);
  const recorded = positions.filter(position => confirmedSets(position).length > 0);
  const unstarted = positions.filter(position => results.get(position.id) !== null && !confirmedSets(position).length);
  const updateWorkout = (next: Workout) => {
    setWorking(next);
    void update({ workout: next }, { workout }).catch(() => undefined).finally(() => setWorking(current => current === next ? undefined : current));
  };
  const setResult = (id: string, value: WorkoutResult | null) => updateWorkout({ ...workout, positions, results: { ...workout.results, [id]: value } });
  const switchVariant = (position: Position, variant: Variant) => {
    if (confirmedSets(position).length && !window.confirm('Zmiana wariantu zastąpi wyniki tego ćwiczenia w bieżącym treningu.')) return;
    setVariantEditor(undefined);
    setResult(position.id, createWorkoutResult(position, history, variant));
  };
  const saveVariant = async (position: Position, variant: Variant, original?: Variant) => {
    if (!changeWorkoutVariant) return false;
    const expectedPosition = data.tracker.positions.find(item => item.id === position.id);
    if (!expectedPosition) { setMessage('Pozycja nie jest już dostępna w planie.'); return false; }
    if (original && !cloudEqual(expectedPosition.variants.find(item => item.id === variant.id), original)) {
      setMessage('Wariant zmienił się na innym urządzeniu. Anuluj edycję i otwórz go ponownie.'); return false;
    }
    if (!original && confirmedSets(position).length && !window.confirm('Nowy wariant zastąpi wyniki tego ćwiczenia w bieżącym treningu.')) return false;
    const settingsChanged = original !== undefined && variant.settings !== original.settings;
    const updated = settingsChanged ? { ...variant, preferSettings: true } : variant;
    const variants = original ? position.variants.map(item => item.id === variant.id ? updated : item) : [...position.variants, updated];
    const withVariant = { ...position, variants };
    const currentResult = results.get(position.id);
    const nextResults = { ...workout.results };
    if (!original) {
      nextResults[position.id] = createWorkoutResult(withVariant, history, updated);
    } else if (settingsChanged && currentResult?.variantId === variant.id) {
      const previous = position.variants.find(item => item.id === variant.id) ?? original;
      const initialSettings = createWorkoutResult(position, history, previous).settings;
      if (currentResult.settings === initialSettings || currentResult.settings === previous.settings) {
        nextResults[position.id] = { ...currentResult, settings: updated.settings };
      }
    }
    const next = { ...workout, positions: positions.map(item => item.id === position.id ? withVariant : item), results: nextResults };
    return changeWorkoutVariant({ expectedWorkout: workout, workout: next, expectedPosition, variant: updated });
  };
  const finish = async () => {
    if (unstarted.length || !recorded.length) return;
    const finished = { ...workout, positions, results: Object.fromEntries(positions.map(position => {
      const result = results.get(position.id);
      return [position.id, result ? { ...result, sets: confirmedSets(position) } : null];
    })) };
    if (await submit({ role: 'tracker', operation: { kind: 'workout', workout: finished } })) navigate('/historia');
  };
  const review = () => {
    setConfirm(true);
    requestAnimationFrame(() => document.getElementById('workout-summary')?.scrollIntoView({ block: 'start' }));
  };
  const queued = data.pending.some(item => item.role === 'tracker' && item.operation.kind === 'workout' && item.operation.workout.id === workout.id);
  if (queued) return <><PageHeader title="Sesja oczekuje na zapis" back={{ to: '/trening', label: 'Trening' }} /><Link className="button primary" to="/ustawienia">Otwórz kolejkę zapisów</Link></>;
  return <>
    <PageHeader title={confirm ? 'Podsumowanie treningu' : workout.day} description={dateLabel(workout.date)} back={{ to: '/trening', label: 'Trening' }}
      actions={!confirm && <button className="button secondary" type="button" onClick={review}>Podsumowanie treningu</button>} />
    <p className="muted" role="status">Wykonane pozycje: {completed.length} z {positions.length}</p>
    {confirm ? <section className="flow" id="workout-summary">
      {positions.map(position => {
        const result = results.get(position.id);
        const variant = variantFor(position, result);
        const sets = confirmedSets(position);
        return <article className={'panel flow workout-exercise-summary' + (complete(position) ? ' workout-complete' : '')} key={position.id}>
          <div><h2>{position.name}</h2>{variant && <p className="muted">{variantDisplayName(position, variant)}</p>}</div>
          <p>{result === null ? 'Pominięto' : !sets.length ? 'Do uzupełnienia' :
            `${sets.length} z ${workoutPlannedSetCount(position)} serii · ${summary(sets)}`}</p>
        </article>;
      })}
      {!!unstarted.length && <button className="button secondary" type="button" onClick={() => {
        updateWorkout({ ...workout, results: { ...workout.results, ...Object.fromEntries(unstarted.map(position => [position.id, null])) } });
      }}>Pomiń ćwiczenia bez potwierdzonych serii</button>}
      <div className="flow"><button className="button primary" type="button" disabled={!!unstarted.length || !recorded.length || status?.kind === 'busy'}
        onClick={() => void finish()}><Check size={16} /> Zakończ trening</button>
      <button className="button secondary" type="button" onClick={() => setConfirm(false)}>Wróć do edycji</button></div>
    </section> : <div className="workout-layout">
      <aside className="panel flow workout-map" aria-label="Pozycje sesji"><h2>Pozycje planu</h2>{positions.map(position =>
        <button type="button" key={position.id} className="list-choice" onClick={() => document.getElementById('workout-' + position.id)?.scrollIntoView()}>
          <span>{position.name}</span><small>{complete(position) ? 'Wykonano' : results.get(position.id) === null ? 'Pominięto' : 'Do zrobienia'}</small>
        </button>)}</aside>
      <div className="flow">
        {positions.map(position => {
          const result = results.get(position.id);
          const variant = variantFor(position, result);
          const done = complete(position), compact = (done || result === null) && expanded !== position.id;
          const proposed = suggestWorkout(history, position, variant);
          const canApplySuggestion = !!variant && result?.sets.some((set, index) => {
            const suggestion = proposed.sets[index];
            return suggestion && !isWorkoutSetDone(set, variant) && (set.kg !== suggestion.kg || set.reps !== suggestion.reps);
          });
          return <section className={'panel flow' + (done && compact ? ' workout-complete' : '')} id={'workout-' + position.id} key={position.id}>
            <div className="section-heading workout-exercise-header">
              <div><h2>{position.name}</h2>
                <p className="muted">{compact ? variant ? variantDisplayName(position, variant) : 'Pominięto' : `${workoutPlannedSetCount(position)} serii · ${position.reps} powt. · przerwa ${position.rest || '—'}`}</p>
              </div>
              {result === null ? <button className="button secondary" type="button" onClick={() => setResult(position.id, createWorkoutResult(position, history))}>Wznów pozycję</button>
                : done ? <button className="button secondary" type="button" aria-expanded={!compact} onClick={() => setExpanded(compact ? position.id : undefined)}>
                  {compact ? <ChevronDown size={16} /> : <ChevronUp size={16} />}{compact ? 'Rozwiń' : 'Zwiń'}</button>
                : <button className="button secondary" type="button" onClick={() => {
                  if (!confirmedSets(position).length || window.confirm('Pominięcie usunie potwierdzone serie tego ćwiczenia.')) setResult(position.id, null);
                }}>Pomiń</button>}
            </div>
            {done && compact && <p className="workout-result-text"><Check size={16} /> {confirmedSets(position).length} serii · {summary(confirmedSets(position))}</p>}
            {!compact && result && <>
              <label className="field">Wariant<select value={result.variantId} onChange={event => {
                const next = position.variants.find(item => item.id === event.target.value);
                if (next && next.id !== result.variantId) switchVariant(position, next);
              }}>{!variant && <option value="">Wybierz wariant</option>}{position.variants.filter(item => item.status === 'active' || item.id === result.variantId).map(item =>
                <option key={item.id} value={item.id}>{variantDisplayName(position, item)}</option>)}</select></label>
              {changeWorkoutVariant && <div className="row">
                <button className="plain" type="button" onClick={() => setVariantEditor({ id: position.id })}>Nowy wariant</button>
                {variant && <button className="plain" type="button" onClick={() => {
                  setMessage('');
                  setVariantEditor({ id: position.id, original: data.tracker.positions.find(item => item.id === position.id)?.variants.find(item => item.id === variant.id) ?? variant });
                }}>Edytuj wariant</button>}
              </div>}
              {variantEditor?.id === position.id && <VariantForm key={variantEditor.original?.id ?? 'new'}
                variant={variantEditor.original ?? variant}
                position={position} editing={!!variantEditor.original}
                cancel={() => setVariantEditor(undefined)} save={item => saveVariant(position, item, variantEditor.original)} />}
              {variant && <>
                <div className="workout-suggestion flow"><strong>Propozycja na dziś</strong><p>{proposed.text}</p>
                  {proposed.last && <p className="muted">Poprzednio{proposed.last.date ? ` (${dateLabel(proposed.last.date)})` : ''}: {summary(proposed.last.sets)}</p>}
                  {proposed.last && <button className="button secondary" type="button" disabled={!canApplySuggestion} onClick={() => setResult(position.id, {
                    ...result, sets: result.sets.map((set, index) => isWorkoutSetDone(set, variant) ? set : proposed.sets[index] ?? set),
                  })}>Wstaw propozycję do niepotwierdzonych serii</button>}
                  <Link to={'/progres/' + encodeURIComponent(variant.id)} state={{ workoutId: workout.id }}>Zobacz progres</Link>
                </div>
                <WorkoutText key={'settings-' + variant.id} label="Ustawienia" value={result.settings} change={settings => setResult(position.id, { ...result, settings })} />
                {(variant.technique || position.technique) && <p className="muted">{variant.technique || position.technique}</p>}
                <WorkoutSets key={variant.id} sets={result.sets} variant={variant} stepKg={proposed.stepKg} change={sets => {
                  if (sets.every(set => isWorkoutSetDone(set, variant))) setExpanded(undefined);
                  setResult(position.id, { ...result, sets });
                }} />
                <WorkoutText key={'notes-' + variant.id} label="Uwagi do ćwiczenia" value={result.notes} multiline change={notes => setResult(position.id, { ...result, notes })} />
              </>}
            </>}
          </section>;
        })}
        {message && <p className="status error" role="alert">{message}</p>}
        <button className="button primary" type="button" onClick={review}>Podsumowanie treningu</button>
      </div>
    </div>}
  </>;
}
