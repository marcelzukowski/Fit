import { describe, expect, it, vi } from 'vitest';
import { diaryChanges, diaryHeaders, parseDiary, readDiaryRaw } from './diary';
import type { MealEntry } from './nutrition';
import { readBook, sheetsClient, sourceIds, valueCell } from './sheets';
import type { Row } from './recipes';

const sources = { book: 'book-demo-id-12345', diary: 'diary-demo-id-12345', tracker: 'tracker-demo-id-12345' };
const token = { value: 'testing', expires: Date.now() + 60_000, writable: true };
const meal: MealEntry = {
  id: 'm1', date: '2026-03-20', time: '12:00', mealType: 'Obiad', sourceType: 'manual', name: '=2+2', portions: 1,
  macro: { kcal: 400, protein: 25, carbs: 44, fat: 10 }, modified: false, ingredients: [], createdAt: '2026-03-20T12:00:00Z',
  updatedAt: '2026-03-20T12:00:00Z', original: { ingredients: [], macro: { kcal: 400, protein: 25, carbs: 44, fat: 10 } },
};
function json(value: unknown) { return new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } }); }

describe('granice Google Sheets', () => {
  it('wymaga odrębnych źródeł i nie pozwala zapisywać do książki', () => {
    expect(() => sourceIds({ ...sources, diary: sources.book })).toThrow(/inny plik/);
    const fetch = vi.fn();
    const client = sheetsClient(token, sources, fetch);
    expect(() => client.write('book' as 'diary', [{}])).toThrow(/wyłącznie/);
    expect(fetch).not.toHaveBeenCalled();
    expect(valueCell('=2+2')).toEqual({ userEnteredValue: { stringValue: '=2+2' } });
  });

  it('weryfikuje zapis z UUID i ponawia bez tworzenia duplikatu', async () => {
    const headers = Object.values(diaryHeaders).map(csv => csv.split(','));
    let meals: Row[] = [headers[0]];
    const request = vi.fn(async (url: string) => {
      if (url.includes('batchGet')) return json({ valueRanges: [meals, [headers[1]], [headers[2]]].map(values => ({ values })) });
      return json({ sheets: Object.keys(diaryHeaders).map((title, i) => ({ properties: { title, sheetId: i + 1, gridProperties: { rowCount: 100, columnCount: 30 } } })) });
    });
    const client = sheetsClient(token, sources, request as typeof fetch);
    const op = { kind: 'meal' as const, id: meal.id, next: meal, expected: null };
    const before = await readDiaryRaw(client);
    const change = diaryChanges(before, [op]);
    expect(change.verify(before)).toBe(false);
    expect(change.requests).toHaveLength(1);
    meals = [...meals, ['m1', meal.date, meal.time, meal.mealType, meal.sourceType, '', '', meal.name, 1, 400, 25, 44, 10, false,
      JSON.stringify(meal.original), '[]', meal.createdAt, meal.updatedAt]];
    const after = await readDiaryRaw(client);
    expect(change.verify(after)).toBe(true);
    expect(diaryChanges(after, [op]).requests).toEqual([]);
    expect(parseDiary(after).meals).toMatchObject([{ id: meal.id, name: '=2+2', macro: meal.macro }]);
    expect(() => diaryChanges(after, [{ ...op, next: { ...meal, name: 'Drugie żądanie z tym samym UUID' } }])).toThrow(/Konflikt/);
  });

  it('czyta efektywne makro, gid i recepturę bez wysyłania zapisu', async () => {
    const base: Row[] = [[], [], ['ID', 'Produkt', '', '', 'Baza makro', 'kcal', '', '', '', '', '', 'Dzielnik'],
      ['i1', 'Testowy produkt', '', '', '100 g', 100, 4, 10, 2, '', '', 100]];
    const idx: Row[] = [[], [], ['Danie', '', '', '', '', '', '', 'Kategoria'], ['Danie demonstracyjne', '1 porcja', 150, 6, 15, 3, '2 porcje', 'Obiady']];
    const detail: Row[] = [['Karta'], ['', '', '', '', '', '', '', 2], [], [], ['Opis'],
      ['Składnik', 'Ilość batch', 'Jednostka', 'Na 1 porcję', 'Sekcja', 'Uwagi', 'ID bazy', 'Etap składnika'],
      ['Testowy produkt', 300, 'g', 150, '', '', 'i1', 'Krok 1'], [], ['Przygotowanie'], [1, 'Wymieszaj.']];
    const request = vi.fn(async (url: string, init?: RequestInit) => {
      expect(init?.method).toBeUndefined();
      if (!url.includes('batchGet')) return json({ sheets: ['Spis przepisów', 'Baza składników', 'Karta'].map((title, i) =>
        ({ properties: { sheetId: i + 1, title, gridProperties: { rowCount: 100, columnCount: 26 } } })) });
      const urlParams = new URL(url).searchParams;
      return json({ valueRanges: urlParams.getAll('ranges').map(range => ({ values: range.includes('Karta') ? detail : range.includes('Baza składników') ? base :
        urlParams.get('valueRenderOption') === 'FORMULA' ? [...idx.slice(0, 3), ['=HYPERLINK("#gid=3";"Danie demonstracyjne")']] : idx })) });
    });
    const result = await readBook(sheetsClient(token, sources, request as typeof fetch));
    expect(result.recipes).toMatchObject([{ id: '3', batch: 2, ingredients: [{ amount: 150, basisAmount: 100 }], steps: [{ number: 1 }], macro: { kcal: 150 } }]);
    expect(result.warnings).toEqual([]);
  });
});
