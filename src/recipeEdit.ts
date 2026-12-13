import { convertIngredientAmount, emptyMacro, ingredientMacro, macroKeys, type Ingredient, type Macro } from './nutrition';
import type { Recipe, RecipeIngredient } from './recipes';

const ingredientFields = [
  'id', 'name', 'unit', 'basisAmount', 'basisUnit', 'optional', 'note', 'stage', 'section',
] as const;

const sameDetails = (a: RecipeIngredient, b: RecipeIngredient) =>
  ingredientFields.every(key => a[key] === b[key]) && macroKeys.every(key => a.macro[key] === b.macro[key]) &&
  a.equivalent?.amount === b.equivalent?.amount && a.equivalent?.unit === b.equivalent?.unit;
const sameIngredient = (a: RecipeIngredient, b: RecipeIngredient) => a.amount === b.amount && sameDetails(a, b);

function validAmount(amount: number | null): amount is number {
  return typeof amount === 'number' && Number.isFinite(amount) && amount > 0;
}

function clearStageAmounts(stage: string | undefined): string | undefined {
  if (!stage) return stage;
  return stage.replace(/\d+(?:[,.]\d+)?\s*(?:g|kg|ml|l|szt\.?)\s*[:–-]?\s*(?:na\s+)?(?=krok\s+\d)/giu, '').trim();
}

export function recipeMacroPreview(ingredients: RecipeIngredient[]): { macro: Macro; incomplete: boolean } {
  let incomplete = false;
  const contributions = ingredients.filter(ingredient => !(ingredient.optional && ingredient.amount === null))
    .map(ingredient => validAmount(ingredient.amount) ? ingredientMacro(ingredient) : emptyMacro());
  const macro = emptyMacro();
  for (const key of macroKeys) {
    const values = contributions.map(item => item[key]).filter((value): value is number => value !== null && value >= 0);
    if (values.length < contributions.length) incomplete = true;
    if (values.length) {
      const total = values.reduce((sum, value) => sum + value, 0);
      if (Number.isFinite(total)) macro[key] = total;
      else incomplete = true;
    }
  }
  return { macro, incomplete };
}

export function applyRecipeIngredients(recipe: Recipe, ingredients: RecipeIngredient[], finalGrams?: number | null): Recipe {
  if (!ingredients.length) throw new RangeError('Przepis musi zawierać co najmniej jeden składnik.');
  if (finalGrams != null && (!Number.isFinite(finalGrams) || finalGrams <= 0)) throw new RangeError('Masa gotowego dania musi być większa od zera.');

  const unmatched = [...recipe.ingredients];
  const matchedOriginals: Array<RecipeIngredient | undefined> = [];
  for (const ingredient of ingredients) {
    let index = unmatched.findIndex(original => original.id === ingredient.id && sameIngredient(original, ingredient));
    if (index < 0) index = unmatched.findIndex(original => sameDetails(original, ingredient));
    const original = index < 0 ? undefined : unmatched.splice(index, 1)[0];
    matchedOriginals.push(original);
    if ((!original || original.amount !== ingredient.amount) && !validAmount(ingredient.amount)) {
      throw new RangeError('Ilość składnika musi być skończoną liczbą większą od zera.');
    }
  }

  const changed = ingredients.length !== recipe.ingredients.length || ingredients.some((ingredient, index) => {
    const original = recipe.ingredients[index];
    return !original || !sameIngredient(original, ingredient);
  });
  if (!changed) return finalGrams === undefined || finalGrams === recipe.finalGrams ? recipe : { ...recipe, finalGrams };

  const normalized = ingredients.map((ingredient, index) => {
    const original = matchedOriginals[index];
    return original && original.amount !== ingredient.amount
      ? { ...ingredient, stage: clearStageAmounts(ingredient.stage) }
      : ingredient;
  });
  const preview = recipeMacroPreview(normalized);
  return { ...recipe, ingredients: normalized, macro: preview.macro, macroIncomplete: preview.incomplete || undefined, finalGrams: finalGrams ?? null };
}

export function recipeIngredientFromProduct(product: Ingredient, previous?: RecipeIngredient): RecipeIngredient {
  const sameProduct = previous?.id === product.id;
  return {
    ...product,
    amount: previous ? convertIngredientAmount(previous, product.unit) : product.amount,
    ...(previous?.stage ? { stage: sameProduct ? previous.stage : clearStageAmounts(previous.stage) } : {}),
    ...(previous?.section ? { section: previous.section } : {}),
  };
}
