import type { ReactNode } from 'react';
import { ArrowLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { macroKeys, type Macro } from './nutrition';

const format = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 });
const day = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', dateStyle: 'medium' });
const timestamp = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', dateStyle: 'medium', timeStyle: 'short' });
export const num = (amount: number | null | undefined) => amount == null ? '—' : format.format(amount);
export const dateLabel = (iso: string | null | undefined) => iso ? day.format(new Date(iso)) : 'Data nieznana';
export const stamp = (iso?: string) => iso ? timestamp.format(new Date(iso)) : '—';
export const macroLabels = { kcal: 'Kalorie', protein: 'Białko', carbs: 'Węglowodany', fat: 'Tłuszcz' };
export const macroUnit = (key: typeof macroKeys[number]) => key === 'kcal' ? 'kcal' : 'g';
export const searchKey = (text: string) => text.toLocaleLowerCase('pl').normalize('NFD').replace(/\p{Diacritic}/gu, '').replaceAll('ł', 'l');
export const shiftDate = (date: string, days: number) => {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export function PageHeader({ title, description, back, actions }: { title: string; description?: string; back?: { to: string; label: string }; actions?: ReactNode }) {
  return <header className="page-heading">
    <div>{back && <Link className="back" to={back.to}><ArrowLeft size={16} />{back.label}</Link>}
      <h1>{title}</h1>{description && <p>{description}</p>}
    </div>
    {actions && <div className="heading-actions">{actions}</div>}
  </header>;
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><strong>{title}</strong>{children && <div>{children}</div>}</div>;
}
export function MacroTiles({ value }: { value: Macro }) {
  return <div className="macro-grid">{macroKeys.map(key => <div className="macro-tile" key={key}>
    <strong>{num(value[key])}{value[key] !== null && <small> {macroUnit(key)}</small>}</strong><span>{macroLabels[key]}</span>
  </div>)}</div>;
}
export function MacrosInline({ value }: { value: Macro }) {
  return <span className="macros-inline">{num(value.kcal)} kcal · B {num(value.protein)} · W {num(value.carbs)} · T {num(value.fat)} g</span>;
}
export function Stepper({ value, onChange, label, step = 1 }: { value: number; onChange: (value: number) => void; label: string; step?: number }) {
  return <div className="stepper">
    <button type="button" className="icon-btn" aria-label={'Zmniejsz: ' + label} onClick={() => onChange(Math.max(step, value - step))} disabled={value <= step}><Minus size={16} /></button>
    <output aria-label={label}>{num(value)}</output>
    <button type="button" className="icon-btn" aria-label={'Zwiększ: ' + label} onClick={() => onChange(value + step)}><Plus size={16} /></button>
  </div>;
}
export const MenuLink = ({ to, icon, title, detail }: { to: string; icon: ReactNode; title: string; detail?: string }) => <Link className="menu-link" to={to}>
  <span className="menu-icon">{icon}</span><span><strong>{title}</strong>{detail && <small>{detail}</small>}</span><ChevronRight size={19} />
</Link>;
