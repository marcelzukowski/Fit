import { useState } from 'react';
import { convertIngredientAmount, emptyMacro, macroKeys, parseNumber, type Ingredient, type Macro } from './nutrition';
import { macroLabels, macroUnit, num } from './ui';

export const validMacroValues = (macro: Macro) => macroKeys.every(key => typeof macro[key] === 'number' && Number.isFinite(macro[key]) && macro[key] >= 0);

export function MacroFields({ macro, onChange }: { macro: Macro; onChange: (value: Macro, invalid: boolean) => void }) {
  const [values, setValues] = useState(() => Object.fromEntries(macroKeys.map(key => [key, macro[key]?.toString().replace('.', ',') ?? ''])));
  return <div className="field-grid">{macroKeys.map(key => <label key={key}>{macroLabels[key]} ({macroUnit(key)})<input inputMode="decimal" value={values[key] ?? ''} onChange={event => {
    const raw = event.target.value;
    const next = { ...values, [key]: raw };
    setValues(next);
    onChange({ ...macro, [key]: parseNumber(raw) }, Object.values(next).some(value => value.trim() && parseNumber(value) === null));
  }} /></label>)}</div>;
}

const productUnits = ['g', 'ml', 'szt.'];
const defaultBasis = (unit: string) => unit === 'szt.' ? 1 : 100;

export function ProductForm({ initial, saveProduct, onFinish, onCancel }: {
  initial?: Ingredient;
  saveProduct?: (product: Ingredient) => Promise<boolean>;
  onFinish: (product: Ingredient) => void;
  onCancel: () => void;
}) {
  const [id] = useState(() => initial?.id ?? crypto.randomUUID());
  const [name, setName] = useState(() => initial?.name ?? '');
  const [unit, setUnit] = useState(() => initial ? initial.basisUnit || initial.unit : 'g');
  const [basis, setBasis] = useState(() => initial?.basisAmount?.toString().replace('.', ',') ?? '');
  const [macro, setMacro] = useState(() => initial?.macro ?? emptyMacro());
  const [invalidMacroText, setInvalidMacroText] = useState(false);
  const [saving, setSaving] = useState(false);
  const amount = initial ? parseNumber(basis) : defaultBasis(unit);
  const units = [...new Set([initial?.basisUnit || initial?.unit, ...productUnits].filter(Boolean))];
  const validMacro = macroKeys.every(key => {
    const value = macro[key];
    return value === null ? initial?.macro[key] === null : Number.isFinite(value) && value >= 0;
  });
  const canSave = !saving && !!name.trim() && !!unit.trim() && amount !== null && amount > 0 && !invalidMacroText && validMacro;
  const save = async () => {
    if (!canSave || amount === null) return;
    const sameBasis = unit === initial?.basisUnit && amount === initial.basisAmount;
    const oldUnitAmount = initial?.basisUnit && initial?.equivalent
      ? convertIngredientAmount({ ...initial, amount, unit, equivalent: undefined }, initial.basisUnit) : null;
    const equivalent = oldUnitAmount !== null && initial?.basisAmount && initial.equivalent
      ? { ...initial.equivalent, amount: initial.equivalent.amount * (oldUnitAmount / initial.basisAmount) } : undefined;
    const product: Ingredient = { ...initial, id, name: name.trim(), amount: sameBasis ? initial.amount : amount,
      unit: sameBasis ? initial.unit : unit, basisAmount: amount, basisUnit: unit, macro, ...(initial ? { equivalent } : {}) };
    setSaving(true);
    try { if (!saveProduct || await saveProduct(product)) onFinish(product); }
    finally { setSaving(false); }
  };
  return <section className="picker flow" onKeyDown={event => {
    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    void save();
  }}>
    <h3>{initial ? 'Edytuj składnik' : 'Nowy składnik'}</h3>
    <div className="field-grid">
      <label>Nazwa składnika<input value={name} onChange={event => setName(event.target.value)} /></label>
      <label>Jednostka składnika<select value={unit} onChange={event => {
        setUnit(event.target.value);
        if (initial) setBasis(String(defaultBasis(event.target.value)));
      }}>{!unit && <option value="">Wybierz jednostkę</option>}{units.map(item => <option key={item}>{item}</option>)}</select></label>
      {initial && <label>Ilość bazowa<input inputMode="decimal" value={basis} onChange={event => setBasis(event.target.value)} /></label>}
    </div>
    <p className="muted">{amount !== null && amount > 0 && unit ? `Podaj wartości na ${num(amount)} ${unit}.` : 'Ustaw jednostkę i dodatnią ilość bazową.'}</p>
    <MacroFields macro={macro} onChange={(value, invalid) => { setMacro(value); setInvalidMacroText(invalid); }} />
    <div className="row"><button className="button primary" type="button" disabled={!canSave} onClick={() => void save()}>{initial ? 'Zapisz zmiany składnika' : saveProduct ? 'Zapisz składnik w bazie' : 'Dodaj do posiłku'}</button>
      <button className="button secondary" type="button" disabled={saving} onClick={onCancel}>Anuluj</button></div>
  </section>;
}
