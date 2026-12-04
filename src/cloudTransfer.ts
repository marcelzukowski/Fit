import { strToU8, zipSync } from 'fflate';
import { cloudData } from './cloudRecords';
import { loadLocal } from './local';
import type { Workspace } from './workspace';

export async function readCloudImport() {
  const legacy = await loadLocal<Workspace>('workspace:google');
  if (!legacy?.readAt || !legacy.bookAt) throw new Error('Tu nie ma pełnej kopii. Otwórz Fit w tym samym profilu i pod tym samym adresem, pod którym były odczytane arkusze.');
  if (legacy.pending.length) throw new Error('W poprzednim Fit czekają zapisy. Dokończ je przed przeniesieniem danych.');
  return { data: cloudData(legacy), readAt: legacy.readAt };
}

type ReportData = Pick<Workspace, 'book' | 'diary' | 'tracker' | 'workout' | 'favorites' | 'shopping' | 'drafts' | 'keepAwake'>;

function csv(rows: unknown[][]): Uint8Array {
  return strToU8('\uFEFF' + rows.map(row => row.map(value => {
    let cell = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    // eslint-disable-next-line no-control-regex -- spreadsheet formula prefixes may follow control characters
    if (typeof value !== 'number' && /^[\s\u0000-\u001f]*[=+@-]/u.test(cell)) cell = "'" + cell;
    return '"' + cell.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n') + '\r\n');
}

export function downloadCloudReport(data: ReportData): void {
  // Explicit selection prevents settings, OAuth and synchronization state entering the report.
  const report: ReportData = {
    book: data.book, diary: data.diary, tracker: data.tracker, workout: data.workout,
    favorites: data.favorites, shopping: data.shopping, drafts: data.drafts, keepAwake: data.keepAwake,
  };
  const files: Record<string, Uint8Array> = { 'fit.json': strToU8(JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), data: report }, null, 2)) };
  const table = <T,>(name: string, rows: T[], columns: (keyof T)[]) => {
    files[name + '.csv'] = csv([columns, ...rows.map(row => columns.map(column => row[column]))]);
  };
  table('przepisy', data.book.recipes, ['id', 'name', 'category', 'description', 'batch', 'portionLabel', 'finalGrams', 'macro', 'ingredients', 'steps']);
  table('skladniki', data.book.products, ['id', 'name', 'amount', 'unit', 'basisAmount', 'basisUnit', 'macro']);
  table('posilki', data.diary.meals, ['id', 'date', 'time', 'mealType', 'name', 'portions', 'macro', 'ingredients', 'original']);
  table('szablony', data.diary.templates, ['id', 'name', 'portions', 'macro', 'ingredients']);
  table('cele', data.diary.goals, ['date', 'macro']);
  table('plan', data.tracker.positions, ['id', 'day', 'weekday', 'order', 'name', 'muscle', 'goal', 'sets', 'reps', 'rest', 'technique', 'archived', 'variants']);
  table('historia-treningow', data.tracker.history, ['number', 'date', 'sessionId', 'mode', 'day', 'variantId', 'result', 'loadType', 'sets', 'settings', 'notes', 'status']);
  table('waga', data.tracker.weights, ['date', 'kg', 'note']);
  files['ulubione.csv'] = csv([['recipe_id'], ...data.favorites.map(id => [id])]);
  files['zakupy.csv'] = csv([['recipe_id', 'portions'], ...Object.entries(data.shopping.selected)]);
  const archive = zipSync(files, { level: 6 });
  const url = URL.createObjectURL(new Blob([new Uint8Array(archive)], { type: 'application/zip' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'fit-raport-' + new Date().toISOString().slice(0, 10) + '.zip';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
