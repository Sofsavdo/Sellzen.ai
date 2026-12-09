// Admin jadvali: qidiruv, filtrlar, ustun bo'yicha saralash, sahifalash, CSV; telefonda har qator kartochka (ustun nomi bilan).
// Barcha admin bo'limlari shu bitta komponentdan foydalanadi — ko'rinish va filtrlar hamma joyda bir xil ishlaydi.
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Search, SlidersHorizontal, X } from 'lucide-react';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { L } from '../i18n';

export interface Col<T> {
  key: string;
  label: string;
  /** Katakdagi ko'rinish (bo'lmasa — value). */
  render?: (r: T) => ReactNode;
  /** Saralash, qidiruv va CSV uchun qiymat. Bo'lmasa ustun saralanmaydi. */
  value?: (r: T) => string | number | null | undefined;
  align?: 'right' | 'center';
  /** Telefonda kartochka sarlavhasi (odatda birinchi ustun). */
  primary?: boolean;
  /** Telefonda ko'rsatilmaydi (ikkinchi darajali ma'lumot). */
  hideMobile?: boolean;
  /** CSV ga kirmaydi (masalan, tugmalar ustuni). */
  noCsv?: boolean;
  width?: string;
}
export interface Filter { id: string; label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }

export function AdminTable<T>({ rows, cols, rowKey, search, filters = [], pageSize = 50, csv, empty, tools, initialSort, rowClass, expand, total, loading }: {
  rows: T[] | null;
  cols: Col<T>[];
  rowKey: (r: T) => string | number;
  /** Mahalliy qidiruv (ko'rsatilgan qatorlar ichida). */
  search?: { placeholder: string; text?: (r: T) => string; value?: string; onChange?: (v: string) => void };
  /** Filtrlar (boshqariladigan — ota komponent qatorlarni o'zi tanlaydi yoki serverdan oladi). */
  filters?: Filter[];
  pageSize?: number;
  csv?: string;
  empty?: string;
  tools?: ReactNode;
  initialSort?: { key: string; dir: 'asc' | 'desc' };
  rowClass?: (r: T) => string | undefined;
  /** Qator ostida ochiladigan tafsilot (null — yopiq). */
  expand?: (r: T) => ReactNode | null;
  /** Serverdagi jami soni (bo'lsa: «ko'rsatilgan / jami»). */
  total?: number;
  loading?: boolean;
}) {
  const [ql, setQl] = useState('');
  const server = !!search?.onChange; // qidiruv serverda (ota komponent qatorlarni qayta oladi)
  const q = server ? (search!.value ?? '') : ql;
  const setQ = (v: string) => (server ? search!.onChange!(v) : setQl(v));
  const [sort, setSort] = useState(initialSort ?? null);
  const [limit, setLimit] = useState(pageSize);
  const [open, setOpen] = useState(false); // telefonda filtrlar yig'ilgan
  const list = useMemo(() => {
    let out = rows ?? [];
    const term = q.trim().toLowerCase();
    if (term && search?.text && !server) out = out.filter((r) => search.text!(r).toLowerCase().includes(term));
    const col = sort && cols.find((c) => c.key === sort.key);
    if (col?.value) {
      const dir = sort!.dir === 'asc' ? 1 : -1;
      out = [...out].sort((a, b) => {
        const x = col.value!(a), y = col.value!(b);
        if (x == null || x === '') return 1; if (y == null || y === '') return -1;
        return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'uz')) * dir;
      });
    }
    return out;
  }, [rows, q, sort, cols, search, server]);
  const shown = list.slice(0, limit);
  const active = filters.filter((f) => f.value !== (f.options[0]?.value ?? '')).length + (q.trim() ? 1 : 0);
  const reset = () => { setQ(''); for (const f of filters) f.onChange(f.options[0]?.value ?? ''); setLimit(pageSize); };
  const toggle = (c: Col<T>) => { if (!c.value) return; setSort((s) => (s?.key !== c.key ? { key: c.key, dir: 'desc' } : s.dir === 'desc' ? { key: c.key, dir: 'asc' } : null)); };
  const download = () => {
    const use = cols.filter((c) => !c.noCsv && c.value);
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const body = [use.map((c) => esc(c.label)).join(','), ...list.map((r) => use.map((c) => esc(c.value!(r))).join(','))].join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + body], { type: 'text/csv;charset=utf-8' })); a.download = `${csv}-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  };
  return (
    <div className="atable">
      {(search || filters.length > 0 || tools) && (
        <div className={`atool${open ? ' open' : ''}`} role="search">
          {search && <label className="atool-search"><Search size={16} aria-hidden="true" /><input type="search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(pageSize); }} placeholder={search.placeholder} aria-label={search.placeholder} />{q && <button type="button" className="atool-clear" onClick={() => setQ('')} aria-label={L('Tozalash')}><X size={14} /></button>}</label>}
          {filters.length > 0 && <button type="button" className={`btn sm atool-toggle${active ? ' primary' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}><SlidersHorizontal size={15} /> {L('Filtrlar')}{active ? ` · ${active}` : ''}</button>}
          {filters.map((f) => (
            <label key={f.id} className={`atool-f${f.value !== (f.options[0]?.value ?? '') ? ' on' : ''}`}>
              <span>{f.label}</span>
              <select value={f.value} onChange={(e) => { f.onChange(e.target.value); setLimit(pageSize); }}>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
            </label>
          ))}
          <div className="atool-end">
            {tools}
            {active > 0 && <button type="button" className="btn sm ghost" onClick={reset}><X size={14} /> {L('Filtrlarni tozalash')}</button>}
            {csv && <button type="button" className="btn sm" onClick={download} disabled={!list.length}><Download size={14} /> {L('CSV')}</button>}
          </div>
        </div>
      )}
      <div className="atool-count" role="status">
        {!(search || filters.length > 0 || tools) && csv && rows && rows.length > 0 && <button type="button" className="btn sm atool-csv" onClick={download}><Download size={14} /> {L('CSV')}</button>}
        {loading ? L('Yuklanmoqda…') : rows === null ? '' : L('{0} ta', [list.length]) + (total !== undefined && total > (rows?.length ?? 0) ? ` · ${L('jami {0}', [total])}` : '') + (list.length > shown.length ? ` · ${L('ko‘rsatilgan {0}', [shown.length])}` : '')}
      </div>
      {rows !== null && (list.length === 0 ? <p className="atable-empty">{empty ?? L('Topilmadi.')}</p> : (
        <div className="table-scroll">
          <table className="data atable-t">
            <thead><tr>{cols.map((c) => {
              const s = sort?.key === c.key ? sort.dir : null;
              return <th key={c.key} style={{ textAlign: c.align, width: c.width }} aria-sort={s === 'asc' ? 'ascending' : s === 'desc' ? 'descending' : undefined}>
                {c.value ? <button type="button" className={`th-sort${s ? ' on' : ''}`} onClick={() => toggle(c)}>{c.label}{s === 'asc' ? <ArrowUp size={13} /> : s === 'desc' ? <ArrowDown size={13} /> : <ArrowUpDown size={13} className="th-idle" />}</button> : c.label}
              </th>;
            })}</tr></thead>
            <tbody>{shown.map((r) => {
              const more = expand?.(r);
              return (
                <Fragment key={rowKey(r)}>
                  <tr className={rowClass?.(r)}>{cols.map((c) => <td key={c.key} data-label={c.label} className={`${c.primary ? 'td-primary' : ''}${c.hideMobile ? ' td-hm' : ''}`} style={{ textAlign: c.align }}><div className="td-v">{c.render ? c.render(r) : (c.value?.(r) ?? '—')}</div></td>)}</tr>
                  {more && <tr className="atable-more"><td colSpan={cols.length}>{more}</td></tr>}
                </Fragment>
              );
            })}</tbody>
          </table>
        </div>
      ))}
      {list.length > shown.length && <button type="button" className="btn sm block atable-moreb" onClick={() => setLimit(limit + pageSize)}>{L('Yana {0} ta ko‘rsatish', [Math.min(pageSize, list.length - shown.length)])}</button>}
    </div>
  );
}

/** Bo'lim sarlavhasi: nom, qisqa izoh va o'ngda amallar. */
export function PanelHead({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="apanel-head">
      <div><h3>{title}</h3>{sub && <p className="muted">{sub}</p>}</div>
      {children && <div className="apanel-act">{children}</div>}
    </div>
  );
}

/** Rangli holat belgisi. */
export const Tone = ({ tone, children }: { tone: 'ok' | 'warn' | 'bad' | 'info' | 'mute'; children: ReactNode }) => <span className={`tone tone-${tone}`}>{children}</span>;
