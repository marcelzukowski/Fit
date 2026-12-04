import type { Book, Cell, Row, Tab } from './recipes';
import { parseProducts, parseRecipe, quote, recipeIndex, text } from './recipes';
import type { TrackerRaw } from './tracker';

export const readScope = 'https://www.googleapis.com/auth/spreadsheets.readonly';
export const writeScope = 'https://www.googleapis.com/auth/spreadsheets';
export type Token = { value: string; expires: number; writable: boolean };
export type Sources = { book: string; diary: string; tracker: string };
export type Settings = Sources & { clientId: string };

export function sheetId(value: string) {
  const clean = value.trim();
  const id = clean.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)(?:\/|\?|#|$)/)?.[1] ?? clean;
  if (!/^[\w-]{15,}$/.test(id)) throw new Error('Wprowadź poprawny adres Google Sheets lub identyfikator pliku.');
  return id;
}

export function sourceIds(input: Sources): Sources {
  const sources = { book: sheetId(input.book), diary: sheetId(input.diary), tracker: sheetId(input.tracker) };
  if (new Set(Object.values(sources)).size !== 3) throw new Error('Każda rola musi wskazywać inny plik.');
  return sources;
}

export function googleClientId(value: string) {
  const id = value.trim();
  if (!id.endsWith('.apps.googleusercontent.com')) throw new Error('Podaj identyfikator klienta OAuth typu Aplikacja internetowa.');
  return id;
}

type TokenResponse = { access_token?: string; expires_in?: number | string; scope?: string; error?: string; error_description?: string };
type OAuth = {
  initTokenClient: (config: {
    client_id: string; scope: string; include_granted_scopes: boolean;
    callback: (response: TokenResponse) => void; error_callback: (detail: { type: string }) => void;
  }) => { requestAccessToken: (options: { prompt: string }) => void };
};
type Identity = Window & { google?: { accounts: { oauth2: OAuth } } };
let identityScript: Promise<OAuth> | undefined;
export function loadIdentity(): Promise<OAuth> {
  const existing = (window as Identity).google?.accounts.oauth2;
  if (existing) return Promise.resolve(existing);
  identityScript ??= new Promise<OAuth>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      const oauth = (window as Identity).google?.accounts.oauth2;
      if (oauth) resolve(oauth);
      else reject(new Error('Google Identity Services jest niedostępne.'));
    };
    script.onerror = () => reject(new Error('Nie można połączyć się z Google Identity Services.'));
    document.head.append(script);
  }).catch(error => {
    identityScript = undefined;
    throw error;
  });
  return identityScript;
}

export function googleToken(oauth: OAuth, clientId: string, writable: boolean): Promise<Token> {
  const id = googleClientId(clientId);
  return new Promise((resolve, reject) => {
    const scope = writable ? writeScope : readScope;
    const client = oauth.initTokenClient({
      client_id: id, scope, include_granted_scopes: false,
      error_callback: error => reject(new Error('Autoryzacja Google: ' + error.type)),
      callback: result => {
        if (result.error || !result.access_token || !result.expires_in) {
          reject(new Error(result.error_description ?? 'Google nie zwróciło tokenu.'));
          return;
        }
        const scopes = new Set((result.scope ?? '').split(/\s+/));
        if (!scopes.has(scope)) {
          reject(new Error('Brakuje wymaganej zgody na dostęp do arkuszy.'));
          return;
        }
        resolve({ value: result.access_token, expires: Date.now() + Number(result.expires_in) * 1000, writable: scopes.has(writeScope) });
      },
    });
    client.requestAccessToken({ prompt: '' });
  });
}

export class GoogleError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function sheetsClient(token: Token, input: Sources, request: typeof fetch = fetch) {
  const sources = sourceIds(input);
  const api = async <T>(role: keyof Sources, path = '', parameters?: URLSearchParams, body?: unknown): Promise<T> => {
    if (Date.now() >= token.expires) throw new GoogleError(401, 'Sesja Google wygasła. Połącz ponownie.');
    const query = parameters?.toString();
    const response = await request('https://sheets.googleapis.com/v4/spreadsheets/' + sources[role] + path + (query ? '?' + query : ''), {
      headers: { Authorization: 'Bearer ' + token.value, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
      cache: 'no-store',
    });
    if (!response.ok) {
      const label = { book: 'Książka przepisów', diary: 'Dziennik', tracker: 'Tracker' }[role];
      throw new GoogleError(response.status, label + ': Google Sheets zwrócił błąd ' + response.status + '.');
    }
    return await response.json() as T;
  };

  const tabs = async (role: keyof Sources): Promise<Tab[]> => {
    const parameters = new URLSearchParams({ fields: 'sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)) )'.replace(/\s/g, '') });
    const data = await api<{ sheets: { properties: { sheetId: number; title: string; gridProperties?: { rowCount: number; columnCount: number } } }[] }>(role, '', parameters);
    return data.sheets.filter(x => x.properties.gridProperties).map(({ properties: p }) => ({
      id: p.sheetId, title: p.title, rows: p.gridProperties!.rowCount, columns: p.gridProperties!.columnCount,
    }));
  };

  const values = async (role: keyof Sources, ranges: string[], formulas = false): Promise<Row[][]> => {
    if (ranges.length > 30) throw new Error('Zbyt wiele zakresów w jednym odczycie.');
    const params = new URLSearchParams({ valueRenderOption: formulas ? 'FORMULA' : 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' });
    ranges.forEach(range => params.append('ranges', range));
    const data = await api<{ valueRanges: { values?: Cell[][] }[] }>(role, '/values:batchGet', params);
    if (data.valueRanges.length !== ranges.length) throw new Error('Odczyt Google Sheets jest niekompletny.');
    return data.valueRanges.map(item => item.values ?? []);
  };

  return {
    reader: { tabs, values },
    write: (role: 'diary' | 'tracker', requests: unknown[]) => {
      if (role !== 'diary' && role !== 'tracker') throw new Error('Zapis jest dozwolony wyłącznie w dzienniku i trackerze.');
      if (!token.writable) throw new GoogleError(403, 'Udziel aplikacji zgody na zapis w Google Sheets.');
      if (!requests.length) return Promise.resolve();
      return api(role, ':batchUpdate', undefined, { requests }).then(() => undefined);
    },
  };
}

export type Sheets = ReturnType<typeof sheetsClient>;
export const a1 = (name: string, range: string) => quote(name) + '!' + range;

function requireTabs(tabs: Tab[], names: string[]) {
  for (const name of names) if (!tabs.some(tab => tab.title === name)) throw new Error('Brakuje zakładki „' + name + '”.');
}

export async function readBook({ reader }: Sheets): Promise<Book> {
  const tabs = await reader.tabs('book');
  requireTabs(tabs, ['Spis przepisów', 'Baza składników']);
  const listRange = a1('Spis przepisów', 'A:H');
  const [[index, ingredients], [formulas]] = await Promise.all([
    reader.values('book', [listRange, a1('Baza składników', 'A:M')]),
    reader.values('book', [listRange], true),
  ]);
  const products = parseProducts(ingredients);
  const indexData = recipeIndex(index, formulas, tabs);
  if (!products.length || !indexData.records.length) throw new Error('Książka nie zawiera poprawnych przepisów i produktów.');
  const productMap = new Map(products.map(product => [product.id, product]));
  const recipes: Book['recipes'] = [];
  const warnings = [...indexData.warnings];
  const invalidRecipeIds: string[] = [];
  for (let offset = 0; offset < indexData.records.length; offset += 25) {
    const part = indexData.records.slice(offset, offset + 25);
    const data = await reader.values('book', part.map(record => a1(record.tab, 'A:I')));
    for (const [index, record] of part.entries()) {
      try { recipes.push(parseRecipe(record, data[index], productMap)); }
      catch (error) { invalidRecipeIds.push(record.id); warnings.push(record.name + ': ' + (error as Error).message); }
    }
  }
  if (!recipes.length) throw new Error('Nie udało się zwalidować żadnego przepisu.');
  return { products, recipes, warnings, invalidRecipeIds };
}

export async function readTracker({ reader }: Sheets): Promise<TrackerRaw> {
  const tabs = await reader.tabs('tracker');
  requireTabs(tabs, ['Plan', 'Warianty', 'Historia siłowa', 'Masa ciała']);
  const [values, [planFormulas, historyFormulas, weightFormulas]] = await Promise.all([
    reader.values('tracker', [a1('Plan', 'A:Q'), a1('Warianty', 'A:O'), a1('Historia siłowa', 'A:W'), a1('Masa ciała', 'A:G')]),
    reader.values('tracker', [a1('Plan', 'A:M'), a1('Historia siłowa', 'A:G'), a1('Masa ciała', 'A:G')], true),
  ]);
  const [plan, variants, history, weights] = values;
  if (text(plan[5]?.[7]) !== 'ID wariantu' || text(variants[5]?.[0]) !== 'ID wariantu'
    || text(history[5]?.[2]) !== 'Sesja' || text(weights[5]?.[1]) !== 'Masa (kg)') {
    throw new Error('Tracker ma nieoczekiwane nagłówki.');
  }
  return { plan, planFormulas, variants, history, historyFormulas, weights, weightFormulas, meta: Object.fromEntries(tabs.map(tab => [tab.title, tab])) };
}

export function valueCell(value: Cell) {
  if (value == null || value === '') return {};
  if (typeof value === 'string') return { userEnteredValue: { stringValue: value } };
  if (typeof value === 'boolean') return { userEnteredValue: { boolValue: value } };
  return { userEnteredValue: { numberValue: value } };
}
