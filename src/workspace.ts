import { applyDiary, type Diary, type DiaryOperation } from './diary';
import { demoBook, demoDiary, demoTracker } from './demo';
import { macroKeys, type Ingredient, type Macro } from './nutrition';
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

export type PendingPayload = { role: 'diary'; operations: DiaryOperation[]; recipe?: Recipe } | { role: 'tracker'; operation: TrackerOperation };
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

function canonical(value: unknown): string {
  return JSON.stringify(value, (_field, item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    return Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
  });
}
export const cloudEqual = (a: unknown, b: unknown) => canonical(a) === canonical(b);

const validMacro = (macro: Macro, allowUnknown = false) => macroKeys.every(key => {
  const value = macro?.[key];
  return value === null ? allowUnknown : typeof value === 'number' && Number.isFinite(value) && value >= 0;
});

export function addBookProduct(book: Book, product: Ingredient): Book {
  validateProduct(product);
  const existing = book.products.find(item => item.id === product.id);
  if (existing) {
    if (cloudEqual(existing, product)) return book;
    throw new Error('Identyfikator składnika jest już używany.');
  }
  return { ...book, products: [...book.products, structuredClone(product)] };
}

function validateProduct(product: Ingredient, expected?: Ingredient): void {
  if (!product || !product.id?.trim() || !product.name?.trim() || !product.basisUnit?.trim() ||
      typeof product.basisAmount !== 'number' || !Number.isFinite(product.basisAmount) || product.basisAmount <= 0 ||
      !macroKeys.every(key => {
        const value = product.macro?.[key];
        return value === null ? expected?.macro?.[key] === null : typeof value === 'number' && Number.isFinite(value) && value >= 0;
      })) {
    throw new Error('Podaj nazwę składnika, jednostkę, dodatnią podstawę i poprawne wartości odżywcze.');
  }
}

export function updateBookProduct(book: Book, expected: Ingredient, next: Ingredient): Book {
  if (!expected?.id?.trim() || !next?.id?.trim() || expected.id !== next.id) {
    throw new Error('Nie można zmienić identyfikatora składnika.');
  }
  validateProduct(next, expected);
  const index = book.products.findIndex(item => item.id === expected.id);
  const current = book.products[index];
  if (!current) throw new Error('Składnik nie istnieje w katalogu.');
  if (cloudEqual(current, next)) return book;
  if (!cloudEqual(current, expected)) {
    throw new Error('Składnik zmienił się na innym ekranie. Otwórz aktualny składnik i spróbuj ponownie.');
  }
  return { ...book, products: book.products.map((item, itemIndex) => itemIndex === index ? structuredClone(next) : item) };
}

function addCookedRecipe(book: Book, recipe: Recipe): Book {
  if (!recipe || !recipe.id?.trim() || !recipe.name?.trim() || recipe.batch !== 1 || !validMacro(recipe.macro, true) ||
      !Array.isArray(recipe.ingredients) || !recipe.ingredients.length || recipe.ingredients.some(item => !item?.id?.trim() || !item.name?.trim() || !validMacro(item.macro, true))) {
    throw new Error('Przepis zawiera niepoprawne dane.');
  }
  const existing = book.recipes.find(item => item.id === recipe.id);
  if (existing) {
    if (cloudEqual(existing, recipe)) return book;
    throw new Error('Identyfikator przepisu jest już używany.');
  }
  return { ...book, recipes: [...book.recipes, structuredClone(recipe)] };
}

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
  addProduct?: (product: Ingredient) => Promise<boolean>;
  editProduct?: (expected: Ingredient, next: Ingredient) => Promise<boolean>;
  editRecipe?: (expected: Recipe, ingredients: RecipeIngredient[], finalGrams?: number | null) => Promise<boolean>;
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
  if (payload.role === 'diary') {
    if (payload.recipe && !payload.operations.some(operation => operation.kind === 'meal' && operation.next?.recipeId === payload.recipe?.id)) {
      throw new Error('Przepis musi być powiązany z zapisywanym posiłkiem.');
    }
    return { diary: applyDiary(state.diary, payload.operations), ...(payload.recipe ? { book: addCookedRecipe(state.book, payload.recipe) } : {}) };
  }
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
