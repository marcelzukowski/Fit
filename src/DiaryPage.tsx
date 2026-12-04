import { CalendarDays, ChevronLeft, ChevronRight, Copy, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { DiaryOperation } from './diary';
import {
  convertIngredientAmount, dayBalance, emptyMacro, entryMacroDiscrepancy, goalForDate, ingredientMacro, macroKeys, type Ingredient,
  type Macro, type MealEntry, parseNumber, type QuickMealTemplate, resizeEntry, restoreEntry, scaleIngredients, scaleMacro,
  sumMacros, warsawDate, warsawTime,
} from './nutrition';
import { useFit } from './state';
import { dateLabel, Empty, macroLabels, MacroTiles, macroUnit, MacrosInline, MenuLink, num, PageHeader, searchKey, shiftDate } from './ui';

const types = ['Śniadanie', 'Drugie śniadanie', 'Obiad', 'Przekąska', 'Kolacja', 'Inne'];
const validValues = (value: Macro) => macroKeys.every(key => value[key] !== null && value[key] >= 0);
const sum = (items: Ingredient[]) => sumMacros(items.map(ingredientMacro));
const todayOr = (date: string | null) => date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : warsawDate();
type Selection = 'recipe' | 'product' | 'manual' | 'quick' | 'template';
const sourceLabels: Record<Selection, string> = { recipe: 'Przepis z książki', product: 'Produkt z bazy', manual: 'Wpis ręczny', quick: 'Własny szybki posiłek', template: 'Zapisany szablon' };

export function DiaryPage() {
  const { data } = useFit();
  const [params, setParams] = useSearchParams();
  const date = todayOr(params.get('data'));
  const balance = dayBalance(data.diary.meals, data.diary.goals, date);
  const items = data.diary.meals.filter(item => item.date === date).sort((a, b) => a.time.localeCompare(b.time));
  return <>
    <PageHeader title="Dziennik" description="Kalorie i makroskładniki" actions={<Link className="button primary" to={'/posilek/nowy?data=' + date}><Plus size={19} /> Dodaj posiłek</Link>} />
    <div className="date-nav panel">
      <button className="icon-btn" aria-label="Poprzedni dzień" onClick={() => setParams({ data: shiftDate(date, -1) })}><ChevronLeft /></button>
      <label className="date-label"><CalendarDays size={18} /><span>{date === warsawDate() ? 'Dzisiaj · ' : ''}{dateLabel(date)}</span>
        <input aria-label="Dzień dziennika" type="date" value={date} onChange={event => event.target.value && setParams({ data: event.target.value })} /></label>
      <button className="icon-btn" aria-label="Następny dzień" onClick={() => setParams({ data: shiftDate(date, 1) })}><ChevronRight /></button>
    </div>
    <div className="detail-grid">
      <section className="panel flow"><div className="section-heading"><h2>Bilans dnia</h2><Link to={'/cele?data=' + date}>Zmień cele</Link></div>
        {macroKeys.map(key => <div key={key} className={'macro-progress ' + key}>
          <div className="section-heading"><strong>{macroLabels[key]}</strong><span>{num(balance.consumed[key])} / {num(balance.target[key])} {macroUnit(key)}</span></div>
          <progress aria-label={macroLabels[key]} value={Math.max(0, balance.consumed[key] ?? 0)} max={Math.max(1, balance.target[key] ?? 0)} />
          <small>{balance.remaining[key] == null ? 'Część wartości odżywczych jest nieznana' : balance.remaining[key] < 0
            ? 'Ponad cel: ' + num(-balance.remaining[key]) + ' ' + macroUnit(key) : 'Pozostało: ' + num(balance.remaining[key]) + ' ' + macroUnit(key)}</small>
        </div>)}
      </section>
      <section className="flow"><div className="section-heading"><h2>Posiłki</h2><span className="muted">{items.length}</span></div>
        {!items.length && <Empty title="Brak posiłków w tym dniu"><Link className="button secondary" to={'/posilek/nowy?data=' + date}>Dodaj posiłek</Link></Empty>}
        {items.map(item => <article className="panel meal-row" key={item.id}>
          <div><div className="overline">{item.mealType} · {item.time}</div><h3>{item.name}</h3>
            <small>{num(item.portions)} porcji · <MacrosInline value={item.macro} />{item.modified ? ' · zmieniony skład' : ''}</small></div>
          <Link className="icon-btn" aria-label={'Edytuj ' + item.name} to={'/posilek/' + encodeURIComponent(item.id)}><Pencil size={18} /></Link>
        </article>)}
      </section>
    </div>
  </>;
}

function MacroFields({ macro, onChange }: { macro: Macro; onChange: (value: Macro) => void }) {
  const [values, setValues] = useState(() => Object.fromEntries(macroKeys.map(key => [key, macro[key]?.toString().replace('.', ',') ?? ''])));
  return <div className="field-grid">{macroKeys.map(key => <label key={key}>{macroLabels[key]} ({macroUnit(key)})<input inputMode="decimal" value={values[key] ?? ''} onChange={event => {
    const raw = event.target.value;
    setValues({ ...values, [key]: raw });
    onChange({ ...macro, [key]: parseNumber(raw) });
  }} /></label>)}</div>;
}

function ProductPicker({ onPick, onClose, products }: { onPick: (ingredient: Ingredient) => void; onClose: () => void; products: Ingredient[] }) {
  const [query, setQuery] = useState('');
  return <div className="picker flow">
    <div className="section-heading"><h3>Baza składników</h3><button type="button" className="plain" onClick={onClose}>Zamknij</button></div>
    <label className="search"><Search size={18} /><input type="search" autoFocus aria-label="Znajdź składnik" placeholder="Znajdź składnik" value={query} onChange={event => setQuery(event.target.value)} /></label>
    <div className="picker-list">{products.filter(item => searchKey(item.name).includes(searchKey(query))).map(item => <button type="button" className="list-choice" key={item.id} onClick={() => onPick({ ...item })}>{item.name}<small>{num(item.basisAmount)} {item.basisUnit}</small></button>)}</div>
  </div>;
}

function IngredientEditor({ items, original, products, change }: { items: Ingredient[]; original?: Ingredient[]; products: Ingredient[]; change: (value: Ingredient[]) => void }) {
  const [picking, setPicking] = useState<number | null>(null);
  const [custom, setCustom] = useState<Ingredient | null>(null);
  const replace = (index: number, ingredient: Ingredient | null) => change(items.flatMap((item, i) => i !== index ? [item] : ingredient ? [ingredient] : []));
  return <div className="flow">
    <div className="section-heading"><h2>Składniki</h2><button type="button" className="button secondary" onClick={() => setPicking(-1)}><Plus size={16} /> Z bazy</button></div>
    {items.map((item, index) => {
      const changed = !!original && !original.some(value => value.id === item.id && value.amount === item.amount && value.unit === item.unit);
      const volume = /^(ml|l)$/i.test(item.unit), mass = /^(g|kg)$/i.test(item.unit);
      const units = [...new Set([item.unit, ...(volume ? ['ml', 'l'] : mass ? ['g', 'kg'] : []), item.basisUnit, item.equivalent?.unit]
        .filter((unit): unit is string => unit !== undefined && (unit === item.unit || convertIngredientAmount({ ...item, amount: 1 }, unit) !== null)))];
      return <div className={'ingredient-edit' + (changed ? ' changed' : '')} key={item.id + ':' + index}>
        <div><strong>{item.name}</strong>{changed && <small>Zmieniony składnik</small>}{!item.amount && item.note && <small>{item.note}</small>}</div>
        <label>Ilość<input aria-label={'Ilość: ' + item.name} key={item.unit} inputMode="decimal" defaultValue={item.amount?.toString().replace('.', ',') ?? ''} onChange={event => {
          replace(index, { ...item, amount: parseNumber(event.target.value) });
        }} /></label>
        <label>Jednostka<select aria-label={'Jednostka: ' + item.name} value={item.unit} onChange={event => {
          const unit = event.target.value;
          replace(index, { ...item, unit, amount: convertIngredientAmount(item, unit) });
        }}>{units.map(unit => <option key={unit}>{unit}</option>)}</select></label>
        <div className="row"><button type="button" className="plain" onClick={() => setPicking(index)}>Podmień</button><button type="button" className="icon-btn danger" aria-label={'Usuń ' + item.name} onClick={() => replace(index, null)}><Trash2 size={17} /></button></div>
      </div>;
    })}
    {picking !== null && <ProductPicker products={products} onClose={() => setPicking(null)} onPick={item => { if (picking < 0) change([...items, item]); else replace(picking, item); setPicking(null); }} />}
    <button className="button secondary" type="button" onClick={() => setCustom({ id: crypto.randomUUID(), name: '', amount: 100, unit: 'g', basisAmount: 100, basisUnit: 'g', macro: emptyMacro() })}>Dodaj własny produkt</button>
    {custom && <section className="picker flow"><h3>Własny produkt</h3>
      <label>Nazwa<input value={custom.name} onChange={event => setCustom({ ...custom, name: event.target.value })} /></label>
      <div className="field-grid">
        <label>Jednostka<select value={custom.basisUnit} onChange={e => setCustom({ ...custom, unit: e.target.value, basisUnit: e.target.value, amount: e.target.value === 'szt.' ? 1 : 100, basisAmount: e.target.value === 'szt.' ? 1 : 100 })}><option>g</option><option>ml</option><option>szt.</option></select></label>
        <div className="muted">Podaj wartości na {custom.basisAmount} {custom.basisUnit}</div>
      </div>
      <MacroFields macro={custom.macro} onChange={macro => setCustom({ ...custom, macro })} />
      <div className="row"><button className="button secondary" type="button" onClick={() => setCustom(null)}>Anuluj</button>
        <button className="button primary" type="button" disabled={!custom.name.trim() || !validValues(custom.macro)} onClick={() => { change([...items, { ...custom, name: custom.name.trim() }]); setCustom(null); }}>Dodaj produkt</button></div>
    </section>}
  </div>;
}

function newMeal(date: string): MealEntry {
  return { id: crypto.randomUUID(), date, time: warsawTime(), mealType: types[0], sourceType: 'manual', name: '', portions: 1, original: { ingredients: [], macro: emptyMacro() },
    ingredients: [], macro: emptyMacro(), modified: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
}

const toTemplate = (meal: MealEntry, id: string, createdAt = new Date().toISOString()): QuickMealTemplate => ({
  id, name: meal.name, portions: meal.portions, ingredients: structuredClone(meal.ingredients), macro: meal.macro, createdAt, updatedAt: new Date().toISOString(),
});

export function MealPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { data, draft, submit } = useFit();
  const navigate = useNavigate();
  const isNew = !id || id === 'nowy';
  const date = todayOr(params.get('data'));
  const recipe = data.book.recipes.find(item => item.id === params.get('przepis'));
  const chosenTemplate = data.diary.templates.find(item => item.id === params.get('szablon'));
  const original = data.diary.meals.find(item => item.id === id);
  const draftKey = 'meal:' + (isNew ? date + ':' + (recipe?.id ?? chosenTemplate?.id ?? '') : id);
  const cached = data.drafts[draftKey] as MealEntry | undefined;
  const [meal, setMeal] = useState<MealEntry>(() => {
    if (cached) return cached;
    if (original) return structuredClone(original);
    const item = newMeal(date);
    if (recipe) return { ...item, name: recipe.name, sourceType: 'recipe', recipeId: recipe.id, original: { ingredients: structuredClone(recipe.ingredients), macro: recipe.macro },
      ingredients: structuredClone(recipe.ingredients), macro: recipe.macro };
    if (chosenTemplate) return { ...item, name: chosenTemplate.name, sourceType: 'template', templateId: chosenTemplate.id, portions: chosenTemplate.portions,
      original: { ingredients: scaleIngredients(chosenTemplate.ingredients, 1 / chosenTemplate.portions), macro: scaleMacro(chosenTemplate.macro, 1 / chosenTemplate.portions) },
      ingredients: structuredClone(chosenTemplate.ingredients), macro: chosenTemplate.macro };
    return item;
  });
  const [expected] = useState(() => cached && !isNew ? (data.drafts[draftKey + ':expected'] as MealEntry | undefined) ?? original : original);
  const [portions, setPortions] = useState(() => String(meal.portions).replace('.', ','));
  const [picker, setPicker] = useState<Selection | null>(isNew && !recipe && !chosenTemplate && !cached ? 'recipe' : null);
  const [showChoices, setShowChoices] = useState(isNew && !recipe && !chosenTemplate && !cached);
  const [query, setQuery] = useState('');
  const [saveTemplate, setSaveTemplate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editorKey, setEditorKey] = useState(0);
  const [error, setError] = useState('');
  const backTo = params.get('z')?.startsWith('/przepis/') ? params.get('z')! : '/dziennik?data=' + meal.date;

  const change = (next: MealEntry) => {
    setMeal(next);
    if (!isNew && !cached) void draft(draftKey + ':expected', expected).catch(() => undefined);
    void draft(draftKey, next).catch(() => undefined);
  };
  if (!isNew && !original && !cached) return <><PageHeader title="Posiłek" back={{ to: '/dziennik', label: 'Dziennik' }} /><Empty title="Ten wpis jest niedostępny" /></>;

  const select = (kind: Selection, key?: string) => {
    const next = { ...newMeal(meal.date), id: meal.id, mealType: meal.mealType, time: meal.time, sourceType: kind };
    if (kind === 'recipe') {
      const item = data.book.recipes.find(item => item.id === key);
      if (!item) return;
      Object.assign(next, { name: item.name, recipeId: item.id, ingredients: structuredClone(item.ingredients), macro: item.macro, original: { ingredients: structuredClone(item.ingredients), macro: item.macro } });
    }
    if (kind === 'template') {
      const item = data.diary.templates.find(item => item.id === key);
      if (!item) return;
      Object.assign(next, { name: item.name, templateId: item.id, portions: item.portions, ingredients: structuredClone(item.ingredients), macro: item.macro,
        original: { ingredients: scaleIngredients(item.ingredients, 1 / item.portions), macro: scaleMacro(item.macro, 1 / item.portions) } });
    }
    if (kind === 'product') {
      const item = data.book.products.find(item => item.id === key);
      if (!item) return;
      const macro = ingredientMacro(item);
      Object.assign(next, { name: item.name, ingredients: [{ ...item }], macro, original: { ingredients: [{ ...item }], macro } });
    }
    setPortions(String(next.portions).replace('.', ','));
    setShowChoices(false);
    setPicker(null);
    change(next);
  };
  const cleanDraft = async () => {
    await draft(draftKey, undefined);
    await draft(draftKey + ':expected', undefined);
  };
  const save = async (event?: FormEvent) => {
    event?.preventDefault();
    if (submitting) return;
    if (!meal.name.trim() || !meal.date || !meal.time || parseNumber(portions) == null || parseNumber(portions)! <= 0 ||
      meal.ingredients.some(item => item.amount != null && item.amount < 0) ||
      (meal.sourceType === 'manual' && !validValues(meal.macro)) || (meal.sourceType === 'quick' && !meal.ingredients.length)) {
      setError('Uzupełnij nazwę, datę, godzinę, dodatnią liczbę porcji i poprawne wartości posiłku.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const next = { ...meal, name: meal.name.trim(), updatedAt: new Date().toISOString() };
      if (meal.sourceType === 'quick' || meal.sourceType === 'manual') {
        if (isNew && !expected) {
          next.original = { ingredients: scaleIngredients(next.ingredients, 1 / next.portions), macro: scaleMacro(next.macro, 1 / next.portions) };
          next.modified = false;
        }
      }
      const operations: DiaryOperation[] = [{ kind: 'meal', id: next.id, next, expected: expected ?? null }];
      if (saveTemplate) {
        const template = toTemplate(next, crypto.randomUUID());
        operations.push({ kind: 'template', id: template.id, expected: null, next: template });
      }
      if (await submit({ role: 'diary', operations })) { await cleanDraft(); navigate('/dziennik?data=' + next.date); }
    } finally { setSubmitting(false); }
  };
  if (showChoices) return <>
    <PageHeader title="Dodaj posiłek" description={dateLabel(meal.date)} back={{ to: backTo, label: 'Dziennik' }} />
    <div className="panel flow"><h2>Skąd pochodzi posiłek?</h2><div className="chips">{(Object.keys(sourceLabels) as Selection[]).map(kind => <button type="button" className="chip" aria-pressed={picker === kind} key={kind} onClick={() => {
      if (kind === 'quick' || kind === 'manual') select(kind); else { setPicker(kind); setQuery(''); }
    }}>{sourceLabels[kind]}</button>)}</div>
      <label className="search"><Search size={18} /><input type="search" aria-label="Szukaj źródła posiłku" placeholder="Szukaj po nazwie" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <div className="picker-list">{(picker === 'template' ? data.diary.templates : picker === 'product' ? data.book.products : data.book.recipes)
        .filter(item => searchKey(item.name).includes(searchKey(query))).map(item => <button className="list-choice" key={item.id} onClick={() => select(picker ?? 'recipe', item.id)}>{item.name}<MacrosInline value={item.macro} /></button>)}</div>
    </div>
  </>;

  const currentOriginal = scaleIngredients(meal.original.ingredients, meal.portions);
  const discrepancy = entryMacroDiscrepancy(meal);
  const isRecipe = meal.sourceType === 'recipe';
  return <>
    <PageHeader title={isNew ? isRecipe ? 'Zjedzona porcja' : sourceLabels[meal.sourceType as Selection] ?? 'Nowy posiłek' : 'Edytuj posiłek'}
      description={isNew ? undefined : meal.name} back={{ to: backTo, label: 'Wróć' }} />
    <form className="detail-grid" onSubmit={event => void save(event)}>
      <section className="panel flow">
        <h2>Szczegóły posiłku</h2>
        <label>Nazwa<input required value={meal.name} onChange={event => change({ ...meal, name: event.target.value })} /></label>
        <div className="field-grid">
          <label>Data<input type="date" required value={meal.date} onChange={event => change({ ...meal, date: event.target.value })} /></label>
          <label>Godzina<input type="time" required value={meal.time} onChange={event => change({ ...meal, time: event.target.value })} /></label>
          <label>Rodzaj posiłku<select value={meal.mealType} onChange={event => change({ ...meal, mealType: event.target.value })}>{types.map(type => <option key={type}>{type}</option>)}</select></label>
          <label>Zjedzone porcje<input inputMode="decimal" required value={portions} onChange={event => {
            const value = event.target.value; setPortions(value);
            const number = parseNumber(value);
            if (number != null && number > 0) { change(resizeEntry(meal, number)); setEditorKey(editorKey + 1); }
          }} /></label>
        </div>
        {meal.sourceType === 'manual' ? <MacroFields key={editorKey} macro={meal.macro} onChange={macro => change({ ...meal, macro, modified: !isNew,
          original: isNew ? { ingredients: [], macro: scaleMacro(macro, 1 / meal.portions) } : meal.original })} /> : <>
          <h3>Aktualne makro</h3><MacroTiles value={meal.macro} />
          {(isRecipe || meal.sourceType === 'template') && <><p className="muted">Oryginalnie: <MacrosInline value={scaleMacro(meal.original.macro, meal.portions)} /></p>
            {meal.modified && <div><span className="muted">Zmiana: </span><MacrosInline value={{
              kcal: meal.macro.kcal == null || meal.original.macro.kcal == null ? null : meal.macro.kcal - meal.original.macro.kcal * meal.portions,
              protein: meal.macro.protein == null || meal.original.macro.protein == null ? null : meal.macro.protein - meal.original.macro.protein * meal.portions,
              carbs: meal.macro.carbs == null || meal.original.macro.carbs == null ? null : meal.macro.carbs - meal.original.macro.carbs * meal.portions,
              fat: meal.macro.fat == null || meal.original.macro.fat == null ? null : meal.macro.fat - meal.original.macro.fat * meal.portions,
            }} /></div>}
            {isRecipe && macroKeys.some(key => Math.abs(discrepancy[key] ?? 0) > (key === 'kcal' ? 5 : 2)) && <p className="status info">Makro przepisu różni się od sumy znanych wartości składników.</p>}
            {meal.modified && <button className="button secondary" type="button" onClick={() => { change(restoreEntry(meal)); setEditorKey(editorKey + 1); }}>Przywróć oryginał</button>}
          </>}
        </>}
        {isNew && meal.sourceType === 'quick' && <label className="inline"><input type="checkbox" checked={saveTemplate} onChange={event => setSaveTemplate(event.target.checked)} /> Zapisz także jako szablon</label>}
        {error && <p className="status error" role="alert">{error}</p>}
        <button className="button primary" disabled={submitting}><Plus size={18} /> {isNew ? 'Dodaj do dziennika' : 'Zapisz zmiany'}</button>
        {cached && <button className="plain" type="button" onClick={() => {
          if (window.confirm('Usunąć niezapisaną wersję roboczą?')) void cleanDraft().then(() => navigate(backTo));
        }}>Porzuć wersję roboczą</button>}
        {!isNew && <button type="button" className="plain danger" disabled={submitting} onClick={() => {
          if (window.confirm('Usunąć ten wpis z dziennika?')) void submit({ role: 'diary', operations: [{ kind: 'meal', id: meal.id, expected: expected ?? null, next: null }] })
            .then(async ok => { if (ok) { await cleanDraft(); navigate(backTo); } });
        }}>Usuń wpis</button>}
      </section>
      {meal.sourceType !== 'manual' && <section className="panel">
        <IngredientEditor key={editorKey} items={meal.ingredients} original={isRecipe || meal.sourceType === 'template' ? currentOriginal : undefined}
          products={data.book.products} change={ingredients => change({ ...meal, ingredients, macro: sum(ingredients), modified: true })} />
      </section>}
    </form>
  </>;
}

export function GoalsPage() {
  const { data, submit } = useFit();
  const [params] = useSearchParams();
  const [date, setDate] = useState(todayOr(params.get('data')));
  const [m, setMacro] = useState(() => goalForDate(data.diary.goals, date));
  const [pending, setPending] = useState(false);
  const [revision, revise] = useState(0);
  return <><PageHeader title="Dzienne cele" back={{ to: '/dziennik', label: 'Dziennik' }} />
    <form className="panel flow narrow" onSubmit={event => {
      event.preventDefault();
      if (!validValues(m) || !date) return;
      setPending(true);
      void submit({ role: 'diary', operations: [{ kind: 'goal', id: date, expected: data.diary.goals.find(item => item.date === date) ?? null, next: { date, macro: m } }] }).finally(() => setPending(false));
    }}>
      <label>Obowiązuje od<input type="date" required value={date} onChange={event => { if (event.target.value) { setDate(event.target.value); setMacro(goalForDate(data.diary.goals, event.target.value)); revise(revision + 1); } }} /></label>
      <MacroFields key={revision} macro={m} onChange={setMacro} />
      <p className="muted">Energia z makroskładników: {num(m.protein == null || m.carbs == null || m.fat == null ? null : m.protein * 4 + m.carbs * 4 + m.fat * 9)} kcal</p>
      <button className="button primary" disabled={!validValues(m) || pending}>Zapisz cele</button>
    </form>
  </>;
}

export function TemplatesPage() {
  const { data, submit } = useFit();
  const [query, setQuery] = useState('');
  const templates = data.diary.templates.filter(item => searchKey(item.name).includes(searchKey(query)));
  return <><PageHeader title="Własne posiłki" description="Szablony do wielokrotnego użycia" back={{ to: '/wiecej', label: 'Więcej' }}
    actions={<Link className="button primary" to="/szablony/nowy"><Plus size={18} /> Nowy szablon</Link>} />
    <label className="search"><Search size={18} /><input type="search" aria-label="Szukaj szablonu" placeholder="Szukaj szablonu" value={query} onChange={event => setQuery(event.target.value)} /></label>
    {!templates.length && <Empty title="Brak pasujących szablonów"><Link className="button secondary" to="/szablony/nowy">Utwórz szablon</Link></Empty>}
    <div className="list">{templates.map(item => <article key={item.id} className="panel flow">
      <MenuLink icon={<Plus size={20} />} to={'/posilek/nowy?szablon=' + encodeURIComponent(item.id)} title={item.name} detail={num(item.portions) + ' porcji · ' + num(item.macro.kcal) + ' kcal'} />
      <div className="row">
        <Link className="button secondary" to={'/szablony/' + encodeURIComponent(item.id)}><Pencil size={16} /> Edytuj</Link>
        <Link className="button secondary" to={'/szablony/nowy?kopia=' + encodeURIComponent(item.id)}><Copy size={16} /> Kopiuj</Link>
        <button className="button secondary danger" onClick={() => {
          if (window.confirm('Usunąć ten szablon?')) void submit({ role: 'diary', operations: [{ kind: 'template', id: item.id, expected: item, next: null }] });
        }}><Trash2 size={16} /> Usuń</button>
      </div>
    </article>)}</div>
  </>;
}

export function TemplateEdit() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { data, submit, draft } = useFit();
  const navigate = useNavigate();
  const existing = data.diary.templates.find(item => item.id === id);
  const copy = data.diary.templates.find(item => item.id === params.get('kopia'));
  const key = 'template:' + (id ?? 'nowy') + ':' + (copy?.id ?? '');
  const [pending, setPending] = useState(false);
  const [record, setRecord] = useState<QuickMealTemplate>(() => (data.drafts[key] as QuickMealTemplate | undefined) ?? structuredClone(existing ?? {
    id: crypto.randomUUID(), name: copy ? copy.name + ' (kopia)' : '', portions: copy?.portions ?? 1, ingredients: copy?.ingredients ?? [],
    macro: copy?.macro ?? emptyMacro(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  }));
  const [expected] = useState(() => (data.drafts[key + ':expected'] as QuickMealTemplate | undefined) ?? existing);
  const [portions, setPortions] = useState(String(record.portions).replace('.', ','));
  const change = (next: QuickMealTemplate) => {
    setRecord(next);
    if (expected) void draft(key + ':expected', expected).catch(() => undefined);
    void draft(key, next).catch(() => undefined);
  };
  const clearDraft = async () => { await draft(key, undefined); await draft(key + ':expected', undefined); };
  return <><PageHeader title={existing ? 'Edytuj szablon' : 'Nowy własny posiłek'} back={{ to: '/szablony', label: 'Własne posiłki' }} />
    <form className="detail-grid" onSubmit={event => {
      event.preventDefault();
      if (!record.name.trim() || !record.ingredients.length || record.ingredients.some(item => item.amount != null && item.amount < 0) || !(parseNumber(portions)! > 0)) return;
      setPending(true);
      void submit({ role: 'diary', operations: [{ kind: 'template', id: record.id, expected: expected ?? null, next: { ...record, name: record.name.trim(), updatedAt: new Date().toISOString() } }] })
        .then(async ok => { if (ok) { await clearDraft(); navigate('/szablony'); } }).finally(() => setPending(false));
    }}>
      <section className="panel flow">
        <label>Nazwa<input required value={record.name} onChange={event => change({ ...record, name: event.target.value })} /></label>
        <label>Liczba porcji w całym szablonie<input inputMode="decimal" required value={portions} onChange={event => {
          const raw = event.target.value, next = parseNumber(raw); setPortions(raw);
          if (next != null && next > 0) change({ ...record, portions: next });
        }} /></label>
        <h3>Makro całego szablonu</h3><MacroTiles value={record.macro} />
        <p className="muted">Na porcję: <MacrosInline value={scaleMacro(record.macro, 1 / record.portions)} /></p>
        <button className="button primary" disabled={pending || !record.name.trim() || !record.ingredients.length || !(parseNumber(portions)! > 0)}>Zapisz szablon</button>
        {!!data.drafts[key] && <button type="button" className="plain" onClick={() => {
          if (window.confirm('Usunąć niezapisaną wersję roboczą?')) void clearDraft().then(() => navigate('/szablony'));
        }}>Porzuć wersję roboczą</button>}
      </section>
      <section className="panel"><IngredientEditor items={record.ingredients} products={data.book.products}
        change={ingredients => change({ ...record, ingredients, macro: sum(ingredients) })} /></section>
    </form>
  </>;
}
