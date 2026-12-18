export type Cell = string | number | boolean | null;
export type SetResult = { kg: number | null; reps: number; rir: number | null; note?: string; done?: boolean };
export type Variant = {
  id: string; positionId: string; label: string; name: string; status: 'active' | 'archived';
  equipment: string; settings: string; preferSettings?: boolean; technique: string; loadType: string; increment: number | null; notes?: string;
};
export type Position = {
  id: string; day: string; weekday: string; order: number; name: string; muscle: string; goal: string;
  sets: number; reps: string; rest: string; technique: string; archived: boolean; variants: Variant[];
};
export type HistoryEntry = {
  number: number; date: string | null; sessionId: string; mode: string; day: string; variantId: string;
  result: string; loadType: string; sets: SetResult[]; settings: string; notes: string; status: string;
};
export type Weight = { date: string; kg: number; note: string };
export type Tracker = { positions: Position[]; history: HistoryEntry[]; weights: Weight[]; warnings: string[] };
export type Workout = {
  id: string; date: string; day: string; positions: Position[];
  results: Record<string, { variantId: string; sets: SetResult[]; settings: string; notes: string } | null>;
};
type Tab = 'plan' | 'variants' | 'history' | 'weights';
export type TrackerRaw = Record<Tab, Cell[][]> & {
  planFormulas: Cell[][]; historyFormulas?: Cell[][]; weightFormulas?: Cell[][];
  meta: Record<string, { id: number; rows: number; columns: number }>;
};
export type TrackerOperation =
  | { kind: 'workout'; workout: Workout }
  | { kind: 'history'; entry: HistoryEntry; expected: HistoryEntry }
  | { kind: 'weight'; weight: Weight; expected?: Weight | null }
  | { kind: 'plan'; position: Position; expected: Position | null };
export type TrackerChanges = { requests: unknown[]; verify: (raw: TrackerRaw) => boolean };

const text = (value: Cell | undefined): string => value == null ? '' : String(value).trim();
const number = (value: Cell | undefined): number | null => {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const raw = text(value).replace(',', '.');
  return raw && Number.isFinite(Number(raw)) ? Number(raw) : null;
};
const epoch = Date.UTC(1899, 11, 30);
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
function dateOf(value: Cell | undefined): string | null {
  if (typeof value === 'number' && value > 0) {
    const date = new Date(epoch + Math.floor(value) * 86_400_000);
    return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : null;
  }
  let date = text(value);
  const local = date.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (local) date = [local[3], local[2].padStart(2, '0'), local[1].padStart(2, '0')].join('-');
  return datePattern.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date ? date : null;
}
export const isPlan = (mode: string) => mode.trim().toLowerCase() === 'plan';
const first = 6;
const actualRows = (rows: Cell[][], col: number) => rows.flatMap((row, i) => i >= first && text(row[col]) ? [i] : []);
const nextRow = (rows: Cell[][], key: number) => (actualRows(rows, key).at(-1) ?? first - 1) + 1;
const truthy = (value: Cell) => value === true || /^(true|tak|1|archiwalny)$/i.test(text(value));
const planFields = ['fit_position_id', 'fit_muscle', 'fit_goal', 'fit_archived'];
const variantFields = ['fit_position_id', 'fit_equipment', 'fit_load_type', 'fit_increment'];
const hasPlanFields = (raw: TrackerRaw) => planFields.every((name, i) => text(raw.plan[5]?.[i + 13]) === name);
const hasVariantFields = (raw: TrackerRaw) => variantFields.every((name, i) => text(raw.variants[5]?.[i + 11]) === name);
const idsFrom = (formula: Cell | undefined) => [...text(formula).matchAll(/XLOOKUP\(\s*"([^"]+)"/gi)].map(match => match[1]);
const stable = (value: unknown): string => typeof value === 'object' && value !== null
  ? JSON.stringify(Array.isArray(value) ? value.map(stable) : Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, stable(v)]))
  : JSON.stringify(value);
const same = (a: unknown, b: unknown) => stable(a) === stable(b);
const statusOf = (value: Cell) => /^(aktywny|active)$/i.test(text(value)) ? 'active' : 'archived';
const exerciseKey = (value: Cell | undefined) => text(value).toLocaleLowerCase('pl-PL');
const existingLoad = (history: HistoryEntry[], id: string) =>
  [...history].reverse().find(item => item.variantId === id && isPlan(item.mode) && item.loadType)?.loadType || 'kg';

const noteTag = '\n[Fit serie] ';
function setsAndNotes(row: Cell[]) {
  const rawNote = text(row[21]);
  const marker = rawNote.lastIndexOf(noteTag.trimStart());
  let notes = rawNote;
  let setNotes: string[] = [];
  if (marker >= 0) {
    try {
      const decoded: unknown = JSON.parse(rawNote.slice(marker + noteTag.trimStart().length));
      if (Array.isArray(decoded) && decoded.length <= 4 && decoded.every(note => typeof note === 'string')) {
        setNotes = decoded;
        notes = rawNote.slice(0, marker).trimEnd();
      }
    } catch { /* Leave a pre-existing malformed note intact. */ }
  }
  const sets: SetResult[] = [];
  for (let i = 0; i < 4; i++) {
    const kg = number(row[8 + i * 3]), reps = number(row[9 + i * 3]), rir = number(row[10 + i * 3]);
    if (reps !== null || kg !== null || rir !== null) sets.push({ kg, reps: reps ?? 0, rir, ...(setNotes[i] ? { note: setNotes[i] } : {}) });
  }
  return { sets, notes };
}
function sessionResult(sets: SetResult[], loadType: string) {
  return sets.filter(set => set.reps > 0).map(set => (loadType === 'BW' ? 'BW' : loadType === 'BW + kg' ? 'BW+' + (set.kg ?? 0) + ' kg' : (set.kg == null ? '—' : set.kg + ' kg')) + ' × ' + set.reps).join(' | ');
}
function parseHistory(rows: Cell[][]): HistoryEntry[] {
  return actualRows(rows, 0).flatMap(index => {
    const row = rows[index], n = number(row[0]), sessionId = text(row[2]), variantId = text(row[5]);
    if (n == null || !sessionId || !variantId) return [];
    const detail = setsAndNotes(row);
    const loadType = text(row[7]) || 'kg';
    const original = text(row[6]);
    return [{ number: n, date: dateOf(row[1]), sessionId, mode: text(row[3]), day: text(row[4]), variantId,
      result: original && original !== '—' ? original : sessionResult(detail.sets, loadType), loadType, ...detail,
      settings: text(row[20]), status: text(row[22]) }];
  });
}
function parseWeights(rows: Cell[][]): Weight[] {
  return actualRows(rows, 0).flatMap(index => {
    const row = rows[index], date = dateOf(row[0]), kg = number(row[1]);
    return date && kg != null && kg > 0 ? [{ date, kg, note: text(row[6]) }] : [];
  }).sort((a, b) => a.date.localeCompare(b.date));
}

export function parseTracker(raw: TrackerRaw): Tracker {
  const warnings: string[] = [];
  const history = parseHistory(raw.history);
  const weights = parseWeights(raw.weights);
  if (new Set(weights.map(item => item.date)).size !== weights.length) warnings.push('Arkusz zawiera więcej niż jeden pomiar tej samej daty.');
  const extendedPlan = hasPlanFields(raw), extendedVariants = hasVariantFields(raw);
  const variants = new Map<string, Cell[]>();
  for (const index of actualRows(raw.variants, 0)) {
    const row = raw.variants[index], id = text(row[0]);
    if (variants.has(id)) throw new Error('Znaleziono powtórzony identyfikator wariantu.');
    variants.set(id, row);
  }
  const groups = new Map<string, { row: Cell[]; index: number; ids: Set<string> }>();
  for (const index of actualRows(raw.plan, 3)) {
    const row = raw.plan[index], day = text(row[0]), primary = text(row[7]);
    if (!day || !primary) { warnings.push('Plan, wiersz ' + (index + 1) + ': brakuje dnia lub identyfikatora wariantu.'); continue; }
    const explicit = extendedPlan ? text(row[13]) : '';
    const id = explicit || 'position:' + day + ':' + primary;
    const ids = new Set([primary, ...idsFrom(raw.planFormulas[index]?.[9]), ...idsFrom(raw.planFormulas[index]?.[10])]);
    if (extendedVariants) for (const [variantId, variant] of variants) if (text(variant[11]) === id) ids.add(variantId);
    const order = number(row[2]);
    const shared = explicit ? groups.get(id) : [...groups.values()].find(group => {
      if (text(group.row[0]) !== day) return false;
      if ([...ids].some(variantId => group.ids.has(variantId))) return true;
      // The legacy grid can represent A/B as two rows with the same plan position.
      return !(extendedPlan && text(group.row[13])) && order !== null && order === number(group.row[2]) &&
        exerciseKey(group.row[1]) === exerciseKey(row[1]) && exerciseKey(group.row[3]) === exerciseKey(row[3]);
    });
    if (shared) for (const variantId of ids) shared.ids.add(variantId);
    else groups.set(id, { row, index, ids });
  }
  const referenced = new Set([...groups.values()].flatMap(group => [...group.ids]));
  for (const [variantId, row] of variants) {
    if (referenced.has(variantId) || !isPlan(text(row[5])) || statusOf(row[1]) !== 'active' ||
      (extendedVariants && text(row[11])) || !text(row[4])) continue;
    const matches = [...groups.values()].filter(group => exerciseKey(group.row[0]) === exerciseKey(row[4]) &&
      exerciseKey(group.row[3]) === exerciseKey(row[2]));
    if (matches.length === 1) matches[0].ids.add(variantId);
  }
  const linked = new Set<string>();
  const positions = [...groups].map(([id, { row, index, ids }]): Position => ({
    id, day: text(row[0]), weekday: text(row[1]), order: number(row[2]) ?? index + 1, name: text(row[3]),
    sets: number(row[5]) ?? 0, reps: text(row[6]), rest: text(row[8]), technique: text(row[11]),
    muscle: extendedPlan ? text(row[14]) : '', goal: extendedPlan ? text(row[15]) : '', archived: extendedPlan && truthy(row[16]),
    variants: [...ids].flatMap((variantId): Variant[] => {
      const item = variants.get(variantId);
      if (!item) { warnings.push('Plan, wiersz ' + (index + 1) + ': brakuje powiązanego wariantu.'); return []; }
      const mode = text(item[5]);
      if (!isPlan(mode) && (mode || statusOf(item[1]) !== 'active')) return [];
      linked.add(variantId);
      return [{ id: variantId, positionId: id, label: text(item[3]), name: text(item[2]), status: statusOf(item[1]), settings: text(item[6]),
        technique: text(item[7]), notes: text(item[10]) || undefined, equipment: extendedVariants ? text(item[12]) : '',
        loadType: (extendedVariants ? text(item[13]) : '') || existingLoad(history, variantId), increment: extendedVariants ? number(item[14]) : null }];
    }),
  }));
  const unlinked = [...variants].filter(([id, row]) => !linked.has(id) && isPlan(text(row[5])) && statusOf(row[1]) === 'active').length;
  if (unlinked) warnings.push(unlinked + ' aktywnych wariantów bez jednoznacznego powiązania z pozycją planu.');
  return { positions, history, weights, warnings };
}

type Edit = { tab: Tab; row: number; col: number; value: Cell; formula?: string };
const title: Record<Tab, string> = { plan: 'Plan', variants: 'Warianty', history: 'Historia siłowa', weights: 'Masa ciała' };
const sheet = (raw: TrackerRaw, tab: Tab) => {
  const result = raw.meta[title[tab]] ?? raw.meta[tab];
  if (!result) throw new Error('Brakuje wymaganej zakładki ' + title[tab] + '.');
  return result;
};
function buildRequests(raw: TrackerRaw, edits: Edit[]) {
  const requests: unknown[] = [];
  for (const tab of Object.keys(title) as Tab[]) {
    const editsForTab = edits.filter(edit => edit.tab === tab);
    if (!editsForTab.length) continue;
    const meta = sheet(raw, tab);
    const last = Math.max(...editsForTab.map(edit => edit.row));
    if (last >= meta.rows) requests.push({ appendDimension: { sheetId: meta.id, dimension: 'ROWS', length: last - meta.rows + 1 } });
    for (const { row, col, value, formula } of editsForTab) {
      if (col >= meta.columns) throw new Error('Brakuje kolumn w zakładce ' + title[tab] + '.');
      const userEnteredValue = formula ? { formulaValue: formula } : typeof value === 'number' ? { numberValue: value } :
        typeof value === 'boolean' ? { boolValue: value } : value ? { stringValue: value } : undefined;
      requests.push({ updateCells: { start: { sheetId: meta.id, rowIndex: row, columnIndex: col },
        rows: [{ values: [userEnteredValue ? { userEnteredValue } : {}] }], fields: 'userEnteredValue' } });
    }
  }
  return requests;
}
const checks = (raw: TrackerRaw, edits: Edit[]) => edits.every(({ tab, row, col, value, formula }) => {
  if (formula) {
    const formulas = tab === 'history' ? raw.historyFormulas : tab === 'weights' ? raw.weightFormulas : raw.planFormulas;
    return formulas?.[row]?.[col] === formula;
  }
  const actual = raw[tab][row]?.[col] ?? null;
  return actual === value || !text(actual) && !text(value);
});
const done = (before: TrackerRaw, edits: Edit[], verify: (after: TrackerRaw) => boolean = () => true): TrackerChanges =>
  ({ requests: buildRequests(before, edits), verify: after => checks(after, edits) && verify(after) });
const add = (edits: Edit[], tab: Tab, row: number, columns: [number, Cell][]) => {
  for (const [col, value] of columns) edits.push({ tab, row, col, value });
};
const formulaAt = (raw: Cell[][] | undefined, row: number, col: number) => text(raw?.[row]?.[col]).startsWith('=');
const editIfChanged = (edits: Edit[], raw: TrackerRaw, tab: Tab, row: number, values: [number, Cell][]) =>
  add(edits, tab, row, values.filter(([col, value]) => (raw[tab][row]?.[col] ?? '') !== (value ?? '')));

function weightChanges(raw: TrackerRaw, { weight, expected }: Extract<TrackerOperation, { kind: 'weight' }>) {
  const date = dateOf(weight.date);
  if (!date || date !== weight.date || !Number.isFinite(weight.kg) || weight.kg <= 0) throw new Error('Podaj poprawną datę i dodatnią masę.');
  const rows = actualRows(raw.weights, 0);
  const sameDate = rows.filter(index => dateOf(raw.weights[index][0]) === date);
  if (sameDate.length > 1) throw new Error('Konflikt: istnieje kilka pomiarów tej daty.');
  const measurements = parseWeights(raw.weights);
  const prior = measurements.find(item => item.date === date) ?? null;
  const next = { ...weight, note: weight.note.trim() };
  const expectedList = [...measurements.filter(item => item.date !== date), next].sort((a, b) => a.date.localeCompare(b.date));
  const verify = (after: TrackerRaw) => same(expectedList, parseWeights(after.weights));
  if (same(prior, next)) return done(raw, [], verify);
  if (!same(prior, expected ?? null)) throw new Error('Pomiar zmienił się od chwili rozpoczęcia edycji.');
  const edits: Edit[] = [];
  if (sameDate.length) {
    const row = sameDate[0];
    add(edits, 'weights', row, [[1, next.kg]]);
    if (prior?.note !== next.note) add(edits, 'weights', row, [[6, next.note]]);
    return done(raw, edits, verify);
  }
  if (rows.some((row, i) => row !== i + first || !dateOf(raw.weights[row][0]) || i > 0 && dateOf(raw.weights[rows[i - 1]][0])! >= dateOf(raw.weights[row][0])!)) {
    throw new Error('Zakładka masy ciała zawiera luki, zduplikowane daty lub pomiary poza kolejnością. Wymaga ręcznego sprawdzenia.');
  }
  const insert = rows.find(row => dateOf(raw.weights[row][0])! > date) ?? first + rows.length;
  const end = first + rows.length;
  if ([0, 1, 6].some(col => text(raw.weights[end]?.[col]))) throw new Error('Wiersz za ostatnim pomiarem zawiera dane.');
  for (let row = end; row > insert; row--) {
    const previous = raw.weights[row - 1];
    add(edits, 'weights', row, [[0, previous[0]], [1, previous[1]], [6, previous[6] ?? null]]);
  }
  add(edits, 'weights', insert, [[0, date], [1, next.kg], [6, next.note]]);
  // Moving measured values keeps the existing formulas and their references in the original cells.
  const row = end + 1;
  const formulas = [
    '=IF(B' + row + '="";"";IF(COUNT($B$7:B' + row + ')<7;"";AVERAGE(INDEX($B:$B;ROW()-6):B' + row + ')))',
    '=IF(COUNT($B$7:B' + row + ')<14;"";AVERAGE(INDEX($B:$B;ROW()-13):INDEX($B:$B;ROW()-7)))',
    '=IF(OR(C' + row + '="";D' + row + '="");"";C' + row + '-D' + row + ')',
    '=IF(OR(C' + row + '="";D' + row + '="");"";C' + row + '/D' + row + '-1)',
  ];
  if (raw.weightFormulas) for (const [i, formula] of formulas.entries()) {
    if (!text(raw.weightFormulas[end]?.[i + 2])) edits.push({ tab: 'weights', row: end, col: i + 2, value: null, formula });
  }
  return done(raw, edits, verify);
}

function validateSets(sets: SetResult[], loadType: string) {
  if (!sets.length || sets.length > 4 || sets.some(s => !Number.isInteger(s.reps) || s.reps <= 0 ||
    (s.kg == null ? loadType !== 'BW' : !Number.isFinite(s.kg) || s.kg < 0) ||
    (s.rir != null && (!Number.isFinite(s.rir) || s.rir < 0 || s.rir > 10)))) throw new Error('Zapis wymaga od jednej do czterech poprawnych serii.');
}
const cleanSets = (sets: SetResult[]) => sets.map(({ kg, reps, rir, note }) => ({ kg, reps, rir, ...(note?.trim() ? { note: note.trim() } : {}) }));
function historyValues(edits: Edit[], raw: TrackerRaw, row: number, sets: SetResult[], settings: string, notes: string, loadType: string) {
  const columns: [number, Cell][] = [[7, loadType], [20, settings.trim()],
    [21, notes.trim() + (sets.some(set => set.note) ? noteTag + JSON.stringify(sets.map(set => set.note ?? '')) : '')]];
  for (let i = 0; i < 4; i++) columns.push([8 + i * 3, sets[i]?.kg ?? null], [9 + i * 3, sets[i]?.reps ?? null], [10 + i * 3, sets[i]?.rir ?? null]);
  if (!formulaAt(raw.historyFormulas, row, 6) && raw.historyFormulas) {
    const r = row + 1;
    const parts = ['IJ', 'LM', 'OP', 'RS'].map(pair => {
      const kg = pair[0] + r, reps = pair[1] + r;
      return 'IF(' + reps + '="";"";IF(H' + r + '="BW";"BW";IF(H' + r + '="BW + kg";"BW+";"")&' + kg + '&" kg")&" × "&' + reps + ')';
    });
    if (!text(raw.historyFormulas[row]?.[6])) edits.push({ tab: 'history', row, col: 6, value: null, formula: '=TEXTJOIN(" | ";TRUE;' + parts.join(';') + ')' });
  }
  editIfChanged(edits, raw, 'history', row, columns);
}
function historyCorrection(raw: TrackerRaw, { entry, expected }: Extract<TrackerOperation, { kind: 'history' }>) {
  const key = (item: HistoryEntry) => [item.number, item.sessionId, item.date, item.mode, item.day, item.variantId, item.status];
  if (!isPlan(expected.mode) || !same(key(entry), key(expected))) throw new Error('Nie można zmienić tożsamości rekordu ani wpisu archiwalnego.');
  const found = parseHistory(raw.history).filter(item => item.number === expected.number);
  if (found.length !== 1) throw new Error('Nie znaleziono jednoznacznego rekordu historii.');
  const variant = parseTracker(raw).positions.flatMap(position => position.variants).find(item => item.id === entry.variantId);
  const loadType = entry.loadType || variant?.loadType || 'kg';
  const sets = cleanSets(entry.sets);
  validateSets(sets, loadType);
  const test = (item: HistoryEntry) => same(key(item), key(entry)) && same(item.sets, sets) && item.loadType === loadType &&
    item.settings === entry.settings.trim() && item.notes === entry.notes.trim();
  const verify = (after: TrackerRaw) => parseHistory(after.history).filter(item => item.number === entry.number).length === 1 &&
    parseHistory(after.history).some(test);
  if (test(found[0])) return done(raw, [], verify);
  if (!same(found[0], expected)) throw new Error('Sesja zmieniła się od chwili rozpoczęcia edycji.');
  const row = raw.history.findIndex((cells, i) => i >= first && number(cells[0]) === entry.number);
  const edits: Edit[] = [];
  historyValues(edits, raw, row, sets, entry.settings, entry.notes, loadType);
  return done(raw, edits, verify);
}
function planChanges(raw: TrackerRaw, position: Position, expected: Position | null, linkedPosition?: Position, variantStart = nextRow(raw.variants, 0)) {
  const tracker = parseTracker(raw);
  const previous = linkedPosition ?? tracker.positions.find(item => item.id === position.id) ?? null;
  if (previous?.id !== position.id && expected) throw new Error('Identyfikator pozycji planu nie może się zmienić.');
  if (same(previous, position)) return [] as Edit[];
  if (!same(previous, expected)) throw new Error('Pozycja planu zmieniła się od chwili rozpoczęcia edycji.');
  if (!position.name.trim() || !position.day.trim() || !position.weekday.trim() || !Number.isInteger(position.sets) ||
    position.sets < 1 || position.sets > 4 || !position.reps.trim() || !Number.isInteger(position.order) || position.order < 1 ||
    !position.variants.length || (!position.archived && !position.variants.some(item => item.status === 'active'))) {
    throw new Error('Uzupełnij poprawny plan i co najmniej jeden wariant. Schemat obsługuje maksymalnie cztery serie.');
  }
  const retained = new Set(position.variants.map(item => item.id));
  if (retained.size !== position.variants.length || previous?.variants.some(item => !retained.has(item.id))) throw new Error('Zachowaj istniejące identyfikatory wariantów. Użyj archiwizacji.');
  const ext = hasPlanFields(raw) && hasVariantFields(raw);
  const additions = position.variants.filter(item => !previous?.variants.some(old => old.id === item.id));
  const requiresExtension = !previous || additions.length || position.day !== previous.day ||
    position.muscle !== previous.muscle || position.goal !== previous.goal || position.archived !== previous.archived ||
    position.variants.some(variant => previous.variants.some(old => old.id === variant.id &&
      (old.equipment !== variant.equipment || old.loadType !== variant.loadType || old.increment !== variant.increment)));
  if (!ext && requiresExtension) throw new Error('Ta zmiana wymaga zatwierdzonego rozszerzenia nagłówków Plan N:Q i Warianty L:O.');
  const edits: Edit[] = [];
  const rows = actualRows(raw.plan, 3).filter(index => {
    const row = raw.plan[index];
    return !!previous && ((ext && text(row[13]) === previous.id) || (text(row[0]) === previous.day && previous.variants.some(variant => variant.id === text(row[7]))));
  });
  if (previous && !rows.length) throw new Error('Nie znaleziono bezpiecznego miejsca zapisu pozycji.');
  if (!rows.length) rows.push(nextRow(raw.plan, 3));
  const normalizedDay = position.day.trim();
  const dayPeers = tracker.positions.filter(item => item.day === normalizedDay && item.id !== position.id);
  if (dayPeers.some(item => item.order === position.order)) {
    // Shift neighbouring positions as needed to keep ordering unique without moving rows or formulas.
    let order = position.order + 1;
    for (const peer of dayPeers.filter(item => item.order >= position.order).sort((a, b) => a.order - b.order)) {
      if (peer.order > order) break;
      for (const index of actualRows(raw.plan, 3)) {
        const row = raw.plan[index];
        if ((ext && text(row[13]) === peer.id) || (text(row[0]) === peer.day && peer.variants.some(variant => variant.id === text(row[7])))) {
          editIfChanged(edits, raw, 'plan', index, [[2, order]]);
        }
      }
      order++;
    }
  }
  for (const index of rows) {
    const primary = text(raw.plan[index]?.[7]) || position.variants[0].id;
    const values: [number, Cell][] = [[0, normalizedDay], [1, position.weekday.trim()], [2, position.order], [3, position.name.trim()],
      [5, position.sets], [6, position.reps.trim()], [7, primary], [8, position.rest.trim()], [11, position.technique.trim()]];
    if (additions.length) values.push([4, position.variants.filter(v => v.status === 'active').map(v => v.label).join(' / ')]);
    if (ext) values.push([13, position.id], [14, position.muscle.trim()], [15, position.goal.trim()], [16, position.archived]);
    editIfChanged(edits, raw, 'plan', index, values);
  }
  if (!previous || previous.weekday !== position.weekday) for (const index of actualRows(raw.plan, 3)) {
    if (!rows.includes(index) && text(raw.plan[index][0]) === normalizedDay) editIfChanged(edits, raw, 'plan', index, [[1, position.weekday.trim()]]);
  }
  let newVariantIndex = variantStart;
  for (const variant of position.variants) {
    if (!variant.id || variant.positionId !== position.id || !variant.name.trim() || !variant.label.trim() ||
      (variant.increment != null && (!Number.isFinite(variant.increment) || variant.increment <= 0))) throw new Error('Wariant ma niepoprawne dane.');
    const row = raw.variants.findIndex((item, index) => index >= first && text(item[0]) === variant.id);
    const known = previous?.variants.some(item => item.id === variant.id);
    if ((row >= first) !== !!known) throw new Error('Konflikt identyfikatora wariantu.');
    const index = row < first ? newVariantIndex++ : row;
    const values: [number, Cell][] = [[0, variant.id], [1, variant.status === 'active' ? 'AKTYWNY' : 'ARCHIWALNY'], [2, variant.name.trim()],
      [3, variant.label.trim()], [4, normalizedDay], [5, 'Plan'], [6, variant.settings.trim()], [7, variant.technique.trim()], [10, variant.notes?.trim() ?? '']];
    if (ext) values.push([11, position.id], [12, variant.equipment.trim()], [13, variant.loadType.trim()], [14, variant.increment]);
    editIfChanged(edits, raw, 'variants', index, values);
  }
  return edits;
}

function workoutChanges(raw: TrackerRaw, workout: Workout) {
  const tracker = parseTracker(raw);
  const date = dateOf(workout.date);
  if (!workout.id || !date || date !== workout.date) throw new Error('Sesja wymaga identyfikatora i poprawnej daty.');
  const results = workout.positions.flatMap(position => {
    const result = workout.results[position.id];
    if (result === undefined) throw new Error('Uzupełnij albo jawnie pomiń wszystkie pozycje.');
    if (result === null) return [];
    const variant = position.variants.find(item => item.id === result.variantId && item.status === 'active');
    if (!variant || position.day !== workout.day || position.archived) throw new Error('Wariant nie jest dostępny dla tej pozycji.');
    const loadType = variant.loadType || 'kg';
    const sets = cleanSets(result.sets);
    validateSets(sets, loadType);
    return [{ position, variant, loadType, result, sets }];
  });
  if (!results.length || new Set(results.map(item => item.variant.id)).size !== results.length ||
    new Set(workout.positions.map(item => item.id)).size !== workout.positions.length) throw new Error('Sesja musi zawierać co najmniej jedno wykonane ćwiczenie bez powtórzonych pozycji.');
  const matches = (entry: HistoryEntry) => results.some(({ variant, sets, loadType, result }) => isPlan(entry.mode) &&
    entry.variantId === variant.id && entry.date === date && entry.day === workout.day && entry.loadType === loadType &&
    same(entry.sets, sets) && entry.settings === result.settings.trim() && entry.notes === result.notes.trim());
  const verify = (after: TrackerRaw) => {
    const latest = parseHistory(after.history);
    const written = latest.filter(item => item.sessionId === workout.id);
    return written.length === results.length && new Set(written.map(item => item.variantId)).size === written.length &&
      written.every(matches) && !latest.some(item => isPlan(item.mode) && item.date === date && item.sessionId !== workout.id) &&
      results.every(({ position, variant }) => parseTracker(after).positions.some(live => live.id === position.id && live.variants.some(item => item.id === variant.id)));
  };
  if (tracker.history.some(item => item.sessionId === workout.id)) {
    if (verify(raw)) return done(raw, [], verify);
    throw new Error('Konflikt: istnieje sesja o tym identyfikatorze z innymi danymi.');
  }
  if (raw.history.some((row, i) => i >= first && dateOf(row[1]) === date && isPlan(text(row[3])))) throw new Error('Dla tej daty zapisano już sesję treningową.');

  const edits: Edit[] = [];
  const active = tracker.positions.filter(position => position.day === workout.day && !position.archived);
  if (active.length !== workout.positions.length || active.some(position => !workout.positions.some(item => item.id === position.id))) {
    throw new Error('Plan zmienił się od rozpoczęcia sesji. Zachowano wersję roboczą.');
  }
  const usedRows = actualRows(raw.history, 0);
  const numbers = usedRows.map(row => number(raw.history[row][0]));
  if (numbers.some(value => value === null || !Number.isInteger(value) || value <= 0) || new Set(numbers).size !== numbers.length) throw new Error('Historia siłowa ma niepoprawne lub powtórzone numery wpisów.');
  const last = usedRows.at(-1);
  const max = Math.max(0, ...numbers.map(n => n ?? 0));
  const target = nextRow(raw.history, 0);
  const previous = last == null ? null : tracker.history.find(item => item.number === number(raw.history[last][0]));
  const replacements = results.filter(({ position, variant }) => !active.find(item => item.id === position.id)?.variants.some(item => item.id === variant.id));
  for (const [offset, { position, variant }] of replacements.entries()) {
    const current = active.find(item => item.id === position.id)!;
    if (current.variants.some(item => item.status === 'active' && item.name.toLowerCase() === variant.name.toLowerCase())) throw new Error('Pasujący wariant już znajduje się w planie.');
    const alternatives = current.variants.map(item => item.label ? item : { ...item, label: 'A' });
    edits.push(...planChanges(raw, { ...current, variants: [...alternatives, variant] }, current, current, nextRow(raw.variants, 0) + offset));
  }
  for (const [offset, { position, variant, sets, result, loadType }] of results.entries()) {
    const liveVariant = active.find(item => item.id === position.id)?.variants.find(item => item.id === variant.id);
    if (liveVariant?.status === 'archived') throw new Error('Wybrany wariant jest już zarchiwizowany.');
    const row = target + offset;
    if ([1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22].some(col => text(raw.history[row]?.[col]))) {
      throw new Error('Wiersz docelowy zawiera nieoczekiwane dane. Zapis zatrzymany.');
    }
    add(edits, 'history', row, [[0, max + offset + 1], [1, date], [2, workout.id], [3, 'Plan'], [4, workout.day], [5, variant.id], [22, 'OK']]);
    historyValues(edits, raw, row, sets, result.settings, result.notes, loadType);
  }
  return done(raw, edits, after => verify(after) && (!previous || parseHistory(after.history).some(item => same(item, previous))));
}

export function trackerChanges(raw: TrackerRaw, operation: TrackerOperation): TrackerChanges {
  switch (operation.kind) {
    case 'weight': return weightChanges(raw, operation);
    case 'workout': return workoutChanges(raw, operation.workout);
    case 'history': return historyCorrection(raw, operation);
    case 'plan': return done(raw, planChanges(raw, operation.position, operation.expected));
  }
}

export function strengthProgress(history: HistoryEntry[], variantId: string, position: Position) {
  const records = history.filter(item => item.variantId === variantId && isPlan(item.mode)).sort((a, b) =>
    (a.date ?? '').localeCompare(b.date ?? '') || a.number - b.number);
  const series = records.map(item => ({
    date: item.date, number: item.number, sessionId: item.sessionId,
    bestKg: item.sets.reduce<number | null>((max, set) => set.kg == null ? max : Math.max(max ?? set.kg, set.kg), null),
    bestReps: item.sets.reduce((sum, set) => sum + set.reps, 0),
  }));
  const last = records.at(-1), max = Number(position.reps.match(/\d+/g)?.at(-1) ?? 0);
  const variant = position.variants.find(item => item.id === variantId);
  if (!last) return { series, recommendation: 'Ustal ciężar początkowy dla tego wariantu.' };
  const complete = max > 0 && position.sets > 0 && last.sets.length >= position.sets && last.sets.slice(0, position.sets).every(set => set.reps >= max);
  return { series, recommendation: complete
    ? variant?.increment && variant.loadType !== 'BW' ? 'Przy zachowanej technice zwiększ obciążenie o ' + String(variant.increment).replace('.', ',') + ' kg.'
      : 'Przy zachowanej technice możesz zwiększyć obciążenie zgodnie z dostępnym skokiem sprzętu.'
    : 'Utrzymaj ciężar i stopniowo zbliżaj się do górnej granicy powtórzeń.' };
}

export function weightTrend(weights: Weight[]): Array<{ date: string; kg: number; mean7: number | null }> {
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map(({ date, kg }, i) => ({ date, kg, mean7: i < 6 ? null : sorted.slice(i - 6, i + 1).reduce((sum, weight) => sum + weight.kg, 0) / 7 }));
}
