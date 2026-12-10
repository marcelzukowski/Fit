import { Search } from 'lucide-react';
import { useState } from 'react';
import type { Ingredient } from './nutrition';
import { ProductForm } from './ProductForm';
import { num, searchKey } from './ui';

export function ProductPicker({ onPick, onClose, products, addProduct }: {
  onPick: (ingredient: Ingredient) => void; onClose: () => void; products: Ingredient[];
  addProduct?: (product: Ingredient) => Promise<boolean>;
}) {
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const matches = products.filter(item => searchKey(item.name).includes(searchKey(query)));
  return <div className="picker flow">
    <div className="section-heading"><h3>Baza składników</h3><button type="button" className="plain" onClick={onClose}>Zamknij</button></div>
    {creating && addProduct ? <ProductForm saveProduct={addProduct} onFinish={onPick} onCancel={() => setCreating(false)} /> : <>
    {addProduct && <button className="button secondary" type="button" onClick={() => setCreating(true)}>Dodaj składnik do bazy</button>}
    <label className="search"><Search size={18} /><input type="search" autoFocus aria-label="Znajdź składnik" placeholder="Znajdź składnik" value={query} onChange={event => setQuery(event.target.value)} /></label>
    {!matches.length ? <p className="muted">Brak pasujących składników.</p> : <div className="picker-list">{matches.map(item =>
      <button type="button" className="list-choice" key={item.id} onClick={() => onPick({ ...item })}>{item.name}<small>{num(item.basisAmount)} {item.basisUnit}</small></button>)}</div>}
    </>}
  </div>;
}
