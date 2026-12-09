import { useState } from 'react';
import { emptyMacro, macroKeys, parseNumber, type Ingredient, type Macro } from './nutrition';
import { macroLabels, macroUnit } from './ui';

export const validMacroValues = (macro: Macro) => macroKeys.every(key => typeof macro[key] === 'number' && Number.isFinite(macro[key]) && macro[key] >= 0);

export function MacroFields({ macro, onChange }: { macro: Macro; onChange: (value: Macro) => void }) {
  const [values, setValues] = useState(() => Object.fromEntries(macroKeys.map(key => [key, macro[key]?.toString().replace('.', ',') ?? ''])));
  return <div className="field-grid">{macroKeys.map(key => <label key={key}>{macroLabels[key]} ({macroUnit(key)})<input inputMode="decimal" value={values[key] ?? ''} onChange={event => {
    const raw = event.target.value;
    setValues({ ...values, [key]: raw });
    onChange({ ...macro, [key]: parseNumber(raw) });
  }} /></label>)}</div>;
}

export function ProductForm({ addProduct, onFinish, onCancel }: {
  addProduct?: (product: Ingredient) => Promise<boolean>;
  onFinish: (product: Ingredient) => void;
  onCancel: () => void;
}) {
  const [id] = useState(() => crypto.randomUUID());
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('g');
  const [macro, setMacro] = useState(emptyMacro);
  const [saving, setSaving] = useState(false);
  const amount = unit === 'szt.' ? 1 : 100;
  const canSave = !saving && !!name.trim() && validMacroValues(macro);
  const save = async () => {
    if (!canSave) return;
    const product: Ingredient = { id, name: name.trim(), amount, unit, basisAmount: amount, basisUnit: unit, macro };
    setSaving(true);
    try { if (!addProduct || await addProduct(product)) onFinish(product); }
    finally { setSaving(false); }
  };
  return <section className="picker flow" onKeyDown={event => {
    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    void save();
  }}>
    <h3>Nowy składnik</h3>
    <div className="field-grid">
      <label>Nazwa składnika<input value={name} onChange={event => setName(event.target.value)} /></label>
      <label>Jednostka składnika<select value={unit} onChange={event => setUnit(event.target.value)}><option>g</option><option>ml</option><option>szt.</option></select></label>
    </div>
    <p className="muted">Podaj wartości na {amount} {unit}.</p>
    <MacroFields macro={macro} onChange={setMacro} />
    <div className="row"><button className="button primary" type="button" disabled={!canSave} onClick={() => void save()}>{addProduct ? 'Zapisz składnik w bazie' : 'Dodaj do posiłku'}</button>
      <button className="button secondary" type="button" disabled={saving} onClick={onCancel}>Anuluj</button></div>
  </section>;
}
