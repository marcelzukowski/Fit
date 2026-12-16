import { describe, expect, it } from 'vitest';
import { parseRecipeSteps, type Row } from './recipes';

const row = (a: Row[number], b: Row[number] = null, i: Row[number] = null): Row =>
  [a, b, null, null, null, null, null, null, i];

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
