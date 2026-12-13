import { describe, expect, it } from "vitest";
import {
  dayBalance,
  emptyMacro,
  ingredientMacro,
  macroDiscrepancy,
  parseNumber,
  productNutritionBasis,
  recoverMealMacro,
  resizeEntry,
  restoreEntry,
  shoppingList,
  sumMacros,
  sumIngredientMacros,
  type Goal,
  type Ingredient,
  type MealEntry,
  type Macro,
} from "./nutrition";

const macro = (kcal: number | null, protein = 10, carbs = 20, fat = 5): Macro => ({
  kcal,
  protein,
  carbs,
  fat,
});

const ingredient = (
  id: string,
  amount: number | null,
  unit: string,
  values: Macro = macro(100),
): Ingredient => ({
  id,
  name: id,
  amount,
  unit,
  basisAmount: 100,
  basisUnit: "g",
  macro: values,
});

const meal = (overrides: Partial<MealEntry> = {}): MealEntry => {
  const ingredients = [ingredient("oats", 50, "g")];
  const original = { ingredients, macro: macro(200) };
  return {
    id: "meal-1",
    date: "2026-12-04",
    time: "08:00",
    mealType: "breakfast",
    sourceType: "recipe",
    name: "Oats",
    portions: 1,
    original,
    ingredients: ingredients.map((item) => ({ ...item, macro: { ...item.macro } })),
    macro: { ...original.macro },
    modified: false,
    createdAt: "2026-12-04T07:00:00.000Z",
    updatedAt: "2026-12-04T07:00:00.000Z",
    ...overrides,
  };
};

it("normalizes catalog products to 100 g when the recorded units allow it", () => {
  const product = { ...ingredient("test", 120, "g", macro(180)), basisAmount: 120 };
  expect(productNutritionBasis(product)).toMatchObject({ amount: 100, unit: "g", macro: { kcal: 150 } });
  const liquid = { ...product, basisAmount: 250, basisUnit: "ml" };
  expect(productNutritionBasis(liquid)).toMatchObject({ amount: 100, unit: "ml", macro: { kcal: 72 } });
  expect(productNutritionBasis({ ...liquid, equivalent: { amount: 200, unit: "g" } }))
    .toMatchObject({ amount: 100, unit: "g", macro: { kcal: 90 } });
});

describe("nutrition domain", () => {
  it("parses Polish decimal commas and rejects non-finite values", () => {
    expect(parseNumber(" 12,5 ")).toBe(12.5);
    expect(parseNumber("1 200,25")).toBe(1200.25);
    expect(parseNumber("Infinity")).toBeNull();
    expect(parseNumber(Number.NaN)).toBeNull();
    expect(parseNumber("")).toBeNull();
  });

  it("propagates unknown macro values strictly", () => {
    expect(sumMacros([macro(100), macro(null)])).toEqual({
      kcal: null,
      protein: 20,
      carbs: 40,
      fat: 10,
    });
    expect(ingredientMacro(ingredient("unknown", null, "g"))).toEqual(emptyMacro());
    expect(macroDiscrepancy(macro(20), macro(null))).toEqual({
      kcal: null,
      protein: 0,
      carbs: 0,
      fat: 0,
    });
  });

  it("recovers an edited recipe with dry grams and an unmeasured optional ingredient", () => {
    const dry = ingredient("grain", 125, "g suchego", macro(320, 12, 72, 2));
    const optional = { ...ingredient("spice", null, "do smaku", emptyMacro()), optional: true };
    const entry = meal({ ingredients: [dry, optional], macro: emptyMacro(), modified: true });
    const expected = macro(400, 15, 90, 2.5);

    expect(ingredientMacro(dry)).toEqual(ingredientMacro({ ...dry, unit: "g" }));
    expect(sumIngredientMacros(entry.ingredients)).toEqual(expected);
    expect(recoverMealMacro(entry)).toEqual({ ...entry, macro: expected });
    expect(entry.macro).toEqual(emptyMacro());
    expect(recoverMealMacro({ ...entry, macro: { ...entry.macro, kcal: 0 } }).macro.kcal).toBe(0);
    expect(sumIngredientMacros([{ ...dry, unit: "g ugotowanego" }, optional])).toEqual(emptyMacro());
  });

  it("uses defaults and carries goals forward only to later dates", () => {
    const goals: Goal[] = [
      { date: "2026-12-02", macro: macro(1800, 150, 180, 55) },
      { date: "2026-12-06", macro: macro(2200, 180, 230, 70) },
    ];
    const entries = [meal({ macro: macro(500, 35, 60, 12) })];

    expect(dayBalance([], goals, "2026-12-01").target).toEqual({
      kcal: 2000,
      protein: 170,
      carbs: 195,
      fat: 60,
    });
    expect(dayBalance(entries, goals, "2026-12-04")).toMatchObject({
      target: { kcal: 1800, protein: 150, carbs: 180, fat: 55 },
      remaining: { kcal: 1300, protein: 115, carbs: 120, fat: 43 },
    });
    expect(dayBalance([], goals, "2026-12-04").target.kcal).toBe(1800);
  });

  it("aggregates compatible shopping units and keeps incompatible units separate", () => {
    const list = shoppingList([
      { ingredients: [ingredient("flour", 500, "g"), ingredient("milk", 250, "ml")], factor: 1 },
      { ingredients: [ingredient("flour", 0.5, "kg"), ingredient("milk", 0.5, "l")], factor: 1 },
      { ingredients: [ingredient("milk", 100, "g")], factor: 1 },
    ]);

    expect(list.filter((item) => item.id === "flour")).toHaveLength(1);
    expect(list.find((item) => item.id === "flour")).toMatchObject({ amount: 1000, unit: "g" });
    expect(list.filter((item) => item.id === "milk")).toHaveLength(2);
    expect(list.find((item) => item.id === "milk" && item.unit === "ml")?.amount).toBe(750);
    expect(list.find((item) => item.id === "milk" && item.unit === "g")?.amount).toBe(100);
  });

  it("resizes the modified ingredients and restores the independent source snapshot", () => {
    const source = meal();
    const changed = { ...source, modified: true, ingredients: [{ ...source.ingredients[0], amount: 25 }],
      macro: { ...source.macro, kcal: 160 } };
    const resized = resizeEntry(changed, 3);

    expect(resized.ingredients[0].amount).toBe(75);
    expect(resized.macro.kcal).toBe(480);
    expect(resized.modified).toBe(true);

    const restored = restoreEntry(resized);
    expect(restored.ingredients[0].amount).toBe(150);
    expect(restored.macro.kcal).toBe(600);
    expect(restored.modified).toBe(false);

    resized.ingredients[0].macro.kcal = 999;
    resized.original.ingredients[0].amount = 999;
    expect(source.original.ingredients[0].amount).toBe(50);
    expect(source.original.ingredients[0].macro.kcal).toBe(100);
    expect(restored.original.ingredients[0].amount).toBe(50);
  });
});
