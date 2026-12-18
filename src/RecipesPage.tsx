import { BookOpen, ChefHat, Heart, ListChecks, Pencil, Plus, RotateCw, Search, ShoppingBasket, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { macroKeys, parseNumber, productNutritionBasis, scaleMacro, shoppingList, type Ingredient } from './nutrition';
import { ProductForm } from './ProductForm';
import { ProductPicker } from './ProductPicker';
import { ingredientsForStep, type Recipe, type RecipeIngredient, type Step } from './recipes';
import { recipeWeight } from './recipeWeight';
import { useFit } from './state';
import { Empty, MacroTiles, macroLabels, macroUnit, MacrosInline, num, PageHeader, searchKey, stamp, Stepper } from './ui';

function Favorite({ id }: { id: string }) {
  const { data, update } = useFit();
  const active = data.favorites.includes(id);
  return <button type="button" className="icon-btn favorite" aria-pressed={active} aria-label={active ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'}
    onClick={() => void update({ favorites: active ? data.favorites.filter(item => item !== id) : [...data.favorites, id] })}><Heart size={20} fill={active ? 'currentColor' : 'none'} /></button>;
}

const sortOptions = { index: 'Kolejność z książki', name: 'Nazwa A–Z', kcal: 'Najmniej kalorii', protein: 'Najwięcej białka', carbs: 'Najmniej węglowodanów', fat: 'Najmniej tłuszczu' };
type Sort = keyof typeof sortOptions;

export function RecipesPage() {
  const { data, refresh, authorization, status } = useFit();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState(false);
  const [choosingIngredient, setChoosingIngredient] = useState(false);
  const ingredientFilterButton = useRef<HTMLButtonElement>(null);
  const [sort, setSort] = useState<Sort>('index');
  const [limits, setLimits] = useState<Record<string, string>>({});
  const category = params.get('kategoria') ?? '';
  const onlyFavorites = params.has('ulubione');
  const categories = [...new Set(data.book.recipes.map(recipe => recipe.category))];
  const ingredients = useMemo(() => {
    const ids = new Set(params.getAll('skladnik'));
    return data.book.products.filter(product => ids.has(product.id));
  }, [data.book.products, params]);
  const nutrition = useMemo(() => new Map(data.book.recipes.map(recipe => {
    const weight = recipeWeight(recipe);
    return [recipe.id, weight && { ...weight, macro: scaleMacro(recipe.macro, 100 / weight.gramsPerPortion) }] as const;
  })), [data.book.recipes]);
  const recipeMacros = (recipe: Recipe) => {
    const basis = nutrition.get(recipe.id);
    return <><small className="muted">{basis ? (basis.estimated ? 'Na 100 g (szacunek)' : 'Na 100 g') : 'Na porcję'}</small>
      <MacrosInline value={basis?.macro ?? recipe.macro} /></>;
  };
  const visible = useMemo(() => {
    const q = searchKey(query.trim());
    const recipes = data.book.recipes.filter(recipe => {
      if (category && recipe.category !== category) return false;
      if (onlyFavorites && !data.favorites.includes(recipe.id)) return false;
      if (q && ![recipe.name, ...recipe.ingredients.map(item => item.name)].some(x => searchKey(x).includes(q))) return false;
      if (!ingredients.every(product => recipe.ingredients.some(item => item.id === product.id))) return false;
      return macroKeys.every(key => {
        const min = parseNumber(limits[key + '-min']), max = parseNumber(limits[key + '-max']);
        const value = nutrition.get(recipe.id)?.macro[key];
        return (min == null && max == null) || (value != null && (min == null || value >= min) && (max == null || value <= max));
      });
    });
    if (sort === 'name') recipes.sort((a, b) => a.name.localeCompare(b.name, 'pl'));
    if (sort !== 'name' && sort !== 'index') recipes.sort((a, b) => {
      const first = nutrition.get(a.id)?.macro[sort], second = nutrition.get(b.id)?.macro[sort];
      return first == null ? (second == null ? 0 : 1) : second == null ? -1 : (first - second) * (sort === 'protein' ? -1 : 1);
    });
    return recipes;
  }, [category, data.book.recipes, data.favorites, ingredients, limits, nutrition, onlyFavorites, query, sort]);
  const featured = visible.find(item => item.image);
  const remaining = visible.filter(item => item !== featured);
  const choose = (key: string) => {
    const next = new URLSearchParams(params);
    next.delete('kategoria');
    next.delete('ulubione');
    if (key === 'ulubione') next.set('ulubione', '1');
    else if (key) next.set('kategoria', key);
    setParams(next);
  };
  const setIngredients = (ids: string[]) => {
    const next = new URLSearchParams(params);
    next.delete('skladnik');
    ids.forEach(id => next.append('skladnik', id));
    setParams(next);
  };
  const closeIngredientPicker = () => {
    setChoosingIngredient(false);
    ingredientFilterButton.current?.focus();
  };
  const catalogSearch = params.toString();
  return <>
    <PageHeader title="Co dziś gotujemy?" description="Twoja książka przepisów" actions={<>
      <Link to="/skladniki" className="button secondary"><ListChecks size={17} /> Baza składników</Link>
      {authorization !== 'none' && <button className="button secondary" onClick={() => void refresh(true)} disabled={status?.kind === 'busy'}><RotateCw size={17} /> Odśwież</button>}
    </>} />
    {!data.book.recipes.length ? <Empty title="Brakuje książki przepisów"><Link className="button primary" to="/ustawienia">{data.mode === 'cloud' ? 'Otwórz ustawienia Fit' : 'Połącz Google Sheets'}</Link></Empty> : <>
      <div className="catalog-controls">
        <label className="search"><Search size={20} /><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Szukaj przepisu lub składnika" aria-label="Szukaj przepisu lub składnika" /></label>
        <div className="filter-line">
          <div className="chips"><button className="chip" aria-pressed={!category && !onlyFavorites} onClick={() => choose('')}>Wszystkie</button>
            {categories.map(item => <button key={item} className="chip" aria-pressed={category === item} onClick={() => choose(item)}>{item}</button>)}
            <button className="chip" aria-pressed={onlyFavorites} onClick={() => choose('ulubione')}><Heart size={14} /> Ulubione</button>
          </div>
          <button type="button" className="button secondary" aria-expanded={filters} onClick={() => {
            setFilters(!filters);
            setChoosingIngredient(false);
          }}><SlidersHorizontal size={17} /> {ingredients.length ? 'Filtry (' + ingredients.length + ')' : 'Filtry'}</button>
        </div>
      </div>
      {filters && <section className="panel flow" aria-label="Filtry przepisów">
        {!!data.book.products.length && <>
          <div className="chips">
            <button type="button" className="button secondary" ref={ingredientFilterButton} aria-expanded={choosingIngredient}
              onClick={() => setChoosingIngredient(!choosingIngredient)}><Plus size={17} /> Filtruj po składnikach</button>
            {ingredients.map(product => <button type="button" className="chip active" key={product.id}
              aria-label={'Usuń z filtra składnik ' + product.name}
              onClick={() => setIngredients(ingredients.filter(item => item.id !== product.id).map(item => item.id))}>{product.name}<X size={14} /></button>)}
            {ingredients.length > 1 && <button type="button" className="plain" onClick={() => setIngredients([])}>Wyczyść składniki</button>}
          </div>
          {choosingIngredient && <ProductPicker products={data.book.products.filter(product => !ingredients.includes(product))}
            onClose={closeIngredientPicker} onPick={product => {
              setIngredients([...ingredients.map(item => item.id), product.id]);
              closeIngredientPicker();
            }} />}
        </>}
        <div className="section-heading"><h2>Filtry makro na 100 g</h2><button className="plain" onClick={() => { setLimits({}); setSort('index'); }}>Wyczyść</button></div>
        <label>Sortowanie<select value={sort} onChange={event => setSort(event.target.value as Sort)}>
          {Object.entries(sortOptions).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
        </select></label>
        <div className="field-grid">{macroKeys.map(key => <fieldset className="filter-field" key={key}><legend>{macroLabels[key]} ({macroUnit(key)})</legend>
          {['min', 'max'].map(bound => <label key={bound}>{bound}<input inputMode="decimal" value={limits[key + '-' + bound] ?? ''} onChange={e => setLimits({ ...limits, [key + '-' + bound]: e.target.value })} /></label>)}
        </fieldset>)}</div>
      </section>}
      <div className="section-heading"><h2>{onlyFavorites ? 'Ulubione przepisy' : query || category || ingredients.length || Object.values(limits).some(Boolean) ? 'Wyniki wyszukiwania' : 'Wybrane przepisy'}</h2><span className="muted">{visible.length} z {data.book.recipes.length}</span></div>
      {!visible.length && <Empty title="Brak pasujących przepisów" />}
      <div className="recipe-layout">{featured && <article className="featured recipe-card">
        <Link to={'/przepis/' + encodeURIComponent(featured.id)} state={{ catalogSearch }}><img src={featured.image} alt="" /><div className="card-content">
          <span className="overline">{featured.category} · {num(featured.batch)} porcje</span>
          <h3>{featured.name}</h3>{recipeMacros(featured)}
        </div></Link><Favorite id={featured.id} />
      </article>}
      <div className={'recipe-list' + (featured ? '' : ' wide')}>{remaining.map(recipe => <article className="recipe-card compact" key={recipe.id}>
        <Link to={'/przepis/' + encodeURIComponent(recipe.id)} state={{ catalogSearch }}>
          <div className="recipe-symbol"><BookOpen size={23} strokeWidth={1.7} /></div>
          <div><h3>{recipe.name}</h3>{recipeMacros(recipe)}</div>
        </Link><Favorite id={recipe.id} />
      </article>)}</div></div>
      <p className="meta">{data.bookAt ? 'Odświeżono: ' + stamp(data.bookAt) : data.mode === 'demo' ? 'Książka demonstracyjna' : 'Kopia na tym urządzeniu'}</p>
      {!!data.book.warnings.length && <details className="panel"><summary>Uwagi do książki ({data.book.warnings.length})</summary><ul>{data.book.warnings.map((w, index) => <li key={index}>{w}</li>)}</ul></details>}
    </>}
  </>;
}

export function RecipeDetail() {
  const { id } = useParams();
  const { data, update, editRecipe } = useFit();
  const navigate = useNavigate();
  const { state } = useLocation();
  const backToCatalog = typeof state?.catalogSearch === 'string' && state.catalogSearch ? '/?' + state.catalogSearch : '/';
  const recipe = data.book.recipes.find(item => item.id === id);
  const [portions, setPortions] = useState(recipe?.batch ?? 1);
  const [checked, setChecked] = useState<number[]>([]);
  if (!recipe) return <><PageHeader title="Przepis" back={{ to: backToCatalog, label: 'Przepisy' }} /><Empty title="Przepis jest niedostępny" /></>;
  const weight = recipeWeight(recipe);
  return <>
    <PageHeader title={recipe.name} description={recipe.category} back={{ to: backToCatalog, label: 'Przepisy' }} actions={<>
      {editRecipe && <Link className="button secondary" to={'/przepis/' + encodeURIComponent(recipe.id) + '/edytuj'}><Pencil size={17} /> Edytuj przepis</Link>}
      <Favorite id={recipe.id} />
    </>} />
    <div className="detail-grid">
      <section className="flow">
        {recipe.image && <img className="detail-photo" src={recipe.image} alt="" />}
        <p>{recipe.description}</p>
        <div className="panel flow"><div className="section-heading"><h2>Przygotowywane porcje</h2><Stepper label="Liczba porcji" value={portions} onChange={setPortions} /></div>
          <h3>Razem dla {num(portions)} porcji</h3>
          <MacroTiles value={scaleMacro(recipe.macro, portions)} />
          <div className="muted">Na porcję <MacrosInline value={recipe.macro} /></div>
          {recipe.macroIncomplete && <p className="muted">Makro obejmuje składniki z dostępnymi wartościami.</p>}
          {weight && <div className="muted">
            {weight.estimated ? 'Na 100 g gotowego dania (szacunek)' : 'Na 100 g gotowego dania'}
            <MacrosInline value={scaleMacro(recipe.macro, 100 / weight.gramsPerPortion)} />
            <small>{weight.estimated ? 'Szacunkowa masa porcji' : 'Masa porcji'} · {num(weight.gramsPerPortion)} g</small>
          </div>}
        </div>
        <div className="panel flow"><h2>Składniki</h2>{recipe.ingredients.map((item, index) => <label className="check-row" key={index}>
          <input type="checkbox" checked={checked.includes(index)} onChange={() => setChecked(checked.includes(index) ? checked.filter(i => i !== index) : [...checked, index])} />
          <span>{item.name}{item.optional && <small>Opcjonalnie</small>}{item.note && <small>{item.note}</small>}</span>
          <strong>{item.amount == null ? item.unit || '—' : num(item.amount * portions) + ' ' + item.unit}</strong>
        </label>)}</div>
      </section>
      <section className="flow">
        <div className="panel flow"><h2>Przygotowanie</h2>
          {recipe.steps.length ? recipe.steps.map(step => <div className="instruction" key={step.number}><span>{step.number}</span><p>{step.text}</p></div>) : <p className="muted">Książka nie zawiera instrukcji.</p>}
        </div>
        {!!recipe.steps.length && <Link className="button primary" to={'/przepis/' + encodeURIComponent(recipe.id) + '/gotuj?porcje=' + portions}><ChefHat size={20} /> Rozpocznij gotowanie</Link>}
        <Link className="button secondary" to={'/posilek/nowy?przepis=' + encodeURIComponent(recipe.id) + '&z=' + encodeURIComponent('/przepis/' + recipe.id)}>Dodaj zjedzoną porcję</Link>
        <button className="button secondary" onClick={() => void update({ shopping: { ...data.shopping, selected: { ...data.shopping.selected, [recipe.id]: portions } } }).then(() => navigate('/zakupy'))}><ShoppingBasket size={19} /> Dodaj do listy zakupów</button>
      </section>
    </div>
  </>;
}

function stageQuantity(item: RecipeIngredient, step: Step, portions: number, batch: number) {
  const found = [...(item.stage ?? '').matchAll(/(\d+(?:[,.]\d+)?)\s*(g|kg|ml|l|szt\.?)\s*[:–-]?\s*(?:na\s+)?krok\s+(\d+)/giu)]
    .find(match => Number(match[3]) === step.number);
  if (found) return num(Number(found[1].replace(',', '.')) * portions / batch) + ' ' + found[2];
  if (item.amount == null) return item.unit || 'Ilość nieznana';
  return num(item.amount * portions) + ' ' + item.unit + ' łącznie w przepisie';
}

export function Cooking() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { data } = useFit();
  const recipe = data.book.recipes.find(item => item.id === id);
  const [index, setIndex] = useState(0);
  const [awake, setAwake] = useState(data.keepAwake);
  useEffect(() => {
    if (!awake || !navigator.wakeLock) return;
    let active = true;
    let lock: WakeLockSentinel | undefined;
    const acquire = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (active) lock = next; else void next.release();
      } catch { /* Browser grants are optional. */ }
    };
    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => { active = false; document.removeEventListener('visibilitychange', acquire); void lock?.release(); };
  }, [awake]);
  const step = recipe?.steps[index];
  if (!recipe || !step) return <Empty title="Brak etapów gotowania"><Link to="/">Wróć do przepisów</Link></Empty>;
  const selectedPortions = parseNumber(params.get('porcje'));
  const portions = selectedPortions && selectedPortions > 0 ? selectedPortions : recipe.batch;
  const items = ingredientsForStep(recipe, step);
  return <div className="cooking flow">
    <PageHeader title={recipe.name} back={{ to: '/przepis/' + encodeURIComponent(recipe.id), label: 'Przepis' }} />
    <div className="panel cooking-instruction flow">
      <div className="section-heading"><h2>{step.title}</h2><span>{index + 1} z {recipe.steps.length}</span></div>
      <progress aria-label="Postęp gotowania" value={index + 1} max={recipe.steps.length} /><p>{step.text}</p>
      {portions !== recipe.batch && <small>Liczby w instrukcji źródłowej dotyczą {num(recipe.batch)} porcji. Poniżej podano ilości dla {num(portions)}.</small>}
      {!!items.length && <><h3>Składniki tego etapu</h3><ul>{items.map((item, index) => <li key={item.id + index}>{item.name} · {stageQuantity(item, step, portions, recipe.batch)}
        {item.section ? ' · ' + item.section : ''}{item.note && <small> · {item.note}</small>}</li>)}</ul></>}
    </div>
    <div className="row"><button className="button secondary" disabled={index === 0} onClick={() => setIndex(index - 1)}>Poprzedni krok</button>
      {index + 1 < recipe.steps.length ? <button className="button primary" onClick={() => setIndex(index + 1)}>Następny krok</button> : <Link className="button primary" to={'/przepis/' + recipe.id}>Zakończ gotowanie</Link>}</div>
    {'wakeLock' in navigator && <label className="inline"><input type="checkbox" checked={awake} onChange={event => setAwake(event.target.checked)} /> Utrzymuj ekran aktywny</label>}
  </div>;
}

export function IngredientsPage() {
  const { data, addProduct, editProduct } = useFit();
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Ingredient>();
  const matches = (item: Ingredient) => searchKey(item.name + ' ' + item.id).includes(searchKey(query));
  const filtered = data.book.products.filter(item => item.id === editing?.id || matches(item));
  return <><PageHeader title="Baza składników" description={data.book.products.length + ' produktów'} back={{ to: '/', label: 'Przepisy' }}
    actions={addProduct && !creating && <button className="button primary" type="button" disabled={!!editing} onClick={() => setCreating(true)}><Plus size={18} /> Dodaj składnik do bazy</button>} />
    {creating && addProduct && <ProductForm saveProduct={addProduct} onCancel={() => setCreating(false)} onFinish={product => { setQuery(product.name); setCreating(false); }} />}
    <label className="search"><Search size={20} /><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Szukaj produktu" aria-label="Szukaj produktu" /></label>
    {!filtered.length && <Empty title="Brak pasujących składników" />}
    <div className="list">{filtered.map(item => {
      const basis = productNutritionBasis(item);
      return <article key={item.id} className="panel line-item flow">
      <div className="line-item"><div><strong>{item.name}</strong><small>Na {num(basis.amount)} {basis.unit}</small></div>
        <div className="row"><MacrosInline value={basis.macro} />
          {editProduct && item.id !== editing?.id && <button className="icon-btn" type="button" disabled={creating || !!editing} aria-label={'Edytuj składnik ' + item.name}
            onClick={() => setEditing(item)}><Pencil size={17} /></button>}
        </div>
      </div>
      {editing?.id === item.id && editProduct && <ProductForm initial={editing} saveProduct={next => editProduct(editing, next)}
        onCancel={() => setEditing(undefined)} onFinish={product => { if (!matches(product)) setQuery(product.name); setEditing(undefined); }} />}
    </article>;
    })}</div>
  </>;
}

export function ShoppingPage() {
  const { data, update } = useFit();
  const [recipeId, setRecipeId] = useState('');
  const [copied, setCopied] = useState('');
  const selected = data.book.recipes.filter(recipe => data.shopping.selected[recipe.id] != null);
  const items = shoppingList(selected.map(recipe => ({ ingredients: recipe.ingredients, factor: data.shopping.selected[recipe.id] })));
  const setPortions = (recipe: Recipe, value?: number) => {
    const selected = { ...data.shopping.selected };
    if (value) selected[recipe.id] = value; else delete selected[recipe.id];
    void update({ shopping: { ...data.shopping, selected } });
  };
  const keyOf = (item: typeof items[number]) => item.id + ':' + item.unit;
  const amount = (item: typeof items[number]) => item.amount == null ? (item.unit || 'ilość według potrzeb') : num(item.amount) + ' ' + item.unit;
  return <><PageHeader title="Lista zakupów" description="Składniki z wybranych przepisów" back={{ to: '/wiecej', label: 'Więcej' }} />
    <div className="detail-grid">
      <section className="panel flow"><h2>Wybrane przepisy</h2>
        <label>Dodaj przepis<select value={recipeId} onChange={event => {
          const recipe = data.book.recipes.find(item => item.id === event.target.value);
          if (recipe) setPortions(recipe, recipe.batch);
          setRecipeId('');
        }}><option value="">Wybierz z książki</option>{data.book.recipes.filter(item => !selected.includes(item)).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        {selected.map(recipe => <div className="line-item" key={recipe.id}><strong>{recipe.name}</strong><Stepper label={recipe.name} value={data.shopping.selected[recipe.id]} onChange={value => setPortions(recipe, value)} /><button className="icon-btn" aria-label={'Usuń ' + recipe.name} onClick={() => setPortions(recipe)}><X size={18} /></button></div>)}
      </section>
      <section className="panel flow"><div className="section-heading"><h2>Do kupienia</h2><button className="button secondary" disabled={!items.length} onClick={() => {
        void navigator.clipboard.writeText(items.map(item => (data.shopping.checked.includes(keyOf(item)) ? '✓ ' : '☐ ') + item.name + ' · ' + amount(item)).join('\n'))
          .then(() => setCopied('Skopiowano listę.')).catch(() => setCopied('Brak dostępu do schowka.'));
      }}>Kopiuj</button></div>
        {copied && <p role="status">{copied}</p>}
        {!items.length && <Empty title="Lista zakupów jest pusta" />}
        {items.map(item => {
          const key = keyOf(item), checked = data.shopping.checked.includes(key);
          return <label className={'check-row' + (checked ? ' checked' : '')} key={key}><input type="checkbox" checked={checked} onChange={() => void update({ shopping: {
            ...data.shopping, checked: checked ? data.shopping.checked.filter(id => id !== key) : [...data.shopping.checked, key],
          } })} /><span>{item.name}</span><strong>{amount(item)}</strong></label>;
        })}
      </section>
    </div>
  </>;
}
