import { describe, expect, it } from 'vitest';
import { parseTracker, strengthProgress, trackerChanges, type Cell, type TrackerRaw, weightTrend } from './tracker';

const planHeaders = ['Dzień', 'Dzień tygodnia', '#', 'Ćwiczenie', 'Wariant', 'Serie', 'Powtórzenia', 'ID wariantu', 'Przerwa', 'Ostatni wynik', 'Ustawienia', 'Najważniejsze wskazówki', 'Kolumna nr 1'];
const variantHeaders = ['ID wariantu', 'Status', 'Ćwiczenie', 'Wariant', 'Dzień planu', 'Tryb', 'Ustawienia', 'Technika', 'Ostatni wynik', 'Ostatnia sesja', 'Uwagi'];
const historyHeaders = ['Nr wpisu', 'Data', 'Sesja', 'Tryb', 'Dzień', 'ID wariantu', 'Wynik', 'Typ obciążenia', 'S1 kg', 'S1 powt.', 'S1 RIR', 'S2 kg', 'S2 powt.', 'S2 RIR', 'S3 kg', 'S3 powt.', 'S3 RIR', 'S4 kg', 'S4 powt.', 'S4 RIR', 'Ustawienia w sesji', 'Uwagi', 'Status danych'];
const weightHeaders = ['Data', 'Masa (kg)', 'Średnia 7 pomiarów', 'Średnia poprzednich 7', 'Zmiana średniej (kg)', 'Zmiana średniej (%)', 'Uwagi'];
const rows = (...r: Cell[][]): Cell[][] => [[], [], [], [], [], ...r];
function fixture(): TrackerRaw {
  return {
    plan: rows(planHeaders, ['A', 'Poniedziałek', 1, 'Wyciskanie', 'Sztanga', 3, '8', 'v1', '90 s', '=FORMULA', '=FORMULA', 'kontrola', 1], ['B', 'Środa', 1, 'Wyciskanie', 'Hantle', 3, '10', 'v2', '90 s', '=FORMULA', '=FORMULA', 'tor', 1]),
    planFormulas: rows(planHeaders, ['','','','','','','','','','=XLOOKUP("v1";Warianty!A:A;Warianty!B:B)','=XLOOKUP("v1";Warianty!A:A;Warianty!B:B)'], ['','','','','','','','','','=XLOOKUP("v2";Warianty!A:A;Warianty!B:B)','=XLOOKUP("v2";Warianty!A:A;Warianty!B:B)']),
    variants: rows(variantHeaders, ['v1', 'AKTYWNY', 'Wyciskanie', 'Sztanga', 'A', 'Plan', 'chwyt zwykły', 'pauza', '=FORMULA', '=FORMULA', ''], ['v2', 'AKTYWNY', 'Wyciskanie', 'Hantle', 'B', 'Plan', 'neutralny', 'kontrola', '=FORMULA', '=FORMULA', '']),
    history: rows(historyHeaders), weights: rows(weightHeaders),
    meta: { plan: { id: 1, rows: 100, columns: 17 }, variants: { id: 2, rows: 100, columns: 15 }, history: { id: 3, rows: 100, columns: 23 }, weights: { id: 4, rows: 100, columns: 7 } },
  };
}

describe('tracker parser and sparse operations', () => {
  it('keeps variant identity exact even when exercise names repeat', () => {
    const tracker = parseTracker(fixture());
    expect(tracker.positions).toHaveLength(2);
    expect(tracker.positions.map(p => p.variants.map(v => v.id))).toEqual([['v1'], ['v2']]);
  });

  it('groups descriptive A/B rows for one legacy slot without grouping unrelated exercise names', () => {
    const raw = fixture();
    raw.plan[7] = [...raw.plan[7]];
    raw.plan[7][0] = 'A';
    raw.plan[7][1] = 'Poniedziałek';
    raw.plan.push(['A', 'Poniedziałek', 1, 'Rozpiętki', '', 3, '10', 'v3']);
    raw.variants.push(['v3', 'AKTYWNY', 'Rozpiętki', '', 'A', 'Plan']);
    const tracker = parseTracker(raw);
    expect(tracker.positions.map(position => [position.id, position.variants.map(item => item.id)])).toEqual([
      ['position:A:v1', ['v1', 'v2']], ['position:A:v3', ['v3']],
    ]);
  });

  it('finds active options kept only in the variants tab and includes an active primary with a blank mode', () => {
    const raw = fixture();
    raw.variants[6][4] = '';
    raw.variants[6][5] = '';
    raw.variants.push(['v3', 'AKTYWNY', 'WYCISKANIE', 'Wariant B', 'A', 'Plan'],
      ['expired', 'HISTORYCZNY', 'Wyciskanie', 'Wariant C', 'A', 'Plan'],
      ['free', 'AKTYWNY', 'Wyciskanie', 'Freestyle', 'A', 'Freestyle']);
    expect(parseTracker(raw).positions.map(position => position.variants.map(item => item.id))).toEqual([['v1', 'v3'], ['v2']]);

    raw.plan.push(['A', 'Poniedziałek', 2, 'Wyciskanie', '', 3, '10', 'v4']);
    raw.variants.push(['v4', 'AKTYWNY', 'Wyciskanie', '', 'A', 'Plan']);
    const ambiguous = parseTracker(raw);
    expect(ambiguous.positions.map(position => position.variants.map(item => item.id))).toEqual([['v1'], ['v2'], ['v4']]);
    expect(ambiguous.warnings).toContain('1 aktywnych wariantów bez jednoznacznego powiązania z pozycją planu.');
  });

  it('rejects a second plan workout on the same date even with another plan', () => {
    const raw = fixture();
    raw.history = rows(historyHeaders, [1, '2026-12-01', 'old', 'Plan', 'A', 'v1', '=FORMULA', 'kg']);
    const p = parseTracker(raw).positions[1];
    expect(() => trackerChanges(raw, { kind: 'workout', workout: {
      id: 'new', date: '2026-12-01', day: 'B', positions: [p],
      results: { [p.id]: { variantId: 'v2', sets: [{ kg: 40, reps: 8, rir: 2 }], settings: '', notes: '' } },
    } })).toThrow(/zapisano już sesję/);
  });

  it('allows one weight per date and checks expected values on replacement', () => {
    const raw = fixture();
    const first = trackerChanges(raw, { kind: 'weight', weight: { date: '2026-12-01', kg: 75, note: '' } });
    expect(first.requests.length).toBeGreaterThan(0);
    raw.weights = rows(weightHeaders, ['2026-12-01', 75, '=FORMULA', '=FORMULA', '=FORMULA', '=FORMULA', '']);
    expect(() => trackerChanges(raw, { kind: 'weight', weight: { date: '2026-12-01', kg: 76, note: '' } })).toThrow(/zmienił się/);
    expect(trackerChanges(raw, { kind: 'weight', expected: { date: '2026-12-01', kg: 75, note: '' }, weight: { date: '2026-12-01', kg: 76, note: 'updated' } }).requests).toHaveLength(2);
  });

  it('retains the identity and archiving state when editing a plan', () => {
    const raw = fixture();
    raw.plan[6]![13] = 'position:A:v1'; raw.plan[5]![13] = 'fit_position_id'; raw.plan[5]![14] = 'fit_muscle'; raw.plan[5]![15] = 'fit_goal'; raw.plan[5]![16] = 'fit_archived';
    raw.variants[5]![11] = 'fit_position_id'; raw.variants[5]![12] = 'fit_equipment'; raw.variants[5]![13] = 'fit_load_type'; raw.variants[5]![14] = 'fit_increment';
    raw.plan[6]![16] = true;
    const archived = parseTracker(raw).positions[0];
    expect(archived.archived).toBe(true);
    expect(trackerChanges(raw, { kind: 'plan', expected: archived, position: { ...archived, name: 'Changed' } }).requests.length).toBeGreaterThan(0);
  });

  it('links a new replacement without writing over J, K or the legacy history', () => {
    const raw = fixture();
    raw.plan[5].push('fit_position_id', 'fit_muscle', 'fit_goal', 'fit_archived');
    raw.variants[5].push('fit_position_id', 'fit_equipment', 'fit_load_type', 'fit_increment');
    raw.history = rows(historyHeaders, [1, '2026-03-19', 'archive', 'Freestyle', 'A', 'v1', '45 kg × 5', 'kg', 45, 5]);
    const previous = parseTracker(raw).positions[0];
    const replacement = { ...previous.variants[0], id: 'alternative', label: 'B', name: 'Wariant B' };
    const workout = {
      id: 'session-new', date: '2026-03-20', day: 'A', positions: [{ ...previous, variants: [...previous.variants, replacement] }],
      results: { [previous.id]: { variantId: replacement.id, sets: [{ kg: 22.75, reps: 8, rir: 2, note: 'Dobra technika' }], settings: 'Pozycja 3', notes: '' } },
    };
    const change = trackerChanges(raw, { kind: 'workout', workout });
    expect(change.verify(raw)).toBe(false);
    const edits = change.requests as { updateCells: { start: { sheetId: number; rowIndex: number; columnIndex: number }; rows: { values: { userEnteredValue?: { numberValue?: number; stringValue?: string; boolValue?: boolean } }[] }[] } }[];
    expect(edits.some(({ updateCells: { start } }) => start.sheetId === 1 && [9, 10].includes(start.columnIndex))).toBe(false);
    expect(edits.some(({ updateCells: { start } }) => start.sheetId === 3 && start.rowIndex === 6)).toBe(false);
    const tables = { 1: raw.plan, 2: raw.variants, 3: raw.history, 4: raw.weights };
    for (const { updateCells: { start, rows } } of edits) {
      const { rowIndex, columnIndex, sheetId } = start;
      const table = tables[sheetId as keyof typeof tables];
      table[rowIndex] ??= [];
      const value = rows[0].values[0].userEnteredValue;
      table[rowIndex][columnIndex] = value?.numberValue ?? value?.stringValue ?? value?.boolValue ?? null;
    }
    expect(change.verify(raw)).toBe(true);
    expect(trackerChanges(raw, { kind: 'workout', workout }).requests).toEqual([]);
    const updated = parseTracker(raw);
    expect(updated.positions[0].variants.map(item => item.id)).toEqual(['v1', 'alternative']);
    expect(updated.history[0].mode).toBe('Freestyle');
    expect(strengthProgress(updated.history, 'v1', previous).series).toEqual([]);
    expect(strengthProgress(updated.history, 'alternative', previous).series[0]).toMatchObject({ bestKg: 22.75, bestReps: 8 });
  });

  it('liczy średnią z siedmiu pomiarów pomimo przerw między datami', () => {
    const weights = [1, 3, 5, 6, 11, 12, 21].map((day, i) => ({ kg: 68 + i, date: '2026-03-' + String(day).padStart(2, '0'), note: '' }));
    const points = weightTrend([...weights].reverse());
    expect(points.slice(0, 6).every(item => item.mean7 === null)).toBe(true);
    expect(points[6]).toMatchObject({ date: '2026-03-21', mean7: 71 });
  });
});
