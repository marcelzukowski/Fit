import { isPlan, type HistoryEntry, type Position, type SetResult, type Variant, type Workout } from './tracker';

export type WorkoutResult = NonNullable<Workout['results'][string]>;
export type WorkoutSuggestion = { sets: SetResult[]; text: string; last: HistoryEntry | undefined; stepKg: number };

export function withoutVariantLetter(value: string) {
  return value.trim().replace(/^(?:wariant\s+[a-z]\b\s*[·—–:,-]?|[a-z](?:$|\s+[·—–:,-]|[·—–:,]))\s*/i, '');
}

export function variantDisplayName(position: Position, variant: Variant) {
  const nameOf = (item: Variant) => withoutVariantLetter(item.name) || position.name;
  const name = nameOf(variant);
  const peers = position.variants.filter(item => nameOf(item) === name);
  if (peers.length < 2) return name;
  const descriptionOf = (item: Variant) => withoutVariantLetter(item.label) || item.settings.replace(/^\s*[-–—]\s*$/, '').trim();
  const description = descriptionOf(variant);
  const sameDescription = peers.filter(item => descriptionOf(item) === description);
  const index = sameDescription.findIndex(item => item.id === variant.id);
  const detail = sameDescription.length < 2 || index < 0 ? description : [description, `opcja ${index + 1}`].filter(Boolean).join(', ');
  return detail ? name + ' · ' + detail : name;
}

const DEFAULT_STEP_KG = 2.5;
const MAX_SET_COUNT = 4;

function resolveVariant(position: Position, variant?: Variant): Variant | undefined {
  if (variant?.positionId === position.id) return variant;
  return position.variants.find(item => item.status === 'active');
}

function repRange(value: string): { low: number; high: number } | undefined {
  const match = value.trim().match(/^(\d+)\s*(?:(?:-|–|—|to|do)\s*(\d+))?$/i);
  if (!match) return undefined;
  const first = Number(match[1]), second = match[2] == null ? first : Number(match[2]);
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(second) || first < 1 || second < first) return undefined;
  return { low: first, high: second };
}

export function workoutPlannedSetCount(position: Position): number {
  return Number.isFinite(position.sets) ? Math.max(0, Math.min(MAX_SET_COUNT, Math.trunc(position.sets))) : 0;
}

export function isWorkoutSetReady(set: SetResult, variant: Variant): boolean {
  const validLoad = variant.loadType === 'BW'
    ? set.kg == null
    : set.kg != null && Number.isFinite(set.kg) && set.kg >= 0;
  return Number.isInteger(set.reps) && set.reps > 0 && validLoad;
}

export function isWorkoutSetDone(set: SetResult, variant: Variant): boolean {
  return isWorkoutSetReady(set, variant) && set.done !== false;
}

function validHistoryEntry(entry: HistoryEntry, variant: Variant): boolean {
  const status = entry.status.trim().toLocaleLowerCase('pl-PL');
  return isPlan(entry.mode) && entry.variantId === variant.id && entry.loadType === variant.loadType &&
    (!status || ['ok', 'potwierdzony', 'data potwierdzona', 'ostatni znany wynik; dokładna data nieustalona'].includes(status)) &&
    entry.sets.length > 0 && entry.sets.length <= MAX_SET_COUNT && entry.sets.every(set =>
      set.done !== false && Number.isFinite(set.reps) && set.reps > 0 && (variant.loadType === 'BW'
        ? set.kg == null || set.kg === 0 : set.kg != null && Number.isFinite(set.kg) && set.kg >= 0));
}

const byHistoryDate = (a: HistoryEntry, b: HistoryEntry) => (a.date ?? '').localeCompare(b.date ?? '') || a.number - b.number;

function orderedHistory(history: HistoryEntry[], variant: Variant | undefined): HistoryEntry[] {
  if (!variant || !variant.id) return [];
  return history.filter(entry => validHistoryEntry(entry, variant)).sort(byHistoryDate);
}

const formatKg = (kg: number) => Math.round(kg * 100) / 100;
const totalReps = (entry: HistoryEntry) => entry.sets.reduce((sum, set) => sum + set.reps, 0);
const sameLoads = (a: HistoryEntry, b: HistoryEntry) => a.sets.every((set, index) => set.kg === b.sets[index]?.kg);

// Filter history by the target workout date at the call site when current or future rows are present.
export function suggestWorkout(history: HistoryEntry[], position: Position, variant?: Variant): WorkoutSuggestion {
  const selected = resolveVariant(position, variant);
  const range = repRange(position.reps);
  const setCount = workoutPlannedSetCount(position);
  const stepKg = selected?.increment != null && Number.isFinite(selected.increment) && selected.increment > 0
    ? selected.increment
    : DEFAULT_STEP_KG;
  const records = orderedHistory(history, selected);
  const last = records.at(-1);
  const loadType = selected?.loadType ?? 'kg';
  const fullHistory = records.filter(entry => entry.sets.length === setCount);
  const latestFull = fullHistory.at(-1);
  const previousComparable = latestFull && fullHistory.slice(0, -1).reverse().find(entry => sameLoads(entry, latestFull));
  const repIncrease = previousComparable && latestFull && last === latestFull && totalReps(latestFull) > totalReps(previousComparable) ? 2 : 1;
  const reachedCeiling = !!range && last === latestFull && !!latestFull && latestFull.sets.every(set => set.reps >= range.high);
  const increaseLoad = reachedCeiling && loadType !== 'BW';

  let sets: SetResult[];
  if (!range) {
    sets = Array.from({ length: setCount }, (_, index) => {
      const previous = last?.sets[index] ?? last?.sets.at(-1);
      return { kg: loadType === 'BW' ? null : previous?.kg ?? null, reps: 0, rir: null, done: false };
    });
  } else if (last) {
    sets = Array.from({ length: setCount }, (_, index) => {
      const previous = last.sets[index] ?? last.sets.at(-1)!;
      return {
        kg: loadType === 'BW' ? null : increaseLoad ? formatKg(previous.kg! + stepKg) : previous.kg,
        reps: increaseLoad ? range.low : Math.min(range.high, Math.max(range.low, Math.floor(previous.reps) + (reachedCeiling ? 0 : repIncrease))),
        rir: null,
        done: false,
      };
    });
  } else {
    sets = Array.from({ length: setCount }, () => ({
      kg: loadType === 'BW + kg' ? 0 : null,
      reps: range.low,
      rir: null,
      done: false,
    }));
  }

  const text = !range
    ? 'Uzupełnij zakres powtórzeń w planie, aby otrzymać podpowiedź.'
    : !last
      ? loadType === 'BW' ? `Zacznij od ${range.low} powtórzeń.` : `Ustal ciężar początkowy i zacznij od ${range.low} powtórzeń.`
    : increaseLoad
      ? `Wszystkie serie osiągnęły ${range.high} powtórzeń. Dodaj ${String(stepKg).replace('.', ',')} kg i wróć do ${range.low}.`
      : reachedCeiling
        ? `Utrzymaj po ${range.high} powtórzeń z ciężarem własnego ciała.`
        : `Spróbuj dodać ${repIncrease} ${repIncrease === 1 ? 'powtórzenie' : 'powtórzenia'} przy tym samym ciężarze, do ${range.high} w serii.`;

  return { sets, text, last, stepKg };
}

export function createWorkoutResult(position: Position, history: HistoryEntry[], variant?: Variant): WorkoutResult {
  const active = position.variants.filter(item => item.status === 'active');
  const latest = variant ? undefined : history.filter(entry => active.some(item => validHistoryEntry(entry, item))).sort(byHistoryDate).at(-1);
  const selected = resolveVariant(position, variant ?? active.find(item => item.id === latest?.variantId));
  const suggestion = suggestWorkout(history, position, selected);
  return {
    variantId: selected?.id ?? '',
    sets: suggestion.sets,
    settings: selected?.preferSettings ? selected.settings.trim() : suggestion.last?.settings.trim() || selected?.settings.trim() || '',
    notes: '',
  };
}

export function currentWorkoutPositions(workout: Workout, plan: Position[]): Position[] {
  return workout.positions.map(position => {
    const current = plan.find(item => item.id === position.id && !item.archived);
    if (!current) return position;
    const variants = current.variants.map(item => {
      const saved = position.variants.find(variant => variant.id === item.id);
      return saved ? { ...saved, name: item.name, label: item.label, status: item.status } : item;
    });
    const selected = position.variants.find(item => item.id === workout.results[position.id]?.variantId);
    if (selected && !variants.some(item => item.id === selected.id)) variants.push({ ...selected, status: 'archived' });
    return { ...position, variants };
  });
}
