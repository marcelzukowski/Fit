export const macroKeys = ["kcal", "protein", "carbs", "fat"] as const;

export type MacroKey = (typeof macroKeys)[number];

export interface Macro {
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
}

export interface Ingredient {
  id: string;
  name: string;
  amount: number | null;
  unit: string;
  basisAmount: number | null;
  basisUnit: string;
  macro: Macro;
  optional?: boolean;
  note?: string;
  equivalent?: { amount: number; unit: string };
}

export interface Snapshot {
  ingredients: Ingredient[];
  macro: Macro;
  recipeWeight?: RecipeWeight;
}

export type RecipeWeight = { gramsPerPortion: number; estimated: boolean };

export interface MealEntry {
  id: string;
  date: string;
  time: string;
  mealType: string;
  sourceType: string;
  recipeId?: string;
  templateId?: string;
  name: string;
  portions: number;
  original: Snapshot;
  ingredients: Ingredient[];
  macro: Macro;
  recipeWeight?: RecipeWeight;
  modified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface QuickMealTemplate {
  id: string;
  name: string;
  portions: number;
  ingredients: Ingredient[];
  macro: Macro;
  createdAt: string;
  updatedAt: string;
}

export interface Goal {
  date: string;
  macro: Macro;
}

export interface DayBalance {
  date: string;
  consumed: Macro;
  target: Macro;
  remaining: Macro;
}

export interface ShoppingSelection {
  ingredients: Ingredient[];
  factor: number;
}

const DEFAULT_GOAL: Macro = {
  kcal: 2000,
  protein: 170,
  carbs: 195,
  fat: 60,
};

export function emptyMacro(): Macro {
  return { kcal: null, protein: null, carbs: null, fat: null };
}

export function zeroMacro(): Macro {
  return { kcal: 0, protein: 0, carbs: 0, fat: 0 };
}

export function parseNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;

  const normalized = value.trim().replace(/\s+/g, "").replace(",", ".");
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function eachMacro(map: (key: MacroKey) => number | null): Macro {
  return { kcal: map("kcal"), protein: map("protein"), carbs: map("carbs"), fat: map("fat") };
}

function cloneMacro(macro: Macro): Macro {
  return {
    kcal: finiteOrNull(macro.kcal),
    protein: finiteOrNull(macro.protein),
    carbs: finiteOrNull(macro.carbs),
    fat: finiteOrNull(macro.fat),
  };
}

function cloneIngredient(ingredient: Ingredient): Ingredient {
  return { ...ingredient, macro: cloneMacro(ingredient.macro) };
}

function cloneSnapshot(snapshot: Snapshot): Snapshot {
  return {
    ingredients: snapshot.ingredients.map(cloneIngredient),
    macro: cloneMacro(snapshot.macro),
    ...(snapshot.recipeWeight ? { recipeWeight: { ...snapshot.recipeWeight } } : {}),
  };
}

export function scaleMacro(macro: Macro, factor: number): Macro {
  if (!Number.isFinite(factor)) return emptyMacro();
  return eachMacro((key) => {
      const value = finiteOrNull(macro[key]);
      const scaled = value === null ? null : value * factor;
      return scaled !== null && Number.isFinite(scaled) ? scaled : null;
  });
}

export function sumMacros(macros: readonly Macro[]): Macro {
  return eachMacro((key) => {
      let total = 0;
      for (const macro of macros) {
        const value = finiteOrNull(macro[key]);
        if (value === null) return null;
        total += value;
        if (!Number.isFinite(total)) return null;
      }
      return total;
  });
}

export function scaleIngredients(
  ingredients: readonly Ingredient[],
  factor: number,
): Ingredient[] {
  return ingredients.map((ingredient) => {
    const amount = finiteOrNull(ingredient.amount);
    const scaled = amount === null || !Number.isFinite(factor) ? null : amount * factor;
    return {
      ...ingredient,
      amount: scaled !== null && Number.isFinite(scaled) ? scaled : null,
      macro: cloneMacro(ingredient.macro),
    };
  });
}

interface UnitInfo {
  group: string;
  toBase: number;
}

function unitInfo(unit: string): UnitInfo {
  const normalized = unit.trim().toLowerCase();
  switch (normalized) {
    case "g":
    case "g suchego":
    case "g suchego produktu":
      return { group: "mass", toBase: 1 };
    case "kg":
      return { group: "mass", toBase: 1000 };
    case "ml":
      return { group: "volume", toBase: 1 };
    case "l":
      return { group: "volume", toBase: 1000 };
    case "szt":
    case "szt.":
    case "sztuka":
    case "sztuki":
      return { group: "piece", toBase: 1 };
    case "łyżeczka":
    case "łyżeczki":
      return { group: "teaspoon", toBase: 1 };
    case "łyżka":
    case "łyżki":
      return { group: "tablespoon", toBase: 1 };
    default:
      return { group: `unit:${normalized}`, toBase: 1 };
  }
}

function compatibleUnitRatio(fromUnit: string, toUnit: string): number | null {
  const from = unitInfo(fromUnit);
  const to = unitInfo(toUnit);
  if (from.group !== to.group) return null;
  return from.toBase / to.toBase;
}

function ingredientScaleFactor(ingredient: Ingredient): number | null {
  const basisAmount = finiteOrNull(ingredient.basisAmount);
  if (basisAmount === null || basisAmount <= 0) return null;
  const base = convertIngredientAmount(ingredient, ingredient.basisUnit);
  if (base === null) return null;
  const factor = base / basisAmount;
  return Number.isFinite(factor) ? factor : null;
}

export function convertIngredientAmount(ingredient: Ingredient, target: string): number | null {
  if (ingredient.amount === null) return null;
  const direct = compatibleUnitRatio(ingredient.unit, target);
  if (direct !== null) return ingredient.amount * direct;
  const { equivalent, basisUnit, basisAmount } = ingredient;
  if (!equivalent || equivalent.amount <= 0 || !basisAmount || basisAmount < 0) return null;
  const fromEquiv = compatibleUnitRatio(ingredient.unit, equivalent.unit);
  const toBasis = compatibleUnitRatio(basisUnit, target);
  if (fromEquiv !== null && toBasis !== null) return ingredient.amount * fromEquiv * basisAmount * toBasis / equivalent.amount;
  const fromBasis = compatibleUnitRatio(ingredient.unit, basisUnit);
  const toEquiv = compatibleUnitRatio(equivalent.unit, target);
  if (fromBasis !== null && toEquiv !== null) return ingredient.amount * fromBasis * equivalent.amount * toEquiv / basisAmount;
  return null;
}

export function ingredientMacro(ingredient: Ingredient): Macro {
  const factor = ingredientScaleFactor(ingredient);
  return factor === null ? emptyMacro() : scaleMacro(ingredient.macro, factor);
}

export function productNutritionBasis(product: Ingredient) {
  for (const unit of ['g', 'ml']) {
    const serving = { ...product, amount: 100, unit };
    if (ingredientScaleFactor(serving) !== null) return { amount: 100, unit, macro: ingredientMacro(serving) };
  }
  return { amount: product.basisAmount, unit: product.basisUnit, macro: product.macro };
}

export function sumIngredientMacros(ingredients: readonly Ingredient[]): Macro {
  return sumMacros(ingredients.filter(item => !(item.optional && item.amount === null)).map(ingredientMacro));
}

export function recoverMealMacro(entry: MealEntry): MealEntry {
  if (!entry.modified || entry.sourceType === "manual" || !entry.ingredients.length || macroKeys.every(key => entry.macro[key] !== null)) return entry;
  const computed = sumIngredientMacros(entry.ingredients);
  const macro = eachMacro(key => entry.macro[key] ?? computed[key]);
  return macroKeys.some(key => macro[key] !== entry.macro[key]) ? { ...entry, macro } : entry;
}

export function macroDiscrepancy(source: Macro, computed: Macro): Macro {
  return eachMacro((key) => {
      const sourceValue = finiteOrNull(source[key]);
      const computedValue = finiteOrNull(computed[key]);
      if (sourceValue === null || computedValue === null) return null;
      const difference = sourceValue - computedValue;
      return Number.isFinite(difference) ? difference : null;
  });
}

export function entryMacroDiscrepancy(entry: MealEntry): Macro {
  const computed = sumIngredientMacros(entry.ingredients);
  return macroDiscrepancy(entry.macro, computed);
}

export function goalForDate(goals: readonly Goal[], date: string): Macro {
  let latest: Goal | undefined;
  for (const goal of goals) {
    if (goal.date <= date && (!latest || goal.date >= latest.date)) latest = goal;
  }

  return eachMacro((key) => {
      const value = latest ? finiteOrNull(latest.macro[key]) : null;
      return value ?? DEFAULT_GOAL[key];
  });
}

export function dayBalance(
  entries: readonly MealEntry[],
  goals: readonly Goal[],
  date: string,
): DayBalance {
  const consumed = sumMacros(entries.filter((entry) => entry.date === date).map((entry) => entry.macro));
  const target = goalForDate(goals, date);
  const remaining = eachMacro((key) => {
      const targetValue = finiteOrNull(target[key]);
      const consumedValue = finiteOrNull(consumed[key]);
      if (targetValue === null || consumedValue === null) return null;
      const value = targetValue - consumedValue;
      return Number.isFinite(value) ? value : null;
  });

  return { date, consumed, target, remaining };
}

function dateTimeParts(date: Date, timeZone: string): Record<string, string> {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

export function warsawDate(date: Date = new Date()): string {
  const parts = dateTimeParts(date, "Europe/Warsaw");
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function warsawTime(date: Date = new Date()): string {
  const parts = dateTimeParts(date, "Europe/Warsaw");
  return `${parts.hour}:${parts.minute}`;
}

export function shoppingList(selections: readonly ShoppingSelection[]): Ingredient[] {
  interface Accumulator {
    ingredient: Ingredient;
    outputUnit: string;
    outputUnitToBase: number;
    totalInBase: number;
    unknownAmount: boolean;
  }

  const grouped = new Map<string, Accumulator>();
  for (const selection of selections) {
    for (const ingredient of selection.ingredients) {
      const unit = ingredient.unit.trim();
      const info = unitInfo(unit);
      const key = JSON.stringify([ingredient.id, info.group]);
      const amount = finiteOrNull(ingredient.amount);
      const scaledAmount = amount === null || !Number.isFinite(selection.factor)
        ? null
        : amount * selection.factor;

      let accumulator = grouped.get(key);
      if (!accumulator) {
        accumulator = {
          ingredient: { ...cloneIngredient(ingredient), unit },
          outputUnit: unit,
          outputUnitToBase: info.toBase,
          totalInBase: 0,
          unknownAmount: false,
        };
        grouped.set(key, accumulator);
      }

      if (scaledAmount === null || !Number.isFinite(scaledAmount)) {
        accumulator.unknownAmount = true;
        continue;
      }
      const baseAmount = scaledAmount * info.toBase;
      if (!Number.isFinite(baseAmount) || !Number.isFinite(accumulator.totalInBase + baseAmount)) {
        accumulator.unknownAmount = true;
        continue;
      }
      accumulator.totalInBase += baseAmount;
    }
  }

  return [...grouped.values()].map(({ ingredient, outputUnitToBase, totalInBase, unknownAmount }) => {
    const amount = unknownAmount ? null : totalInBase / outputUnitToBase;
    return {
      ...ingredient,
      amount: amount !== null && Number.isFinite(amount) ? amount : null,
      macro: cloneMacro(ingredient.macro),
    };
  });
}

function assertPortions(portions: number): void {
  if (!Number.isFinite(portions) || portions <= 0) {
    throw new RangeError("Portions must be a finite number greater than zero.");
  }
}

export function resizeEntry(
  entry: MealEntry,
  portions: number,
  updatedAt: string = entry.updatedAt,
): MealEntry {
  assertPortions(portions);
  assertPortions(entry.portions);
  const factor = portions / entry.portions;
  return {
    ...entry,
    portions,
    original: cloneSnapshot(entry.original),
    ingredients: scaleIngredients(entry.ingredients, factor),
    macro: scaleMacro(entry.macro, factor),
    modified: entry.modified,
    updatedAt,
  };
}

export function restoreEntry(entry: MealEntry, updatedAt: string = entry.updatedAt): MealEntry {
  assertPortions(entry.portions);
  return {
    ...entry,
    original: cloneSnapshot(entry.original),
    ingredients: scaleIngredients(entry.original.ingredients, entry.portions),
    macro: scaleMacro(entry.original.macro, entry.portions),
    recipeWeight: entry.original.recipeWeight,
    modified: false,
    updatedAt,
  };
}
