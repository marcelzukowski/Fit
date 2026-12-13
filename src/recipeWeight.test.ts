import { describe, expect, it } from 'vitest';
import type { Macro } from './nutrition';
import type { Recipe, RecipeIngredient } from './recipes';
import { estimateRecipeWeight, recipeWeight } from './recipeWeight';

const macro: Macro = { kcal: 1, protein: 1, carbs: 1, fat: 1 };
const item = (overrides: Partial<RecipeIngredient> = {}): RecipeIngredient => ({
  id: 'item', name: 'Flour', amount: 100, unit: 'g', basisAmount: 100, basisUnit: 'g', macro, ...overrides,
});
const recipe = (overrides: Partial<Recipe> = {}): Recipe => ({
  id: 'r', name: 'Recipe', category: 'Main', description: '', batch: 2, portionLabel: 'portion',
  finalGrams: null, macro, ingredients: [item()], steps: [], ...overrides,
});

describe('recipe weight estimator', () => {
  it('uses a positive finite authoritative whole-batch weight per batch portion', () => {
    expect(recipeWeight(recipe({ finalGrams: 840, batch: 4 }))).toEqual({ gramsPerPortion: 210, estimated: false });
  });

  it('falls back from invalid final weight and sums already cooked measured ingredients', () => {
    expect(recipeWeight(recipe({ finalGrams: Number.NaN, ingredients: [item(), item({ id: 'x', amount: 75 })] })))
      .toEqual({ gramsPerPortion: 175, estimated: true });
  });

  it('estimates dry pasta cooked yield only when both dry form and cooking are explicit', () => {
    const ingredients = [item({ name: 'Pasta', unit: 'g suchego', amount: 80 })];
    expect(estimateRecipeWeight({ ingredients, steps: [{ number: 1, title: 'Cook', text: 'Boil the pasta and drain it.' }] })).toBeCloseTo(184);
    expect(estimateRecipeWeight({ ingredients, steps: [{ number: 1, title: 'Serve', text: 'Serve with sauce.' }] })).toBe(80);
  });

  it('estimates dry rice and avoids counting listed cooking water twice', () => {
    const ingredients = [item({ name: 'Rice', unit: 'g suchego', amount: 60 }), item({ id: 'water', name: 'Water', amount: 120, unit: 'ml' })];
    expect(estimateRecipeWeight({ ingredients, steps: [{ number: 1, title: 'Cook', text: 'Cook the rice until tender.' }] })).toBeCloseTo(162);
  });

  it('declines an ambiguous soup liquid amount around a cooked grain', () => {
    const ingredients = [item({ name: 'Rice', unit: 'g suchego', amount: 60 }), item({ id: 'water', name: 'Water', amount: 500, unit: 'ml' })];
    expect(estimateRecipeWeight({ ingredients, steps: [{ number: 1, title: 'Soup', text: 'Cook the rice in broth to make soup.' }] })).toBeUndefined();
  });

  it('applies sourced cooking yields to named raw meats and leaves cooked weights alone', () => {
    const steps = [{ number: 1, title: 'Cook', text: 'Cook until done.' }];
    expect(estimateRecipeWeight({ ingredients: [item({ name: 'Ground beef', amount: 200 })], steps })).toBe(150);
    expect(estimateRecipeWeight({ ingredients: [item({ name: 'Fish fillet', amount: 200 })], steps })).toBe(140);
    expect(estimateRecipeWeight({ ingredients: [item({ name: 'Pierś z kurczaka', amount: 200 })], steps })).toBe(146);
    expect(estimateRecipeWeight({ ingredients: [item({ name: 'Pierś z kurczaka, pieczona', amount: 200 })], steps })).toBe(200);
  });

  it('prefers explicit equivalences and estimates common kitchen measures', () => {
    const ingredients = [
      item({ name: 'Egg', amount: 2, unit: 'piece', equivalent: { amount: 60, unit: 'g' }, basisAmount: 1, basisUnit: 'piece' }),
      item({ id: 'water', name: 'Water', amount: 50, unit: 'ml' }),
    ];
    expect(estimateRecipeWeight({ ingredients, steps: [] })).toBe(170);
    expect(estimateRecipeWeight({ ingredients: [
      item({ name: 'Jajko', amount: 1, unit: 'szt.' }),
      item({ name: 'Czosnek', amount: 2, unit: 'ząbki' }),
      item({ name: 'Mleko 1,5%', amount: 50, unit: 'ml' }),
      item({ name: 'Oliwa', amount: 1, unit: 'łyżeczka' }),
    ], steps: [] })).toBeCloseTo(112.1);
    expect(estimateRecipeWeight({ ingredients: [item({ name: 'Unspecified liquid', amount: 50, unit: 'ml' })], steps: [] })).toBeUndefined();
  });

  it('skips only unmeasured optional ingredients and rejects unknown required amounts', () => {
    expect(estimateRecipeWeight({ ingredients: [item(), item({ id: 'optional', amount: null, optional: true })], steps: [] })).toBe(100);
    expect(estimateRecipeWeight({ ingredients: [item(), item({ name: 'Sól', amount: null, unit: 'do smaku' })], steps: [] })).toBe(100);
    expect(estimateRecipeWeight({ ingredients: [item({ amount: null })], steps: [] })).toBeUndefined();
    expect(estimateRecipeWeight({ ingredients: [item({ amount: 10, unit: 'piece' })], steps: [] })).toBeUndefined();
  });
});
