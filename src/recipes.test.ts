import { describe, expect, it } from 'vitest';
import { parseRecipe, parseRecipeSteps, parseRecipeSummary, type Row } from './recipes';

const row = (a: Row[number], b: Row[number] = null, i: Row[number] = null): Row =>
  [a, b, null, null, null, null, null, null, i];

describe('recipe portion summaries', () => {
  const record = {
    id: '1', name: 'Test', category: 'Lunch', tab: 'Test', portionLabel: 'Całość',
    macro: { kcal: 800, protein: 40, carbs: 80, fat: 20 }, batchLabel: '4',
  };
  const rows: Row[] = [
    [], [null, null, null, null, null, null, null, 4],
    ['Porcja', 'kcal', 'Białko [g]', 'Węglowodany [g]', 'Tłuszcz [g]'],
    ['1 porcja', 200, 10, 20, 5], [],
    ['Składnik', 'Ilość', 'Jednostka'], ['Ryż', 400, 'g'],
  ];

  it('prefers the tab portion summary while dividing batch ingredients', () => {
    const recipe = parseRecipe(record, rows, new Map());
    expect(recipe.portionLabel).toBe('1 porcja');
    expect(recipe.macro).toEqual({ kcal: 200, protein: 10, carbs: 20, fat: 5 });
    expect(recipe.ingredients[0].amount).toBe(100);
  });

  it('keeps missing portion values unknown and falls back only without a summary', () => {
    const partial = rows.map(r => [...r]);
    partial[3][2] = '';
    expect(parseRecipe(record, partial, new Map()).macro).toEqual({ kcal: 200, protein: null, carbs: 20, fat: 5 });
    expect(parseRecipe(record, partial, new Map()).macroIncomplete).toBe(true);
    const legacy = rows.filter((_, index) => index !== 2);
    expect(parseRecipeSummary(legacy)).toBeNull();
    expect(parseRecipe(record, legacy, new Map()).macro).toEqual(record.macro);
  });
});

describe('parseRecipeSteps', () => {
  it('reads mixed preparation layouts and prefers them over column I', () => {
    const rows = [
      row('Składnik'), row('Produkt', 4, 'Krok 1 — Schemat'),
      row('Przygotowanie'), row('1 — Wymieszaj składniki.'),
      row(2, 'Zagotuj wodę.'), row('3. Odstaw.'),
      row('2 — Powtórzenie.'), row('4 — BRAK TREŚCI W ORYGINALE'),
      row('Masa końcowa', 500), row(9, 'Poza sekcją'),
    ];
    expect(parseRecipeSteps(rows, 0)).toEqual([
      { number: 1, title: 'Krok 1', text: 'Wymieszaj składniki.' },
      { number: 2, title: 'Krok 2', text: 'Zagotuj wodę.' },
      { number: 3, title: 'Krok 3', text: 'Odstaw.' },
    ]);
  });

  it('uses numbered column I fallback only without usable preparation steps', () => {
    const rows = [
      row('Składnik'), row('Produkt', 3, 'Krok 1 — Wlej wodę.\n2 — Zamieszaj.\nKrok 3: BRAK TREŚCI W ORYGINALE'),
      row('Inny', 1, 'Krok 1 — Duplikat'), row('Przygotowanie'),
      row('1 — BRAK TREŚCI W ORYGINALE'),
    ];
    expect(parseRecipeSteps(rows, 0)).toEqual([
      { number: 1, title: 'Krok 1', text: 'Wlej wodę.' },
      { number: 2, title: 'Krok 2', text: 'Zamieszaj.' },
    ]);
  });

  it('ignores ingredient quantities and unrelated rows without a preparation header', () => {
    expect(parseRecipeSteps([row('Składnik'), row(1, 'Produkt'), row('2 — Opis')], 0)).toEqual([]);
  });
});
