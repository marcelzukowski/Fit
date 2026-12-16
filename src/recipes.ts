import { parseNumber, type Ingredient, type Macro } from './nutrition';

export type Cell = string | number | boolean | null;
export type Row = Cell[];
export type Tab = { id: number; title: string; rows: number; columns: number };
export type Step = { number: number; title: string; text: string };
export type RecipeIngredient = Ingredient & { stage?: string; section?: string };
export type Recipe = {
  id: string;
  name: string;
  category: string;
  description: string;
  batch: number;
  portionLabel: string;
  finalGrams: number | null;
  macro: Macro;
  macroIncomplete?: boolean;
  ingredients: RecipeIngredient[];
  steps: Step[];
  image?: string;
};
export type Book = { recipes: Recipe[]; products: Ingredient[]; warnings: string[]; invalidRecipeIds?: string[] };
export const text = (value: Cell | undefined) => typeof value === 'string' ? value.trim() : value == null ? '' : String(value);
export const macro = (cells: (Cell | undefined)[]): Macro => ({
  kcal: parseNumber(cells[0]), protein: parseNumber(cells[1]), carbs: parseNumber(cells[2]), fat: parseNumber(cells[3]),
});
export const quote = (title: string) => "'" + title.replaceAll("'", "''") + "'";

/** Read the explicit per-portion summary, when the recipe tab has one. */
export function parseRecipeSummary(rows: Row[]): { portionLabel: string; macro: Macro } | null {
  const index = rows.findIndex(row => /^porcja$/i.test(text(row[0]))
    && /^kcal$/i.test(text(row[1])) && /^białko(?:\s*\[g\])?$/i.test(text(row[2]))
    && /^węglowodany(?:\s*\[g\])?$/i.test(text(row[3])) && /^tłuszcz(?:\s*\[g\])?$/i.test(text(row[4])));
  if (index < 0) return null;
  const values = rows[index + 1] ?? [];
  return { portionLabel: text(values[0]), macro: macro(values.slice(1, 5)) };
}

export function recipeIndex(rows: Row[], formulas: Row[], tabs: Tab[]) {
  if (text(rows[2]?.[0]) !== 'Danie' || text(rows[2]?.[7]) !== 'Kategoria') {
    throw new Error('Spis przepisów: nieoczekiwany nagłówek w wierszu 3.');
  }
  const byId = new Map(tabs.map(tab => [String(tab.id), tab]));
  const ids = new Set<string>();
  const warnings: string[] = [];
  const records = rows.slice(3).flatMap((row, i) => {
    const name = text(row[0]);
    const category = text(row[7]);
    if (!name || !category) return [];
    const id = text(formulas[i + 3]?.[0]).match(/#gid=(\d+)/i)?.[1];
    const formulaTab = text(formulas[i + 3]?.[2]).match(/^='((?:[^']|'')+)'!/u)?.[1]?.replaceAll("''", "'");
    const tab = id ? byId.get(id) : tabs.find(item => item.title === (formulaTab ?? name));
    if (!tab) {
      warnings.push('Spis przepisów, wiersz ' + (i + 4) + ': brak powiązanej zakładki.');
      return [];
    }
    const key = String(tab.id);
    if (ids.has(key)) return [];
    ids.add(key);
    return [{ id: key, name, category, tab: tab.title, portionLabel: text(row[1]), macro: macro(row.slice(2, 6)), batchLabel: text(row[6]) }];
  });
  return { records, warnings };
}

export function parseProducts(rows: Row[]): Ingredient[] {
  const header = rows[2];
  if (text(header?.[0]) !== 'ID' || text(header?.[4]) !== 'Baza makro' || text(header?.[11]) !== 'Dzielnik') {
    throw new Error('Baza składników: nieoczekiwany nagłówek w wierszu 3.');
  }
  const known = new Set<string>();
  return rows.slice(3).flatMap(row => {
    const id = text(row[0]);
    const name = text(row[1]);
    if (!id || !name) return [];
    if (known.has(id)) throw new Error('Baza składników zawiera powtórzony identyfikator.');
    known.add(id);
    const basis = text(row[4]).toLowerCase();
    const prefix = basis.match(/^\s*(\d+(?:[,.]\d+)?)\s*/);
    const basisUnit = basis.slice(prefix?.[0].length ?? 0).match(/^(kg|ml|l|g|szt(?:uka|uki)?\.?|łyżeczka|łyżka|ząbek|opak\.|porcja)(?=[\s.]|$)/)?.[0] ?? '';
    const explicit = basis.match(/[=≈]\s*(\d+(?:[,.]\d+)?)\s*(kg|ml|g|l)(?=\s|$)/);
    const equivalent = explicit && parseNumber(explicit[1]);
    return [{
      id, name, amount: parseNumber(row[11]) ?? parseNumber(prefix?.[1]), unit: basisUnit,
      basisAmount: parseNumber(row[11]) ?? parseNumber(prefix?.[1]), basisUnit,
      macro: macro(row.slice(5, 9)), note: [basis, text(row[10])].filter(Boolean).join(' · '),
      ...(explicit && equivalent && equivalent > 0 ? { equivalent: { amount: equivalent, unit: explicit[2] } } : {}),
    }];
  });
}

export function parseRecipeSteps(rows: Row[], ingredientHeader: number): Step[] {
  const stepsHeader = rows.findIndex((row, index) => index > ingredientHeader && /^przygotowanie\s*$/i.test(text(row[0])));
  const steps: Step[] = [];
  const add = (number: number, instruction: string) => {
    const body = instruction.trim();
    if (Number.isSafeInteger(number) && number > 0 && body && !/BRAK TREŚCI W ORYGINALE/i.test(body)
      && !steps.some(step => step.number === number)) {
      steps.push({ number, title: 'Krok ' + number, text: body });
    }
  };
  if (stepsHeader >= 0) {
    for (const row of rows.slice(stepsHeader + 1)) {
      const first = text(row[0]);
      const second = text(row[1]);
      if (!first && !second) continue;
      const number = parseNumber(row[0]);
      if (number != null && Number.isInteger(number) && number > 0 && second) {
        add(number, second);
        continue;
      }
      const inline = first.match(/^(?:Krok\s+)?(\d+)\s*(?:[—–•:-]|\.(?=\s))\s*(.+)$/is);
      if (inline) {
        add(Number(inline[1]), inline[2]);
        continue;
      }
      // A new labeled section ends the preparation list.
      if (first && !/^\d+$/.test(first)) break;
    }
  }
  if (!steps.length) {
    for (const row of rows.slice(ingredientHeader + 1)) {
      for (const match of text(row[8]).matchAll(/(?:^|\n)\s*(?:Krok\s+)?(\d+)\s*(?:[•:–—-]|\.(?=\s))\s*([\s\S]*?)(?=\n\s*(?:Krok\s+)?\d+\s*(?:[•:–—-]|\.(?=\s))|$)/gi)) {
        add(Number(match[1]), match[2]);
      }
    }
  }
  return steps.sort((a, b) => a.number - b.number);
}

export function parseRecipe(record: ReturnType<typeof recipeIndex>['records'][number], rows: Row[], products: Map<string, Ingredient>): Recipe {
  const header = rows.findIndex(row => /^składnik$/i.test(text(row[0])) && /jednostka/i.test(text(row[2])));
  if (header < 0) throw new Error('brak tabeli składników');
  const batch = parseNumber(rows[1]?.[7]) ?? parseNumber(record.batchLabel.match(/^\d+(?:[,.]\d+)?/)?.[0]);
  if (batch == null || batch <= 0) throw new Error('brak liczby porcji batcha');
  const stepsHeader = rows.findIndex((row, index) => index > header && /^przygotowanie\s*$/i.test(text(row[0])));
  const steps = parseRecipeSteps(rows, header);
  const ingredients: RecipeIngredient[] = [];
  let previousWasItem = false;
  for (const row of rows.slice(header + 1, stepsHeader < 0 ? undefined : stepsHeader)) {
    const name = text(row[0]);
    const unit = text(row[2]);
    const id = text(row[6]);
    if (!name || (!unit && !id && row[1] == null)) {
      if (previousWasItem) break;
      continue;
    }
    previousWasItem = true;
    const product = products.get(id);
    const batchAmount = parseNumber(row[1]);
    const note = text(row[5]);
    ingredients.push({
      id: id || 'recipe-' + record.id + '-' + ingredients.length, name, unit,
      amount: parseNumber(row[3]) ?? (batchAmount == null ? null : batchAmount / batch),
      basisAmount: product?.basisAmount ?? null, basisUnit: product?.basisUnit ?? '',
      macro: product?.macro ?? macro([]), note, equivalent: product?.equivalent, optional: /opcjonal/i.test(note + ' ' + unit),
      stage: text(row[7]), section: text(row[4]),
    });
  }
  if (!ingredients.length) throw new Error('pusta tabela składników');
  const finalGrams = rows.flatMap(row => /^masa końcowa(?: \[g\])?$/i.test(text(row[0])) ? [parseNumber(row[1])] : []).find(value => value != null && value > 0) ?? null;
  const summary = parseRecipeSummary(rows);
  return { ...record, ...(summary ? {
    portionLabel: summary.portionLabel || record.portionLabel,
    macro: summary.macro,
    macroIncomplete: Object.values(summary.macro).some(value => value == null) || undefined,
  } : {}), batch, description: text(rows[4]?.[0]), finalGrams, steps, ingredients };
}

export function ingredientsForStep(recipe: Recipe, step: Step) {
  return recipe.ingredients.filter(item => {
    if (!item.stage || /^(brak|nie\s)/i.test(item.stage)) return false;
    const numbers = [...item.stage.matchAll(/krok(?:i|u)?\s*(\d+)((?:\s*[,i/]\s*\d+)*)/gi)]
      .flatMap(match => [Number(match[1]), ...Array.from(match[2].matchAll(/\d+/g), number => Number(number[0]))]);
    return numbers.includes(step.number);
  });
}
