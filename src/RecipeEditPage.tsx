import { Plus, Save, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { cloudEqual } from './cloudRecords';
import { emptyMacro, parseNumber, type Ingredient } from './nutrition';
import { ProductPicker } from './ProductPicker';
import { recipeIngredientFromProduct, recipeMacroPreview } from './recipeEdit';
import type { Recipe, RecipeIngredient } from './recipes';
import { useFit } from './state';
import { Empty, MacroTiles, PageHeader } from './ui';

type Row = { key: number; ingredient: RecipeIngredient; quantity: string; picked?: boolean };
type Picker = { kind: 'add' } | { kind: 'replace'; key: number };
const quantityText = (amount: number | null) => amount?.toString().replace('.', ',') ?? '';
const quantityNumber = (text: string) => /^(?:\d+(?:[,.]\d*)?|[,.]\d+)$/.test(text.trim()) ? parseNumber(text) : null;

function RecipeIngredientsForm({ recipe, products, save, to, addProduct }: {
  recipe: Recipe; products: Ingredient[]; save: (expected: Recipe, ingredients: RecipeIngredient[], finalGrams?: number | null) => Promise<boolean>; to: string;
  addProduct?: (product: Ingredient) => Promise<boolean>;
}) {
  const navigate = useNavigate();
  const [original, setOriginal] = useState(recipe);
  const [rows, setRows] = useState<Row[]>(() => recipe.ingredients.map((ingredient, key) => ({ key, ingredient, quantity: quantityText(ingredient.amount) })));
  const [picker, setPicker] = useState<Picker>();
  const [newKey, setNewKey] = useState<number>();
  const [saving, setSaving] = useState(false);
  const [weightText, setWeightText] = useState<string>();
  const nextKey = useRef(recipe.ingredients.length);

  const needsQuantity = (row: Row) => row.picked || row.quantity !== quantityText(row.ingredient.amount);
  const invalidQuantity = (row: Row) => needsQuantity(row) && !(Number(quantityNumber(row.quantity)) > 0);
  const ingredients = rows.map(row => needsQuantity(row)
    ? { ...row.ingredient, amount: invalidQuantity(row) ? null : quantityNumber(row.quantity) }
    : row.ingredient);
  const changed = !cloudEqual(original.ingredients, ingredients);
  const stale = !cloudEqual(recipe, original);
  const preview = !rows.length ? { macro: emptyMacro(), incomplete: false } : recipeMacroPreview(ingredients);
  const weight = weightText === undefined ? undefined : quantityNumber(weightText);
  const invalidWeight = !!weightText?.trim() && !(weight != null && weight > 0);
  const canSave = (changed || (weight !== undefined && weight !== original.finalGrams)) && !invalidWeight && !stale && rows.length > 0 && !rows.some(invalidQuantity) && !picker && !saving;

  const select = (product: Ingredient) => {
    if (picker?.kind === 'add') {
      const key = nextKey.current++;
      setRows(current => [...current, { key, ingredient: recipeIngredientFromProduct(product), quantity: '', picked: true }]);
      setNewKey(key);
    } else if (picker?.kind === 'replace') {
      setRows(current => current.map(row => {
        if (row.key !== picker.key || row.ingredient.id === product.id) return row;
        const previous = needsQuantity(row) ? { ...row.ingredient, amount: quantityNumber(row.quantity) } : row.ingredient;
        const ingredient = recipeIngredientFromProduct(product, previous);
        return { ...row, ingredient, quantity: quantityText(ingredient.amount), picked: true };
      }));
    }
    setPicker(undefined);
  };
  const reload = () => {
    setOriginal(recipe);
    setRows(recipe.ingredients.map((ingredient, key) => ({ key, ingredient, quantity: quantityText(ingredient.amount) })));
    nextKey.current = recipe.ingredients.length;
    setNewKey(undefined);
    setPicker(undefined);
    setWeightText(undefined);
  };
  const productPicker = <ProductPicker products={products} addProduct={addProduct} onPick={select} onClose={() => setPicker(undefined)} />;
  return <form className="detail-grid" onSubmit={async event => {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    try { if (await save(original, ingredients, weight)) navigate(to, { replace: true }); }
    finally { setSaving(false); }
  }}>
    <section className="panel flow" aria-label="Składniki przepisu">
      <div className="section-heading">
        <h2>Składniki na porcję</h2>
        <button type="button" className="button secondary" onClick={() => setPicker({ kind: 'add' })}><Plus size={16} /> Dodaj składnik</button>
      </div>
      {picker?.kind === 'add' && productPicker}
      {!rows.length && <Empty title="Dodaj co najmniej jeden składnik" />}
      {rows.map(row => <div className="recipe-edit-row" key={row.key}>
        <div className="flow recipe-edit-product">
          <strong>{row.ingredient.name}</strong>
          <div className="row">
            <button type="button" className="plain" aria-label={'Podmień ' + row.ingredient.name} onClick={() => setPicker({ kind: 'replace', key: row.key })}>Podmień</button>
            <button type="button" className="icon-btn danger" aria-label={'Usuń ' + row.ingredient.name} onClick={() => {
              setRows(current => current.filter(item => item.key !== row.key));
              if (picker?.kind === 'replace' && picker.key === row.key) setPicker(undefined);
            }}><Trash2 size={17} /></button>
          </div>
        </div>
        <label>Ilość{row.ingredient.unit && ' (' + row.ingredient.unit + ')'}
          <input aria-label={'Ilość: ' + row.ingredient.name} autoFocus={newKey === row.key} aria-invalid={invalidQuantity(row)}
            inputMode="decimal" value={row.quantity} onChange={event => {
              const quantity = event.target.value;
              setRows(current => current.map(item => item.key === row.key ? { ...item, quantity } : item));
            }} />
        </label>
        {picker?.kind === 'replace' && picker.key === row.key && <div className="recipe-edit-picker">{productPicker}</div>}
      </div>)}
    </section>
    <section className="panel flow recipe-edit-preview" aria-label="Podgląd i zapis przepisu">
      <h2>Makro na porcję</h2>
      <MacroTiles value={changed ? preview.macro : original.macro} />
      {changed && preview.incomplete && <p className="status info">Podgląd obejmuje znane wartości. Część ilości lub wartości odżywczych jest nieznana.</p>}
      {rows.some(invalidQuantity) && <p className="status info">Wpisz dodatnią ilość w zaznaczonych polach.</p>}
      {changed && original.steps.length > 0 && <p className="muted">Przed gotowaniem sprawdź nazwy składników i ilości wymienione w treści kroków.</p>}
      <label>Masa całego gotowego dania (g)<input inputMode="decimal" value={weightText ?? (changed ? '' : quantityText(original.finalGrams))}
        onChange={event => setWeightText(event.target.value)} aria-invalid={invalidWeight} /></label>
      <p className="muted">Podaj wagę wszystkich {original.batch} porcji po przygotowaniu. Puste pole pozwala użyć szacunku.</p>
      {stale && <div className="status info flow"><p>Na innym urządzeniu zapisano nowszy przepis. Wczytanie go zastąpi edytowany skład.</p>
        <button type="button" className="button secondary" onClick={reload}>Wczytaj aktualny przepis</button></div>}
      <div className="row">
        <button type="submit" className="button primary" disabled={!canSave}><Save size={17} /> {saving ? 'Zapisuję…' : 'Zapisz przepis'}</button>
        <Link className="button secondary" to={to}>Anuluj</Link>
      </div>
    </section>
  </form>;
}

export function RecipeEditPage() {
  const { id } = useParams();
  const { data, editRecipe, addProduct } = useFit();
  const recipe = data.book.recipes.find(item => item.id === id);
  const to = recipe ? '/przepis/' + encodeURIComponent(recipe.id) : '/';
  return <>
    <PageHeader title="Edytuj przepis" description={recipe?.name} back={{ to, label: recipe ? 'Przepis' : 'Przepisy' }} />
    {recipe && editRecipe ? <RecipeIngredientsForm key={recipe.id} recipe={recipe} products={data.book.products} to={to} save={editRecipe} addProduct={addProduct} />
      : <Empty title="Edycja przepisu jest niedostępna" />}
  </>;
}
