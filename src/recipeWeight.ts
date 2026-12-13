import { convertIngredientAmount, type RecipeWeight } from './nutrition';
import type { Recipe, RecipeIngredient } from './recipes';

const finitePositive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const key = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replaceAll('ł', 'l').trim();

function isWater(item: RecipeIngredient): boolean {
  return /^(water|woda|filtered water|boiling water)\b/.test(key(item.name));
}

function estimatedIngredientGrams(item: RecipeIngredient, amount: number): number | undefined {
  const unit = key(item.unit);
  const name = key(item.name);
  const measured = convertIngredientAmount(item, 'g');
  if (measured !== null) return measured;
  if (/^g(?:\s*\(| po odsaczeniu$)/.test(unit)) return amount;

  // Edible reference weights for a chicken egg and a garlic clove.
  // https://www.fao.org/fileadmin/templates/food_composition/documents/upload/StudyGuideEquestionsrevised1July2011.pdf#page=147
  // https://www.ars.usda.gov/ARSUserFiles/80400535/Data/SR/SR28/reports/sr28fg11.pdf#page=779
  if (/^(jajk[oa]|(?:chicken )?eggs?)\b/.test(name) && /^(szt\.?|sztuk[ai]?|pieces?)$/.test(unit)) return 50 * amount;
  if (/^(czosnek|garlic)\b/.test(name) && /^(zab(?:ek|ki|kow)|cloves?)$/.test(unit)) return 3 * amount;
  if (unit === 'szczypta' && /^(sol|pieprz|przypraw|cynamon)/.test(name)) return 0.3 * amount;

  // Use approximate densities only for recognizable ingredients and standard spoon volumes.
  // https://www.fao.org/fileadmin/templates/food_composition/documents/density_DB_v2_0_01.pdf
  // https://www.fao.org/4/y5432e/y5432e04.htm
  const ml = convertIngredientAmount(item, 'ml')
    ?? (/^lyzecz/.test(unit) ? amount * 5 : /^lyz(?:k|e)/.test(unit) ? amount * 15 : /^ml\b/.test(unit) ? amount : undefined);
  if (ml === undefined) return undefined;
  if (isWater(item) || /^(bulion|ocet|sok|sriracha|ekstrakt waniliowy)\b/.test(name)) return ml;
  if (/^(mleko|milk)\b/.test(name) && !/prosz|powder|zageszcz|condensed/.test(name)) return ml * 1.03;
  if (/^(mleczko kokosowe|coconut milk)\b/.test(name)) return ml * 0.96;
  if (/^napoj (sojowy|owsiany|migdalowy|kokosowy|ryzowy)\b/.test(name)) return ml;
  if (/^(olej|oliwa|olive oil|vegetable oil)\b/.test(name)) return ml * 0.92;
  if (/^majonez\b/.test(name)) return ml * (/light|lekki/.test(name) ? 1 : 0.91);
  if (/^sos sojowy\b/.test(name)) return ml * 1.12;
  if (/^(cynamon|cinnamon)\b/.test(name)) return ml * 0.56;
  return undefined;
}

function isDryGrain(item: RecipeIngredient): 'pasta' | 'rice' | undefined {
  const name = key(item.name);
  const dryCue = /suchego|suchy|dry|uncooked|nieugotowan/.test(key(item.unit + ' ' + item.name));
  if (!dryCue) return undefined;
  if (/pasta|makaron|spaghetti|penne|fusilli|macaroni/.test(name)) return 'pasta';
  if (/rice|ryz/.test(name)) return 'rice';
  return undefined;
}

function isCookCue(steps: Recipe['steps']): boolean {
  return steps.some(step => /\b(boil|cook|simmer)\b|gotuj|ugotuj|gotowani|wrzuc.{0,30}wrzatek|zalew.{0,30}wrzatk|odcedz/i.test(key(step.text)));
}

function cookedMeatYield(item: RecipeIngredient, steps: Recipe['steps']): number | undefined {
  const name = key(item.name);
  const cooking = steps.some(step => /\b(cook|fry|roast|grill|bake)\b|smaz|piecz|gotuj|grilluj|dusz/.test(key(step.text)));
  if (!cooking || /cooked|gotowan|pieczon|smazon|wedzon|grillow/.test(name)) return undefined;
  // USDA FBG Appendix B gives yields of 0.75 for <=15% fat ground beef and 0.70 for fish fillets:
  // https://foodbuyingguide.fns.usda.gov/Appendix/ResourceAppendixB . FAO recommends measured
  // cooked weights when available: https://www.fao.org/4/y4705e/y4705e23.htm .
  // The grain multipliers below are broad estimates, not values reported by those sources.
  if (/ground beef|mielon.{0,12}wolowin|wolowin.{0,14}mielon/.test(name)) return 0.75;
  if (/fish fillet|fillet of fish|filet.{0,10}(ryb|fish)/.test(name)) return 0.70;
  // https://foodbuyingguide.fns.usda.gov/files/Reports/USDA_FBG_Section1_MeatsAndMeatAlternates_YieldTable.pdf#page=21
  if (/chicken breast|piers (z )?kurczak|filet z piersi kurczak/.test(name) && !/z koscia|bone-in/.test(name)) return 0.73;
  return undefined;
}

/** Estimate edible cooked grams in one portion from ingredient amounts and explicit recipe cues. */
export function estimateRecipeWeight(recipe: Pick<Recipe, 'ingredients' | 'steps'> & Partial<Pick<Recipe, 'name' | 'category'>>): number | undefined {
  const grainItems = recipe.ingredients.flatMap(item => {
    const grain = isDryGrain(item);
    return grain ? [{ item, grain }] : [];
  });
  const grainCooked = grainItems.length > 0 && isCookCue(recipe.steps);
  const hasWater = recipe.ingredients.some(isWater);
  const soupCue = /soup|broth|stew|\bzup[ay]|bulion|gulasz/;
  const soupLike = [recipe.name, recipe.category, ...recipe.steps.map(step => step.text)].some(text => text && soupCue.test(key(text)));
  // A cooked-yield factor already includes absorbed water. A separately listed liquid in a soup
  // has an ambiguous retained amount, so decline rather than double-counting it.
  if (grainCooked && hasWater && soupLike) return undefined;

  let total = 0;
  for (const item of recipe.ingredients) {
    // Cooking-water mass is already represented by a grain yield factor.
    if (grainCooked && isWater(item)) continue;
    if (/^(porcjowanie|wydajnosc)(?:\b|:)/.test(key(item.name)) && item.amount == null) continue;
    if (item.amount == null) {
      if (item.optional || /^(do smaku|szczypta|opcjonalnie)$/.test(key(item.unit)) ||
        /^(sol|pieprz|przyprawy)(?:$|\s|[,;])/.test(key(item.name))) continue;
      return undefined;
    }
    if (!finitePositive(item.amount)) return undefined;

    let grams = estimatedIngredientGrams(item, item.amount);
    if (!finitePositive(grams)) return undefined;

    const grain = grainCooked ? grainItems.find(candidate => candidate.item === item)?.grain : undefined;
    if (grain) {
      // Approximate cooked yields: dried pasta ~2.3x and dry rice ~2.7x raw mass.
      // Only apply when the ingredient itself explicitly says dry and the method says to cook it.
      grams *= grain === 'pasta' ? 2.3 : 2.7;
    } else {
      const yieldFactor = cookedMeatYield(item, recipe.steps);
      if (yieldFactor) grams *= yieldFactor;
    }
    total += grams;
    if (!Number.isFinite(total)) return undefined;
  }
  return finitePositive(total) ? total : undefined;
}

/** Return authoritative whole-batch weight per portion when present, else a composition estimate. */
export function recipeWeight(recipe: Recipe): RecipeWeight | undefined {
  if (finitePositive(recipe.finalGrams) && finitePositive(recipe.batch)) {
    const gramsPerPortion = recipe.finalGrams / recipe.batch;
    if (finitePositive(gramsPerPortion)) return { gramsPerPortion, estimated: false };
  }
  const gramsPerPortion = estimateRecipeWeight(recipe);
  return gramsPerPortion === undefined ? undefined : { gramsPerPortion, estimated: true };
}
