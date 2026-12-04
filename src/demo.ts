import type { Diary } from './diary';
import { type Ingredient, type Macro, ingredientMacro, sumMacros, warsawDate } from './nutrition';
import type { Book, Recipe } from './recipes';
import type { Position, Tracker, Variant } from './tracker';

export const demoDate = (offset: number) => warsawDate(new Date(Date.now() - offset * 86_400_000));
const product = (id: string, name: string, macro: Macro): Ingredient => ({ id, name, macro, amount: 100, unit: 'g', basisAmount: 100, basisUnit: 'g' });
const products = [
  product('demo-oats', 'Płatki owsiane', { kcal: 370, protein: 13, carbs: 62, fat: 7 }),
  product('demo-yogurt', 'Jogurt naturalny', { kcal: 65, protein: 5, carbs: 6, fat: 2.3 }),
  product('demo-blue', 'Borówki', { kcal: 57, protein: 0.7, carbs: 14.5, fat: 0.3 }),
  product('demo-rice', 'Ryż brązowy', { kcal: 350, protein: 7.5, carbs: 73, fat: 2.7 }),
  product('demo-chick', 'Ciecierzyca gotowana', { kcal: 164, protein: 8.9, carbs: 27, fat: 2.6 }),
  product('demo-lemon', 'Cytryna', { kcal: 29, protein: 1.1, carbs: 9.3, fat: 0.3 }),
  product('demo-tomato', 'Pomidory', { kcal: 18, protein: 0.9, carbs: 3.9, fat: 0.2 }),
  product('demo-pasta', 'Makaron pełnoziarnisty', { kcal: 347, protein: 13, carbs: 66, fat: 2.4 }),
  product('demo-herbs', 'Pietruszka', { kcal: 36, protein: 3, carbs: 6, fat: 0.8 }),
];
function recipe(id: string, name: string, category: string, batch: number, description: string, quantities: [number, number, number][], instructions: string[], image?: string): Recipe {
  const ingredients = quantities.map(([productIndex, amount, step]) => ({ ...products[productIndex], amount, stage: 'Krok ' + step }));
  return {
    id, name, category, batch, description, portionLabel: '1 porcja', finalGrams: null, ingredients, image,
    macro: sumMacros(ingredients.map(ingredientMacro)),
    steps: instructions.map((text, i) => ({ number: i + 1, title: 'Krok ' + (i + 1), text })),
  };
}
const assets = import.meta.env.BASE_URL;
export const demoBook: Book = { products, warnings: [], recipes: [
  recipe('demo-pasta-tomato', 'Makaron z pomidorami i ziołami', 'Obiady', 2, 'Szybki makaron w sosie pomidorowym z ciecierzycą i świeżą pietruszką.', [[7, 85, 1], [6, 200, 2], [4, 90, 2], [8, 8, 3]], ['Ugotuj makaron zgodnie z instrukcją na opakowaniu.', 'Duś pomidory z ciecierzycą przez 10 minut.', 'Połącz składniki, dodaj pietruszkę i podziel na porcje.'], assets + 'demo-pasta.png'),
  recipe('demo-oat-bowl', 'Owsianka z borówkami', 'Śniadania', 1, 'Kremowa owsianka z jogurtem naturalnym i borówkami.', [[0, 60, 1], [1, 150, 2], [2, 80, 2]], ['Ugotuj płatki z wodą.', 'Dodaj jogurt i borówki.']),
  recipe('demo-rice-bowl', 'Ryż z ciecierzycą i cytryną', 'Obiady', 3, 'Ryż z ciecierzycą i sokiem z cytryny.', [[3, 85, 1], [4, 120, 2], [5, 15, 2]], ['Ugotuj ryż.', 'Dodaj ciecierzycę i sok z cytryny.']),
  recipe('demo-yoghurt', 'Jogurt z borówkami', 'Desery', 1, 'Jogurt naturalny i świeże owoce.', [[1, 200, 1], [2, 100, 1]], ['Wymieszaj składniki.']),
  recipe('demo-soup', 'Zupa pomidorowa z ryżem', 'Zupy', 4, 'Prosta zupa pomidorowa z ryżem i pietruszką.', [[3, 40, 1], [6, 200, 2], [8, 8, 2]], ['Ugotuj ryż.', 'Zagotuj pomidory, rozdrobnij i podaj z pietruszką.']),
  recipe('demo-salad', 'Sałatka z ciecierzycy', 'Surówki', 2, 'Ciecierzyca, pomidory, cytryna i pietruszka.', [[4, 160, 1], [6, 100, 1], [5, 15, 1], [8, 10, 1]], ['Wymieszaj składniki i dopraw do smaku.']),
] };

function position(id: string, day: string, weekday: string, order: number, name: string, alternative?: string): Position {
  const variants = [name, alternative].filter((item): item is string => !!item).map((variant, i): Variant => ({
    id: id + '-' + i, positionId: id, label: i ? 'B' : 'A', name: variant, status: 'active', equipment: 'Siłownia',
    settings: 'Ustaw wygodną pozycję startową', technique: 'Kontroluj ruch w całym zakresie.',
    loadType: 'kg', increment: 2.5,
  }));
  return { id, day, weekday, order, name, muscle: 'Plecy', goal: 'Kontrolowane powtórzenia', sets: 3, reps: '8–12', rest: '90 s', technique: 'Utrzymuj stabilną pozycję.', archived: false, variants };
}
export const demoTracker: Tracker = {
  positions: [
    position('upper-row', 'Upper', 'Poniedziałek', 1, 'Wiosłowanie na maszynie', 'Wiosłowanie z hantlami'),
    position('upper-press', 'Upper', 'Poniedziałek', 2, 'Wyciskanie na maszynie'),
    position('lower-squat', 'Lower B', 'Wtorek', 1, 'Przysiad z hantlem'),
    position('push-press', 'Push', 'Czwartek', 1, 'Wyciskanie hantli'),
    position('pull-entry', 'Pull', 'Piątek', 1, 'Ściąganie drążka', 'Przyciąganie na maszynie'),
    position('pull-row', 'Pull', 'Piątek', 2, 'Wiosłowanie na wyciągu'),
    position('legs-entry', 'Legs A', 'Sobota', 1, 'Wypychanie na suwnicy'),
  ],
  history: [0, 1, 2, 3].map((_, i) => ({
    number: i + 1, date: demoDate(25 - i * 7), sessionId: 'demo-session-' + i, mode: 'Plan', day: 'Upper', variantId: 'upper-row-0',
    result: (30 + i * 2.5) + ' kg × 10/10/9', loadType: 'kg',
    sets: [10, 10, 9].map(reps => ({ kg: 30 + i * 2.5, reps, rir: 2 })), settings: 'Pozycja 3', notes: '', status: 'OK',
  })),
  weights: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((_, i) => ({
    kg: 72.8 - i * 0.09 + Math.sin(i * 1.6) * 0.21, date: demoDate(30 - i * 2), note: '',
  })),
  warnings: [],
};
const sample = demoBook.recipes[1];
export const demoDiary: Diary = { templates: [], goals: [], meals: [{
  id: 'demo-meal', date: warsawDate(), time: '08:30', mealType: 'Śniadanie', sourceType: 'recipe', recipeId: sample.id, name: sample.name,
  portions: 1, macro: sample.macro, modified: false, original: { macro: sample.macro, ingredients: sample.ingredients },
  ingredients: sample.ingredients, createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString(),
}] };
