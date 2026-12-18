import { describe, expect, it } from 'vitest';
import type { HistoryEntry, Position, SetResult, Variant, Workout } from './tracker';
import { createWorkoutResult, currentWorkoutPositions, isWorkoutSetDone, isWorkoutSetReady, suggestWorkout, variantDisplayName, workoutPlannedSetCount } from './workoutPlan';

function makeVariant(overrides: Partial<Variant> = {}): Variant {
  return {
    id: 'variant-a', positionId: 'position-a', label: 'A', name: 'Wiosłowanie', status: 'active',
    equipment: 'Sztanga', settings: 'Ustawienie wariantu', technique: '', loadType: 'kg', increment: null,
    ...overrides,
  };
}

function makePosition(variant = makeVariant(), overrides: Partial<Position> = {}): Position {
  return {
    id: 'position-a', day: 'Upper', weekday: 'Poniedziałek', order: 1, name: 'Wiosłowanie', muscle: 'Plecy', goal: '',
    sets: 3, reps: '8–12', rest: '90 s', technique: '', archived: false, variants: [variant],
    ...overrides,
  };
}

function makeHistory(overrides: Partial<HistoryEntry> = {}): HistoryEntry {
  return {
    number: 1, date: '2026-10-01', sessionId: 'session-a', mode: 'Plan', day: 'Upper', variantId: 'variant-a',
    result: '', loadType: 'kg', sets: [8, 8, 8].map(reps => ({ kg: 30, reps, rir: 2 })),
    settings: 'Ustawienie z sesji', notes: '', status: 'OK',
    ...overrides,
  };
}

describe('workout plan suggestions', () => {
  it('shows variants without imported letters and distinguishes identical names', () => {
    const variants = [makeVariant({ name: 'Wariant A', label: '', settings: '' }),
      makeVariant({ id: 'variant-b', name: 'Wariant B', label: 'Wariant B — na ławce' }),
      makeVariant({ id: 'variant-c', name: 'C · Wiosłowanie hantlami', label: 'Wariant C' })];
    const position = makePosition(variants[0], { variants });
    expect(variants.map(variant => variantDisplayName(position, variant))).toEqual([
      'Wiosłowanie', 'Wiosłowanie · na ławce', 'Wiosłowanie hantlami',
    ]);
    expect(variantDisplayName(position, makeVariant({ name: 'T-Bar Row' }))).toBe('T-Bar Row');
  });

  it('uses the last confirmed sheet result, including fractional reps, and starts on the last used active variant', () => {
    const alternative = makeVariant({ id: 'variant-b', label: 'B' });
    const position = makePosition(makeVariant(), { variants: [makeVariant(), alternative] });
    const baseline = makeHistory({ date: null, status: 'Ostatni znany wynik; dokładna data nieustalona' });
    const older = makeHistory({ date: '2026-10-10', status: 'Data potwierdzona' });
    const latest = makeHistory({ number: 3, date: '2026-10-20', variantId: alternative.id, status: 'Potwierdzony',
      sets: [10, 10, 8.5].map(reps => ({ kg: 22.5, reps, rir: null })) });
    const newerFreestyle = makeHistory({ number: 4, date: '2026-10-21', mode: 'Freestyle' });
    const history = [newerFreestyle, older, baseline, latest];

    expect(suggestWorkout([baseline], position).last).toBe(baseline);
    expect(suggestWorkout(history, position).last).toBe(older);
    expect(suggestWorkout(history, position, alternative).last).toBe(latest);
    const draft = createWorkoutResult(position, history);
    expect(draft.variantId).toBe(alternative.id);
    expect(draft.sets.map(set => [set.kg, set.reps])).toEqual([[22.5, 11], [22.5, 11], [22.5, 9]]);
  });

  it('offers live variants in an open workout while keeping its selected variant and series', () => {
    const position = makePosition();
    const variant = position.variants[0];
    const result = createWorkoutResult(position, [makeHistory()]);
    result.sets[0].done = true;
    const workout: Workout = { id: 'open', date: '2026-10-20', day: 'Upper', positions: [position], results: { [position.id]: result } };
    const added = makeVariant({ id: 'variant-b', label: 'B' });
    const [updated] = currentWorkoutPositions(workout, [{ ...position, variants: [{ ...variant, name: 'Nowa nazwa' }, added] }]);
    expect(updated.variants).toEqual([{ ...variant, name: 'Nowa nazwa' }, added]);
    expect(workout.results[position.id]).toMatchObject({ variantId: variant.id, sets: [{ done: true }, { done: false }, { done: false }] });
    const [removed] = currentWorkoutPositions(workout, [{ ...position, variants: [added] }]);
    expect(removed.variants).toEqual([added, { ...variant, status: 'archived' }]);
  });

  it('prefills the planned count from the low rep bound and leaves kg blank for a new weighted variant', () => {
    const position = makePosition(makeVariant({ increment: null }));
    const suggestion = suggestWorkout([], position);

    expect(suggestion).toMatchObject({ last: undefined, stepKg: 2.5 });
    expect(suggestion.sets).toEqual([
      { kg: null, reps: 8, rir: null, done: false },
      { kg: null, reps: 8, rir: null, done: false },
      { kg: null, reps: 8, rir: null, done: false },
    ]);
    expect(workoutPlannedSetCount(position)).toBe(3);
  });

  it('uses the latest valid history for the same variant and advances reps while preserving mixed loads', () => {
    const position = makePosition();
    const older = makeHistory({
      number: 1, date: '2026-10-01',
      sets: [7, 8, 9].map((reps, index) => ({ kg: [27.5, 30, 32.5][index], reps, rir: 2 })),
    });
    const latest = makeHistory({
      number: 2, date: '2026-10-08', settings: 'Ustawienie ostatniej sesji',
      sets: [8, 9, 10].map((reps, index) => ({ kg: [27.5, 30, 32.5][index], reps, rir: 2 })),
    });

    const suggestion = suggestWorkout([latest, older], position);

    expect(suggestion.last).toBe(latest);
    expect(suggestion.sets).toEqual([
      { kg: 27.5, reps: 10, rir: null, done: false },
      { kg: 30, reps: 11, rir: null, done: false },
      { kg: 32.5, reps: 12, rir: null, done: false },
    ]);
    expect(createWorkoutResult(position, [older, latest]).settings).toBe('Ustawienie ostatniej sesji');
  });

  it('uses the explicitly updated variant settings ahead of older history in a new session', () => {
    const updated = makeVariant({ settings: 'Podparcie 3', preferSettings: true });
    expect(createWorkoutResult(makePosition(updated), [makeHistory()]).settings).toBe('Podparcie 3');
    expect(createWorkoutResult(makePosition({ ...updated, settings: '' }), [makeHistory()]).settings).toBe('');
  });

  it('adds the configured increment to every load and resets reps only after all planned sets reach the ceiling', () => {
    const variant = makeVariant({ increment: 1.25 });
    const position = makePosition(variant);
    const almost = makeHistory({ sets: [12, 12, 11].map(reps => ({ kg: 30, reps, rir: 1 })) });
    const complete = makeHistory({ sets: [12, 12, 12].map((reps, index) => ({ kg: [30, 32.5, 35][index], reps, rir: 1 })) });

    expect(suggestWorkout([almost], position).sets.map(set => [set.kg, set.reps])).toEqual([[30, 12], [30, 12], [30, 12]]);
    expect(suggestWorkout([complete], position)).toMatchObject({
      stepKg: 1.25,
      sets: [
        { kg: 31.25, reps: 8, done: false },
        { kg: 33.75, reps: 8, done: false },
        { kg: 36.25, reps: 8, done: false },
      ],
    });
  });

  it('uses zero for new BW plus kg sets and never increases BW load', () => {
    const weightedBodyweight = makeVariant({ loadType: 'BW + kg' });
    const weightedPosition = makePosition(weightedBodyweight);
    expect(suggestWorkout([], weightedPosition).sets[0]).toMatchObject({ kg: 0, reps: 8 });

    const bodyweight = makeVariant({ loadType: 'BW', increment: 5 });
    const position = makePosition(bodyweight);
    const last = makeHistory({
      loadType: 'BW',
      sets: [12, 12, 12].map(reps => ({ kg: null, reps, rir: 1 })),
    });
    const suggestion = suggestWorkout([last], position);

    expect(suggestion.stepKg).toBe(5);
    expect(suggestion.sets).toEqual([null, null, null].map(() => ({ kg: null, reps: 12, rir: null, done: false })));
  });

  it('prefills valid same-variant history even when its set count differs, while ignoring invalid rows', () => {
    const position = makePosition();
    const valid = makeHistory({ number: 1, date: '2026-10-01' });
    const otherVariant = makeHistory({ number: 2, date: '2026-10-08', variantId: 'variant-b' });
    const wrongCount = makeHistory({ number: 3, date: '2026-10-09', sets: [{ kg: 40, reps: 12, rir: 1 }] });
    const wrongLoad = makeHistory({ number: 4, date: '2026-10-10', loadType: 'BW' });
    const invalid = makeHistory({ number: 5, date: '2026-10-11', sets: [12, 12, 0].map(reps => ({ kg: 40, reps, rir: 1 })) });
    const freestyle = makeHistory({ number: 6, date: '2026-10-12', mode: 'Freestyle' });

    const suggestion = suggestWorkout([valid, otherVariant, wrongCount, wrongLoad, invalid, freestyle], position);
    expect(suggestion.last).toBe(wrongCount);
    expect(suggestion.sets).toEqual([
      { kg: 40, reps: 12, rir: null, done: false },
      { kg: 40, reps: 12, rir: null, done: false },
      { kg: 40, reps: 12, rir: null, done: false },
    ]);
  });

  it('falls back to variant settings when no valid matching history remains', () => {
    const variant = makeVariant({ settings: 'Ustawienie wariantu' });
    const position = makePosition(variant);
    const invalid = makeHistory({ sets: [{ kg: null, reps: 12, rir: 1 }] });

    expect(createWorkoutResult(position, [invalid])).toMatchObject({ variantId: 'variant-a', settings: 'Ustawienie wariantu' });
  });

  it('treats valid legacy sets as done and proposed sets as ready but not done', () => {
    const variant = makeVariant();
    const legacy: SetResult = { kg: 30, reps: 8, rir: 99 };
    const proposed: SetResult = { kg: 30, reps: 8, rir: null, done: false };

    expect(isWorkoutSetReady(legacy, variant)).toBe(true);
    expect(isWorkoutSetDone(legacy, variant)).toBe(true);
    expect(isWorkoutSetReady(proposed, variant)).toBe(true);
    expect(isWorkoutSetDone(proposed, variant)).toBe(false);
    expect(isWorkoutSetReady({ ...legacy, kg: null }, variant)).toBe(false);
  });

  it('leaves reps and load blank when the target range cannot be parsed, while reusing known loads', () => {
    const variant = makeVariant({ loadType: 'BW + kg' });
    const position = makePosition(variant, { reps: 'AMRAP' });
    const last = makeHistory({
      loadType: 'BW + kg',
      sets: [5, 7.5].map(kg => ({ kg, reps: 12, rir: 2 })),
    });

    expect(suggestWorkout([], position).sets).toEqual([
      { kg: null, reps: 0, rir: null, done: false },
      { kg: null, reps: 0, rir: null, done: false },
      { kg: null, reps: 0, rir: null, done: false },
    ]);
    expect(suggestWorkout([last], position).sets).toEqual([
      { kg: 5, reps: 0, rir: null, done: false },
      { kg: 7.5, reps: 0, rir: null, done: false },
      { kg: 7.5, reps: 0, rir: null, done: false },
    ]);
  });

  it('does not auto-select an archived variant but accepts one passed explicitly', () => {
    const archived = makeVariant({ status: 'archived' });
    const position = makePosition(archived);

    expect(createWorkoutResult(position, []).variantId).toBe('');
    expect(createWorkoutResult(position, [], archived).variantId).toBe('variant-a');
  });

  it('caps the planned set count at four and handles a single rep target', () => {
    const position = makePosition(makeVariant(), { sets: 7, reps: '10' });

    expect(workoutPlannedSetCount(position)).toBe(4);
    expect(suggestWorkout([], position).sets).toHaveLength(4);
    expect(suggestWorkout([], position).sets.every(set => set.reps === 10)).toBe(true);
  });
});
