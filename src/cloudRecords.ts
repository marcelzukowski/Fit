import type { Diary } from './diary';
import { recoverMealMacro } from './nutrition';
import { applyRecipeIngredients } from './recipeEdit';
import type { Book, Recipe, RecipeIngredient } from './recipes';
import { isPlan, type Tracker } from './tracker';
import { applyDemo, makeWorkspace, type PendingPayload, type Workspace, type WorkoutVariantChange } from './workspace';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type CloudData = Pick<Workspace, 'book' | 'diary' | 'tracker' | 'workout' | 'favorites' | 'shopping' | 'drafts' | 'keepAwake'>;
type Kind = 'product' | 'recipe' | 'book-meta' | 'meal' | 'template' | 'goal' | 'position' | 'history' | 'weight' |
  'tracker-meta' | 'workout' | 'favorite' | 'shopping-selected' | 'shopping-checked' | 'draft' | 'preferences';
export type CloudRecord = { kind: Kind; id: string; value: Json };
export type RecordChange = { kind: Kind; id: string; value: Json } | { kind: Kind; id: string; remove: true };
export type RecordEdit = { change: RecordChange; previous?: Json };
export type CloudSnapshot = { revision: number; updated_at: string | null; records: CloudRecord[] };

const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Json;
const key = (record: { kind: Kind; id: string }) => JSON.stringify([record.kind, record.id]);

function canonical(value: unknown): string {
  return JSON.stringify(value, (_field, item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    return Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
  });
}
export const cloudEqual = (a: unknown, b: unknown) => canonical(a) === canonical(b);

export function updateWorkoutVariant(current: Pick<Workspace, 'tracker' | 'workout'>, change: WorkoutVariantChange) {
  const { expectedWorkout, workout, expectedPosition, variant } = change;
  const position = current.tracker.positions.find(item => item.id === expectedPosition.id);
  if (!position || !cloudEqual(position, expectedPosition) || !cloudEqual(current.workout, expectedWorkout)) {
    throw new Error('Trening lub plan zmienił się na innym ekranie. Otwórz aktualne dane.');
  }
  if (!variant.name.trim() || variant.positionId !== position.id || workout.id !== expectedWorkout.id) {
    throw new Error('Nie można zapisać wariantu dla tej pozycji.');
  }
  const variants = position.variants.some(item => item.id === variant.id)
    ? position.variants.map(item => item.id === variant.id ? variant : item)
    : [...position.variants, variant];
  return { workout, tracker: { ...current.tracker, positions: current.tracker.positions.map(item =>
    item.id === position.id ? { ...position, variants } : item) } };
}

export function updateBookRecipe(book: Book, expected: Recipe, ingredients: RecipeIngredient[]): Book {
  const current = book.recipes.find(recipe => recipe.id === expected.id);
  if (!current || !cloudEqual(current, expected)) {
    throw new Error('Przepis zmienił się na innym urządzeniu. Wróć do szczegółów i otwórz aktualny przepis.');
  }
  const updated = applyRecipeIngredients(current, ingredients);
  return updated === current ? book : { ...book, recipes: book.recipes.map(recipe => recipe === current ? updated : recipe) };
}

export function cloudData(workspace: Workspace): CloudData {
  const { book, diary, tracker, workout, favorites, shopping, drafts, keepAwake } = workspace;
  return { book, diary, tracker, workout, favorites, shopping, drafts, keepAwake };
}

export function encodeCloud(data: CloudData): CloudRecord[] {
  const records = new Map<string, CloudRecord>();
  const put = (kind: Kind, id: string, value: unknown) => {
    const record = { kind, id, value: json(value) };
    if (records.has(key(record))) throw new Error('Dane Fit zawierają powtórzony identyfikator.');
    records.set(key(record), record);
  };
  data.book.products.forEach((value, index) => put('product', value.id || `missing:${index}`, { index, value }));
  data.book.recipes.forEach((value, index) => put('recipe', value.id, { index, value }));
  if (data.book.warnings.length || data.book.invalidRecipeIds?.length) {
    put('book-meta', 'current', { warnings: data.book.warnings, invalidRecipeIds: data.book.invalidRecipeIds });
  }
  data.diary.meals.forEach(value => put('meal', value.id, value));
  data.diary.templates.forEach(value => put('template', value.id, value));
  data.diary.goals.forEach(value => put('goal', value.date, value));
  data.tracker.positions.forEach(value => put('position', value.id, value));
  data.tracker.history.forEach(value => put('history', String(value.number), value));
  data.tracker.weights.forEach(value => put('weight', value.date, value));
  if (data.tracker.warnings.length) put('tracker-meta', 'current', data.tracker.warnings);
  if (data.workout) put('workout', 'current', data.workout);
  data.favorites.forEach(id => put('favorite', id, true));
  Object.entries(data.shopping.selected).forEach(([id, value]) => put('shopping-selected', id, value));
  data.shopping.checked.forEach(id => put('shopping-checked', id, true));
  Object.entries(data.drafts).forEach(([id, value]) => { if (value !== undefined) put('draft', id, value); });
  if (!data.keepAwake) put('preferences', 'current', { keepAwake: false });
  return [...records.values()];
}

type Ordered<T> = { index: number; value: T };
export function decodeCloud(records: CloudRecord[]): CloudData {
  const groups = new Map<Kind, CloudRecord[]>();
  for (const record of records) {
    const group = groups.get(record.kind);
    if (group) group.push(record); else groups.set(record.kind, [record]);
  }
  const group = (kind: Kind) => groups.get(kind) ?? [];
  const values = <T>(kind: Kind) => group(kind).map(record => record.value as T);
  const first = <T>(kind: Kind) => values<T>(kind)[0];
  const ordered = <T>(kind: Kind) => values<Ordered<T>>(kind).sort((a, b) => a.index - b.index).map(row => row.value);
  const fields = <T>(kind: Kind) => Object.fromEntries(group(kind).map(row => [row.id, row.value as T]));
  const bookMeta = first<Pick<Book, 'warnings' | 'invalidRecipeIds'>>('book-meta');
  return {
    book: { products: ordered<Book['products'][number]>('product'), recipes: ordered<Book['recipes'][number]>('recipe'),
      ...(bookMeta ?? { warnings: [] }) },
    diary: { meals: values<Diary['meals'][number]>('meal').map(recoverMealMacro), templates: values<Diary['templates'][number]>('template'),
      goals: values<Diary['goals'][number]>('goal').sort((a, b) => a.date.localeCompare(b.date)) },
    tracker: { positions: values<Tracker['positions'][number]>('position').sort((a, b) => a.day.localeCompare(b.day) || a.order - b.order),
      history: values<Tracker['history'][number]>('history').sort((a, b) => a.number - b.number),
      weights: values<Tracker['weights'][number]>('weight').sort((a, b) => a.date.localeCompare(b.date)),
      warnings: first<string[]>('tracker-meta') ?? [] },
    workout: first<CloudData['workout']>('workout'),
    favorites: group('favorite').map(row => row.id),
    shopping: { selected: fields<number>('shopping-selected'), checked: group('shopping-checked').map(row => row.id) },
    drafts: fields<unknown>('draft'), keepAwake: first<{ keepAwake: boolean }>('preferences')?.keepAwake ?? true,
  };
}

export function diffCloud(records: CloudRecord[], before: CloudData, after: CloudData): RecordEdit[] {
  const previous = new Map(encodeCloud(before).map(record => [key(record), record]));
  const stored = new Map(records.map(record => [key(record), record.value]));
  const edits: RecordEdit[] = [];
  for (const record of encodeCloud(after)) {
    const recordKey = key(record);
    const old = previous.get(recordKey);
    previous.delete(recordKey);
    if (old && cloudEqual(old.value, record.value)) continue;
    const persisted = stored.get(recordKey);
    let change = record;
    if ((record.kind === 'recipe' || record.kind === 'product') && old && persisted) {
      const next = record.value as Ordered<Json>;
      if ((old.value as Ordered<Json>).index === next.index) {
        change = { ...record, value: { ...next, index: (persisted as Ordered<Json>).index } };
      }
    }
    edits.push({ change, previous: persisted });
  }
  for (const record of previous.values()) edits.push({ change: { kind: record.kind, id: record.id, remove: true }, previous: stored.get(key(record)) });
  return edits;
}

export function applyCloudRecords(records: CloudRecord[], changes: RecordChange[]) {
  const result = new Map(records.map(row => [key(row), row]));
  for (const change of changes) {
    if ('remove' in change) result.delete(key(change));
    else result.set(key(change), change);
  }
  return [...result.values()];
}

export function rebaseCloud(records: CloudRecord[], edits: RecordEdit[]): RecordChange[] | null {
  const remote = new Map(records.map(row => [key(row), row.value]));
  const changes: RecordChange[] = [];
  for (const { change, previous } of edits) {
    const value = remote.get(key(change));
    const next = 'remove' in change ? undefined : change.value;
    if (cloudEqual(value, next)) continue;
    if (!cloudEqual(value, previous)) return null;
    changes.push(change);
  }
  return changes;
}

const requireExpected = (current: unknown, expected: unknown, next: unknown) => {
  if (!cloudEqual(current, expected) && !cloudEqual(current, next)) throw new Error('Ten wpis zmienił się na innym urządzeniu. Otwórz aktualne dane przed ponownym zapisem.');
};

export function applyCloudOperation(data: CloudData, payload: PendingPayload): CloudData {
  if (payload.role === 'diary') {
    for (const op of payload.operations) {
      const current = op.kind === 'meal' ? data.diary.meals.find(item => item.id === op.id) :
        op.kind === 'template' ? data.diary.templates.find(item => item.id === op.id) : data.diary.goals.find(item => item.date === op.id);
      const expected = op.kind === 'meal' && op.expected ? recoverMealMacro(op.expected) : op.expected;
      requireExpected(current ?? null, expected, op.next);
    }
  } else {
    const op = payload.operation;
    if (op.kind === 'weight') {
      if (op.expected !== undefined) requireExpected(data.tracker.weights.find(item => item.date === op.weight.date) ?? null, op.expected, op.weight);
    } else if (op.kind === 'plan') {
      requireExpected(data.tracker.positions.find(item => item.id === op.position.id) ?? null, op.expected, op.position);
    } else if (op.kind === 'history') {
      requireExpected(data.tracker.history.find(item => item.number === op.entry.number) ?? null, op.expected, op.entry);
    } else {
      if (data.tracker.history.some(item => item.sessionId === op.workout.id && isPlan(item.mode))) return data;
      if (!cloudEqual(data.workout, op.workout)) throw new Error('Stan treningu zmienił się na innym urządzeniu. Sprawdź serie przed zakończeniem.');
    }
  }
  const next = { ...data, ...applyDemo({ ...makeWorkspace('cloud'), ...data }, payload) };
  if (payload.role === 'tracker' && payload.operation.kind === 'workout') next.workout = undefined;
  return next;
}
