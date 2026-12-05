import { applyDiary, type Diary, type DiaryOperation } from './diary';
import { demoBook, demoDiary, demoTracker } from './demo';
import type { Book, Recipe, RecipeIngredient } from './recipes';
import type { Settings } from './sheets';
import { isPlan, type Position, type Tracker, type TrackerOperation, type Variant, type Workout } from './tracker';

export type WorkoutVariantChange = { expectedWorkout: Workout; workout: Workout; expectedPosition: Position; variant: Variant };

export type CloudControls = {
  signedIn: boolean;
  hasSession: boolean;
  live: boolean;
  canImport: boolean;
  pendingCount: number;
  conflicted: boolean;
  initializing: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  importBackup: () => Promise<void>;
  exportData: () => Promise<void>;
  discardConflict: () => Promise<void>;
};

export type PendingPayload = { role: 'diary'; operations: DiaryOperation[] } | { role: 'tracker'; operation: TrackerOperation };
export type Pending = PendingPayload & { id: string; createdAt: string };
export type Shopping = { selected: Record<string, number>; checked: string[] };
export type Workspace = {
  mode: 'demo' | 'google' | 'cloud';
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
export type Status = { kind: 'busy' | 'ok' | 'error' | 'info'; text: string };
const emptyData = { book: { products: [], recipes: [], warnings: [] }, diary: { meals: [], templates: [], goals: [] }, tracker: { history: [], positions: [], weights: [], warnings: [] } };
export const makeWorkspace = (mode: Workspace['mode']): Workspace => ({
  mode, settings: { clientId: import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '', book: '', diary: '', tracker: '' },
  ...(mode === 'demo' ? { book: demoBook, diary: demoDiary, tracker: demoTracker } : emptyData),
  shopping: { selected: {}, checked: [] }, pending: [], favorites: [], drafts: {}, keepAwake: true,
});
export const message = (error: unknown) => error instanceof Error ? error.message : 'Nieznany błąd.';
export type Fit = {
  cloud?: CloudControls;
  data: Workspace;
  ready: boolean;
  online: boolean;
  authorization: 'none' | 'read' | 'write';
  identityReady: boolean;
  identityError: string;
  status: Status | null;
  prepareIdentity: () => void;
  useMode: (mode: Workspace['mode']) => Promise<void>;
  update: (patch: Partial<Workspace>, expected?: Pick<Workspace, 'workout'>) => Promise<void>;
  editRecipe?: (expected: Recipe, ingredients: RecipeIngredient[]) => Promise<boolean>;
  changeWorkoutVariant?: (change: WorkoutVariantChange) => Promise<boolean>;
  draft: (key: string, value: unknown) => Promise<void>;
  connect: (draft: Settings, writable: boolean) => Promise<void>;
  refresh: (bookOnly?: boolean) => Promise<void>;
  submit: (payload: PendingPayload) => Promise<boolean>;
  send: (id: string) => Promise<boolean>;
  discard: (id: string) => Promise<void>;
  clear: () => Promise<void>;
};
export function applyDemo(state: Workspace, payload: PendingPayload): Partial<Workspace> {
  if (payload.role === 'diary') return { diary: applyDiary(state.diary, payload.operations) };
  const op = payload.operation;
  const tracker = structuredClone(state.tracker);
  if (op.kind === 'weight') {
    tracker.weights = [...tracker.weights.filter(item => item.date !== op.weight.date), op.weight];
  } else if (op.kind === 'plan') {
    tracker.positions = [...tracker.positions.filter(item => item.id !== op.position.id), op.position];
  } else if (op.kind === 'history') {
    const existing = tracker.history.find(item => item.number === op.entry.number);
    if (!existing || !isPlan(existing.mode)) throw new Error('Zmieniaj tylko zapisane sesje planu.');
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
      if (!result.sets.length || result.sets.length > 4 || result.sets.some(set => set.done === false)) {
        throw new Error('Potwierdź wszystkie serie przed zapisem.');
      }
      const sets = result.sets.map(({ kg, reps, rir, note }) => ({ kg, reps, rir, ...(note ? { note } : {}) }));
      tracker.history.push({ number: ++number, date: w.date, sessionId: w.id, mode: 'Plan', day: w.day, variantId: variant.id,
        result: result.sets.map(set => (set.kg == null ? variant.loadType : set.kg + ' kg') + ' × ' + set.reps).join(' / '),
        loadType: variant.loadType, sets, settings: result.settings, notes: result.notes, status: 'OK' });
      const current = tracker.positions.find(item => item.id === pos.id);
      if (current && !current.variants.some(item => item.id === variant.id)) current.variants.push(variant);
    }
    if (!tracker.history.some(item => item.sessionId === w.id)) throw new Error('Wymagane jest jedno wykonane ćwiczenie.');
  }
  return { tracker };
}
