import type { Goal, Ingredient, Macro, MealEntry, QuickMealTemplate, Snapshot } from './nutrition';
import { macroKeys, parseNumber } from './nutrition';
import type { Cell, Row, Tab } from './recipes';
import { text } from './recipes';
import { a1, type Sheets, valueCell } from './sheets';

export type Diary = { meals: MealEntry[]; templates: QuickMealTemplate[]; goals: Goal[] };
export type DiaryOperation =
  | { kind: 'meal'; id: string; expected: MealEntry | null; next: MealEntry | null }
  | { kind: 'template'; id: string; expected: QuickMealTemplate | null; next: QuickMealTemplate | null }
  | { kind: 'goal'; id: string; expected: Goal | null; next: Goal };
export const diaryHeaders = {
  Posiłki: 'entry_id,date,time,meal_type,source_type,recipe_id,template_id,meal_name,portions,kcal,protein_g,carbs_g,fat_g,modified,original_snapshot_json,ingredients_snapshot_json,created_at,updated_at',
  'Własne posiłki': 'template_id,name,portions,ingredients_snapshot_json,kcal,protein_g,carbs_g,fat_g,created_at,updated_at',
  Cele: 'date,kcal,protein_g,carbs_g,fat_g',
};
const roles = { meal: 'Posiłki', template: 'Własne posiłki', goal: 'Cele' } as const;
const cols = ['A:R', 'A:J', 'A:E'];
const kinds = ['meal', 'template', 'goal'] as const;
type Kind = typeof kinds[number];
type RecordValue = MealEntry | QuickMealTemplate | Goal;
type Table = { tab: Tab; rows: Row[] };
type DiaryRaw = Record<Kind, Table>;

const macros = (m: Macro) => macroKeys.map(key => m[key]);
const readMacros = (cells: Row, index: number): Macro => ({
  kcal: parseNumber(cells[index]), protein: parseNumber(cells[index + 1]),
  carbs: parseNumber(cells[index + 2]), fat: parseNumber(cells[index + 3]),
});
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

function ingredientList(value: unknown): value is Ingredient[] {
  return Array.isArray(value) && value.every(item => item && typeof item.id === 'string' && typeof item.name === 'string' &&
    typeof item.unit === 'string' && typeof item.basisUnit === 'string' &&
    [item.amount, item.basisAmount].every(number => number === null || (Number.isFinite(number) && number >= 0)) &&
    validMacro(item.macro));
}
const validMacro = (value: unknown): value is Macro => !!value && typeof value === 'object' &&
  macroKeys.every(key => {
    const number = (value as Macro)[key];
    return number === null || (typeof number === 'number' && Number.isFinite(number) && number >= 0);
  });

function ingredients(value: Cell): Ingredient[] {
  const decoded: unknown = JSON.parse(text(value));
  if (!ingredientList(decoded)) throw new Error('Dziennik zawiera niepoprawny zapis składników.');
  return decoded;
}

function original(value: Cell): Snapshot {
  const decoded = JSON.parse(text(value)) as Snapshot | null;
  if (!decoded || !ingredientList(decoded.ingredients) || !validMacro(decoded.macro)) throw new Error('Dziennik zawiera niepoprawny oryginalny snapshot.');
  return decoded;
}

function decode(kind: Kind, row: Row): RecordValue {
  const id = text(row[0]);
  if (kind === 'goal') {
    const macro = readMacros(row, 1);
    if (!validDate(id) || !validMacro(macro) || macros(macro).some(value => value === null)) throw new Error('Niepoprawny zapis celu.');
    return { date: id, macro };
  }
  const portions = parseNumber(row[kind === 'meal' ? 8 : 2]);
  if (portions == null || portions <= 0) throw new Error('Dziennik zawiera niepoprawną liczbę porcji.');
  if (kind === 'meal') {
    const date = text(row[1]);
    if (!validDate(date) || !text(row[7])) throw new Error('Niepoprawny zapis posiłku.');
    return { id, date, time: text(row[2]), mealType: text(row[3]), sourceType: text(row[4]),
      recipeId: text(row[5]) || undefined, templateId: text(row[6]) || undefined, name: text(row[7]),
      portions, macro: readMacros(row, 9), modified: row[13] === true || /^true$/i.test(text(row[13])),
      original: original(row[14]), ingredients: ingredients(row[15]), createdAt: text(row[16]), updatedAt: text(row[17]) };
  }
  if (!text(row[1])) throw new Error('Szablon posiłku bez nazwy.');
  return { id, name: text(row[1]), portions, ingredients: ingredients(row[3]), macro: readMacros(row, 4), createdAt: text(row[8]), updatedAt: text(row[9]) };
}

function encode(item: RecordValue): Row {
  if ('original' in item) return [item.id, item.date, item.time, item.mealType, item.sourceType, item.recipeId ?? '',
    item.templateId ?? '', item.name, item.portions, ...macros(item.macro), item.modified,
    JSON.stringify(item.original), JSON.stringify(item.ingredients), item.createdAt, item.updatedAt];
  if ('id' in item) return [item.id, item.name, item.portions, JSON.stringify(item.ingredients), ...macros(item.macro), item.createdAt, item.updatedAt];
  return [item.date, ...macros(item.macro)];
}

export async function readDiaryRaw({ reader }: Sheets): Promise<DiaryRaw> {
  const tabs = await reader.tabs('diary');
  const locations = kinds.map(kind => {
    const tab = tabs.find(item => item.title === roles[kind]);
    if (!tab) throw new Error('W dzienniku brakuje zakładki „' + roles[kind] + '”.');
    return tab;
  });
  const sheets = await reader.values('diary', locations.map((tab, i) => a1(tab.title, cols[i])));
  return Object.fromEntries(kinds.map((kind, i) => {
    const rows = sheets[i];
    const head = diaryHeaders[roles[kind]].split(',');
    if (!head.every((value, j) => rows[0]?.[j] === value)) throw new Error('Niezgodne nagłówki w zakładce „' + roles[kind] + '”.');
    return [kind, { rows, tab: locations[i] }];
  })) as DiaryRaw;
}

export function parseDiary(raw: DiaryRaw): Diary {
  const items = (kind: Kind) => {
    const ids = new Set<string>();
    return raw[kind].rows.slice(1).flatMap(row => {
      const id = text(row[0]);
      if (!id) {
        if (row.some(cell => text(cell))) throw new Error('Niepełny wiersz w zakładce „' + roles[kind] + '”.');
        return [];
      }
      if (ids.has(id)) throw new Error('Powtórzony klucz w zakładce „' + roles[kind] + '”.');
      ids.add(id);
      return [decode(kind, row)];
    });
  };
  return { meals: items('meal') as MealEntry[], templates: items('template') as QuickMealTemplate[], goals: items('goal') as Goal[] };
}

const same = (a: RecordValue | null, b: RecordValue | null) => a === null || b === null ? a === b : JSON.stringify(encode(a)) === JSON.stringify(encode(b));
export function diaryChanges(raw: DiaryRaw, operations: DiaryOperation[]) {
  const requests: unknown[] = [];
  const append = new Map<number, { values: ReturnType<typeof valueCell>[] }[]>();
  const current = (data: DiaryRaw, op: DiaryOperation) => {
    const { rows } = data[op.kind];
    const index = rows.findIndex((row, i) => i > 0 && text(row[0]) === op.id);
    return { index, value: index < 0 ? null : decode(op.kind, rows[index]) };
  };
  const keys = new Set<string>();
  for (const op of operations) {
    const key = op.kind + ':' + op.id;
    if (keys.has(key)) throw new Error('Operacja zawiera powtórzony rekord.');
    keys.add(key);
    const { index, value } = current(raw, op);
    if (same(value, op.next)) continue;
    if (!same(value, op.expected)) throw new Error('Konflikt: rekord dziennika zmienił się od chwili rozpoczęcia edycji.');
    const { tab } = raw[op.kind];
    const row = op.next ? encode(op.next) : Array<Cell>(diaryHeaders[roles[op.kind]].split(',').length).fill(null);
    if (op.next) decode(op.kind, row);
    if (row.some(cell => typeof cell === 'string' && cell.length > 49_000)) throw new Error('Wpis przekracza limit rozmiaru komórki Google Sheets.');
    const result = { values: row.map(valueCell) };
    if (index >= 0) requests.push({ updateCells: { start: { sheetId: tab.id, rowIndex: index, columnIndex: 0 }, rows: [result], fields: 'userEnteredValue' } });
    else append.set(tab.id, [...(append.get(tab.id) ?? []), result]);
  }
  for (const [sheetId, rows] of append) requests.push({ appendCells: { sheetId, rows, fields: 'userEnteredValue' } });
  return { requests, verify: (after: DiaryRaw) => operations.every(op => same(current(after, op).value, op.next)) };
}

export function applyDiary(diary: Diary, operations: DiaryOperation[]): Diary {
  const next = structuredClone(diary);
  for (const operation of operations) {
    switch (operation.kind) {
      case 'meal':
        next.meals = next.meals.filter(item => item.id !== operation.id);
        if (operation.next) next.meals.push(operation.next);
        break;
      case 'template':
        next.templates = next.templates.filter(item => item.id !== operation.id);
        if (operation.next) next.templates.push(operation.next);
        break;
      case 'goal':
        next.goals = [...next.goals.filter(item => item.date !== operation.id), operation.next];
    }
  }
  return next;
}
