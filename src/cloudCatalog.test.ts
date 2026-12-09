import { describe, expect, it } from 'vitest';
import { applyCloudOperation, cloudData, encodeCloud } from './cloudRecords';
import { emptyMacro } from './nutrition';
import { addBookProduct, applyDemo, makeWorkspace } from './workspace';
import type { Recipe } from './recipes';

const product = {
  id: 'local-product-1', name: 'Owoc testowy', amount: 100, unit: 'g', basisAmount: 100, basisUnit: 'g',
  macro: { kcal: 42, protein: 1, carbs: 10, fat: 0 },
};
const recipe: Recipe = {
  id: 'recipe-meal-1', name: 'Deser testowy', category: 'Desery', description: '', batch: 1,
  portionLabel: '1 porcja', finalGrams: null, macro: { kcal: 42, protein: 1, carbs: 10, fat: 0 },
  ingredients: [{ ...product, id: 'recipe-ingredient-1' }], steps: [],
};
const meal = {
  id: 'meal-1', date: '2026-12-09', time: '12:00', mealType: 'Deser', sourceType: 'recipe', recipeId: recipe.id,
  name: recipe.name, portions: 1, original: { ingredients: recipe.ingredients, macro: recipe.macro }, ingredients: recipe.ingredients,
  macro: recipe.macro, modified: false, createdAt: '2026-12-09T11:00:00Z', updatedAt: '2026-12-09T11:00:00Z',
};

describe('lokalny katalog w Fit', () => {
  it('dodaje produkt bez zmiany istniejących danych i akceptuje ponowienie tego samego identyfikatora', () => {
    const book = makeWorkspace('demo').book;
    const next = addBookProduct(book, product);
    expect(next.products.slice(0, book.products.length)).toEqual(book.products);
    expect(next.products.at(-1)).toEqual(product);
    expect(addBookProduct(next, product)).toBe(next);
    expect(() => addBookProduct(next, { ...product, name: 'Inny produkt' })).toThrow(/identyfikator/i);
    expect(() => addBookProduct(next, { ...product, id: 'bad-basis', basisAmount: 0 })).toThrow();
    expect(() => addBookProduct(next, { ...product, id: 'unknown-macro', macro: { ...emptyMacro(), kcal: 1 } })).toThrow();
  });

  it('zapisuje deser i powiązany posiłek razem, a ponowienie nie dubluje przepisu', () => {
    const state = makeWorkspace('demo');
    const payload = { role: 'diary' as const, operations: [{ kind: 'meal' as const, id: meal.id, expected: null, next: meal }], recipe };
    const demoNext = { ...state, ...applyDemo(state, payload) };
    const cloudNext = applyCloudOperation(cloudData(state), payload);
    expect(demoNext.book.recipes.at(-1)).toEqual(recipe);
    expect(demoNext.diary.meals.find(item => item.id === meal.id)?.recipeId).toBe(recipe.id);
    expect(cloudNext.book.recipes.at(-1)).toEqual(recipe);
    expect(cloudNext.diary.meals.find(item => item.id === meal.id)?.recipeId).toBe(recipe.id);
    expect(encodeCloud(cloudNext).filter(record => record.kind === 'recipe' && record.id === recipe.id)).toHaveLength(1);
    const replay = applyCloudOperation(cloudNext, payload);
    expect(replay.book.recipes.filter(item => item.id === recipe.id)).toHaveLength(1);
    expect(replay.diary.meals.filter(item => item.id === meal.id)).toHaveLength(1);
  });

  it('rejects an unlinked or conflicting recipe identity without changing either record set', () => {
    const state = makeWorkspace('demo');
    const unlinked = { role: 'diary' as const, operations: [{ kind: 'meal' as const, id: meal.id, expected: null, next: meal }], recipe: { ...recipe, id: 'other-id' } };
    expect(() => applyDemo(state, unlinked)).toThrow(/powiązany/i);
    const colliding = { ...state, book: { ...state.book, recipes: [...state.book.recipes, { ...recipe, id: 'recipe-meal-1', description: 'inne dane' }] } };
    const payload = { role: 'diary' as const, operations: [{ kind: 'meal' as const, id: meal.id, expected: null, next: meal }], recipe };
    expect(() => applyDemo(colliding, payload)).toThrow(/identyfikator/i);
    expect(colliding.diary.meals.some(item => item.id === meal.id)).toBe(false);
  });
});
