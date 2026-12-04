import { CalendarDays, Plus, Scale } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { parseNumber, warsawDate } from './nutrition';
import { useFit } from './state';
import { type Weight, weightTrend } from './tracker';
import { dateLabel, Empty, num, PageHeader, shiftDate } from './ui';

const ranges = [['7 dni', 0], ['Miesiąc', 1], ['Kwartał', 3], ['Pół roku', 6], ['Rok', 12], ['5 lat', 60]] as const;
const days = (date: string) => Date.parse(date) / 86_400_000;
function cutoff(now: string, months: number) {
  if (!months) return shiftDate(now, -6);
  const date = new Date(now + 'T12:00:00Z');
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - months);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, last));
  return date.toISOString().slice(0, 10);
}

function WeightChart({ points }: { points: ReturnType<typeof weightTrend> }) {
  const [values, setValues] = useState(true);
  const [trend, setTrend] = useState(true);
  const [selected, setSelected] = useState<string>();
  const point = points.find(item => item.date === selected) ?? points.at(-1);
  const chartValues = points.flatMap(item => [values ? item.kg : null, trend ? item.mean7 : null]).filter((item): item is number => item !== null);
  const min = Math.min(...chartValues) - 0.3;
  const max = Math.max(...chartValues) + 0.3;
  const start = points[0] ? days(points[0].date) : 0, end = points.at(-1) ? days(points.at(-1)!.date) : start;
  const x = (date: string) => start === end ? 330 : 50 + (days(date) - start) / (end - start) * 594;
  const y = (kg: number) => 206 - (kg - min) / (max - min) * 180;
  const path = (key: 'kg' | 'mean7') => points.flatMap(item => item[key] === null ? [] : [x(item.date) + ',' + y(item[key])]).join(' ');
  return <div className="flow">
    <div className="row legend"><label className="inline"><input type="checkbox" checked={values} onChange={event => setValues(event.target.checked)} /> Pomiary</label>
      <label className="inline"><input className="trend-toggle" type="checkbox" checked={trend} onChange={event => setTrend(event.target.checked)} /> Średnia 7 pomiarów</label></div>
    {!chartValues.length ? <Empty title={points.length ? 'Brak danych dla włączonych przebiegów' : 'Brak pomiarów w tym zakresie'} /> : <>
      <svg className="weight-chart" viewBox="0 0 680 248" role="img" aria-label="Wykres masy ciała w kilogramach"
        onPointerMove={event => {
          const box = event.currentTarget.getBoundingClientRect();
          const at = (event.clientX - box.left) * 680 / box.width;
          setSelected(points.reduce((best, item) => Math.abs(x(best.date) - at) <= Math.abs(x(item.date) - at) ? best : item).date);
        }}>
        {[0, 1, 2, 3].map(index => {
          const kg = min + index * (max - min) / 3, pos = y(kg);
          return <g key={index}><line x1="48" x2="653" y1={pos} y2={pos} stroke="#dce4da" /><text x="42" y={pos + 4} textAnchor="end">{num(kg)}</text></g>;
        })}
        {values && <polyline fill="none" stroke="#245b43" strokeWidth="3" vectorEffect="non-scaling-stroke" strokeLinejoin="round" points={path('kg')} />}
        {trend && <polyline fill="none" stroke="#a26738" strokeWidth="3" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeDasharray="5 5" points={path('mean7')} />}
        {point && <><line x1={x(point.date)} x2={x(point.date)} y1="22" y2="206" stroke="#a6b4a7" strokeDasharray="4 4" />
          {values && <circle cx={x(point.date)} cy={y(point.kg)} r="5" fill="#245b43" />}
          {trend && point.mean7 !== null && <circle cx={x(point.date)} cy={y(point.mean7)} r="5" fill="#a26738" />}</>}
        <text x="50" y="233">{dateLabel(points[0].date)}</text>
        {end !== start && <text x="644" y="233" textAnchor="end">{dateLabel(points.at(-1)!.date)}</text>}
      </svg>
      {point && <div className="selected-point"><strong>{dateLabel(point.date)}</strong>{values && <span>{num(point.kg)} kg</span>}
        {trend && point.mean7 !== null && <span>Średnia {num(point.mean7)} kg</span>}</div>}
      {points.length > 1 && <label>Wybierz pomiar z wykresu<input type="range" min="0" max={points.length - 1} value={point ? points.indexOf(point) : 0}
        onChange={event => setSelected(points[Number(event.target.value)].date)} /></label>}
    </>}
  </div>;
}

export function WeightPage({ history = false }: { history?: boolean }) {
  const { data } = useFit();
  const [months, setMonths] = useState(1);
  const points = weightTrend(data.tracker.weights);
  const last = points.at(-1);
  const delta = last?.mean7 != null && points.at(-8)?.mean7 != null ? last.mean7 - points.at(-8)!.mean7! : null;
  const today = warsawDate();
  const visible = points.filter(item => item.date >= cutoff(today, months) && item.date <= today);
  return <>
    <PageHeader title={history ? 'Historia pomiarów' : 'Masa ciała'} description={history ? undefined : 'Pomiary i średnia krocząca'}
      back={history ? { to: '/waga', label: 'Waga' } : undefined} actions={<Link className="button primary" to="/waga/dodaj"><Plus size={19} /> Dodaj pomiar</Link>} />
    {!history && <div className="weight-layout">
      <section className="panel flow"><div className="weight-hero">
        <div className="stat"><span><Scale size={17} /> Ostatni pomiar</span><strong>{num(last?.kg)} <small>kg</small></strong><span>{last ? dateLabel(last.date) : 'Brak zapisanych pomiarów'}</span></div>
        <div className="stat"><span>Średnia 7 pomiarów</span><strong>{num(last?.mean7)} <small>kg</small></strong><span>{delta == null ? 'Potrzeba 14 pomiarów do porównania' : (delta > 0 ? '+' : '') + num(delta) + ' kg względem poprzednich 7'}</span></div>
      </div>
      <h2>Zmiana masy w czasie</h2><div className="chips">{ranges.map(([label, amount]) => <button className="chip" key={amount} aria-pressed={months === amount} onClick={() => setMonths(amount)}>{label}</button>)}</div>
      <WeightChart points={visible} /></section>
      <section className="panel flow"><div className="section-heading"><h2>Ostatnie pomiary</h2><Link to="/waga/historia">Historia</Link></div>
        <WeightList items={[...data.tracker.weights].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8)} /></section>
    </div>}
    {history && <section className="panel flow"><WeightList items={[...data.tracker.weights].sort((a, b) => b.date.localeCompare(a.date))} /></section>}
  </>;
}

const WeightList = ({ items }: { items: Weight[] }) => items.length ? <div className="list">{items.map((item, index) =>
  <Link className="line-item weight-line" key={item.date + index} to={'/waga/dodaj?data=' + item.date}>
    <span><CalendarDays size={16} /> {dateLabel(item.date)}{item.note && <small>{item.note}</small>}</span><strong>{num(item.kg)} kg</strong>
  </Link>)}</div> : <Empty title="Brak pomiarów" />;

export function WeightEntry({ initialDate }: { initialDate?: string }) {
  const { data, submit, draft } = useFit();
  const start = initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate) ? initialDate : warsawDate();
  const key = 'weight:' + start;
  const existing = (date: string) => data.tracker.weights.find(item => item.date === date) ?? null;
  const cached = data.drafts[key] as { date: string; kg: string; note: string; expected: Weight | null } | undefined;
  const [form, set] = useState(() => cached ?? { date: start, kg: existing(start)?.kg.toString().replace('.', ',') ?? '', note: existing(start)?.note ?? '', expected: existing(start) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const change = (next: typeof form) => { set(next); setDone(false); void draft(key, next).catch(() => undefined); };
  return <><PageHeader title="Pomiar masy ciała" back={{ to: '/waga', label: 'Waga' }} />
    <form className="panel flow narrow" onSubmit={event => {
      event.preventDefault();
      const kg = parseNumber(form.kg);
      if (kg == null || kg <= 0 || !form.date) { setError('Wprowadź poprawną datę i dodatnią masę.'); return; }
      setError('');
      setBusy(true);
      void submit({ role: 'tracker', operation: { kind: 'weight', weight: { date: form.date, kg, note: form.note }, expected: form.expected } }).then(async ok => {
        if (ok) { await draft(key, undefined); setDone(true); }
      }).finally(() => setBusy(false));
    }}>
      <label>Data pomiaru<input type="date" required value={form.date} onChange={e => {
        const date = e.target.value, expected = existing(date);
        change({ date, expected, kg: expected?.kg.toString().replace('.', ',') ?? '', note: expected?.note ?? '' });
      }} /></label>
      <label>Masa (kg)<input inputMode="decimal" required placeholder="0,00" value={form.kg} onChange={e => change({ ...form, kg: e.target.value })} /></label>
      <label>Uwagi<textarea value={form.note} onChange={e => change({ ...form, note: e.target.value })} /></label>
      {form.expected && <p className="muted">Dla tej daty jest już pomiar. Zapis zaktualizuje istniejący wpis.</p>}
      {error && <p className="status error" role="alert">{error}</p>}
      {!done ? <button className="button primary" disabled={busy}>Zapisz pomiar</button> : <Link className="button primary" to="/waga">Wróć do wagi</Link>}
    </form>
  </>;
}
