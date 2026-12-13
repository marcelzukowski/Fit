import { describe, expect, it } from 'vitest';
import type { Ingredient, Macro } from './nutrition';
import type { Recipe, RecipeIngredient } from './recipes';
import { applyRecipeIngredients, recipeIngredientFromProduct, recipeMacroPreview } from './recipeEdit';

const macro = (kcal: number | null, protein: number | null = 10, carbs: number | null = 20, fat: number | null = 5): Macro => ({ kcal, protein, carbs, fat });
const item = (overrides: Partial<RecipeIngredient> = {}): RecipeIngredient => ({
  id: 'oats', name: 'Oats', amount: 50, unit: 'g', basisAmount: 100, basisUnit: 'g',
  macro: macro(380), stage: '20 g na krok 1 / 30 g na krok 2', section: 'Dough', ...overrides,
});
const recipe = (ingredients = [item()]): Recipe => ({
  id: 'recipe-1', name: 'Bread', category: 'Main', description: 'Desc', batch: 2,
  portionLabel: 'slice', finalGrams: 500, macro: macro(900), ingredients,
  steps: [{ number: 1, title: 'Mix', text: 'Mix well' }], image: 'bread.jpg',
});

describe('recipe edit helpers', () => {
  it('keeps recipe metadata and authoritative macro on a no-op', () => {
    const original = recipe();
    const result = applyRecipeIngredients(original, original.ingredients);
    expect(result).toBe(original);
    expect(result).toMatchObject({ id: original.id, name: original.name, steps: original.steps, image: original.image });
    expect(result.macro).toEqual(original.macro);
    expect(result.finalGrams).toBe(500);
  });

  it('recomputes macro and clears final grams on a quantity edit while retaining step associations', () => {
    const original = recipe();
    const result = applyRecipeIngredients(original, [item({ amount: 100 })]);
    expect(result.finalGrams).toBeNull();
    expect(result.macro).toEqual(macro(380));
    expect(result.ingredients[0].stage).toBe('krok 1 / krok 2');
    expect(result.ingredients[0].section).toBe('Dough');
    expect(result.steps).toEqual(original.steps);
  });

  it('can update or clear measured batch weight without changing ingredients or macro', () => {
    const original = recipe();
    expect(applyRecipeIngredients(original, original.ingredients, 420)).toEqual({ ...original, finalGrams: 420 });
    expect(applyRecipeIngredients(original, original.ingredients, null)).toEqual({ ...original, finalGrams: null });
    expect(() => applyRecipeIngredients(original, original.ingredients, 0)).toThrow(RangeError);
  });

  it('allows an unchanged legacy ingredient with unknown amount and macro', () => {
    const legacy = item({ amount: null, macro: macro(null, 10, null, 5) });
    const result = applyRecipeIngredients(recipe([legacy]), [legacy]);
    expect(result.finalGrams).toBe(500);
    expect(result.ingredients[0].amount).toBeNull();
  });

  it('matches duplicate legacy ingredient IDs independently', () => {
    const first = item({ amount: null, macro: macro(null) });
    const second = item({ amount: 40, macro: macro(200), section: 'Filling' });
    const original = recipe([first, second]);
    expect(applyRecipeIngredients(original, [first, second])).toBe(original);
  });

  it('rejects additions and edited quantities without a positive finite amount', () => {
    expect(() => applyRecipeIngredients(recipe(), [])).toThrow(RangeError);
    expect(() => applyRecipeIngredients(recipe(), [item({ amount: null })])).toThrow(RangeError);
    expect(() => applyRecipeIngredients(recipe(), [item({ amount: 0 })])).toThrow(RangeError);
    expect(() => applyRecipeIngredients(recipe(), [item({ amount: Number.NaN })])).toThrow(RangeError);
    expect(() => applyRecipeIngredients(recipe(), [item({ id: 'new', amount: null })])).toThrow(RangeError);
  });

  it('returns known macro values while marking an incomplete preview', () => {
    const preview = recipeMacroPreview([
      item({ macro: macro(200, 10, null, 4) }),
      item({ id: 'unknown', amount: null, macro: macro(null, null, null, null) }),
    ]);
    expect(preview.macro).toEqual({ kcal: 100, protein: 5, carbs: null, fat: 2 });
    expect(preview.incomplete).toBe(true);
  });

  it('does not present negative macro contributions as valid totals', () => {
    const preview = recipeMacroPreview([item({ macro: macro(-1, 10, 20, 5) })]);
    expect(preview.macro.kcal).toBeNull();
    expect(preview.macro.protein).toBe(5);
    expect(preview.incomplete).toBe(true);
  });

  it('uses product details on replacement, carrying only the recipe association', () => {
    const previous = item({ note: 'old note', amount: 90 });
    const product: Ingredient = {
      id: 'flour', name: 'Flour', amount: 30, unit: 'g', basisAmount: 100, basisUnit: 'g',
      macro: macro(360), note: 'product note',
    };
    const replacement = recipeIngredientFromProduct(product, previous);
    expect(replacement).toMatchObject({ id: 'flour', amount: 90, note: 'product note', section: 'Dough', stage: 'krok 1 / krok 2' });
    expect(replacement.note).not.toBe(previous.note);
    expect(recipeIngredientFromProduct({ ...product, unit: 'ml' }, previous).amount).toBeNull();
  });
});
