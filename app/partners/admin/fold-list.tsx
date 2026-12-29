'use client';

import { type ReactNode, useMemo, useState } from 'react';

/**
 * A folding list for the owner page: one slim line per partner or host, with an arrow on the left
 * that opens the full details. Above it, a search box, filter buttons and a sort menu. The
 * details themselves are drawn on the server and handed in ready-made, so nothing about a partner
 * or host is fetched or decided in the browser.
 */
export interface FoldItem {
  id: string;
  title: string;
  /** One short line under the title: the numbers worth seeing without opening. */
  sub: string;
  badges: { text: string; tone?: 'good' | 'warn' | 'bad' | 'quiet' }[];
  /** Everything the search box should match, lower case. */
  search: string;
  /** Which filter buttons this item belongs under. */
  flags: Record<string, boolean>;
  /** The numbers the sort menu orders by. */
  nums: Record<string, number>;
  body: ReactNode;
}

export function FoldList({ items, filters, sorts, noun }: { items: FoldItem[]; filters: { key: string; label: string }[]; sorts: { key: string; label: string }[]; noun: string }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState(sorts[0]?.key ?? 'name');

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter((it) => (filter === 'all' || it.flags[filter]) && (!q || it.search.includes(q)));
    // Biggest first for numbers; A to Z for names. Ties keep the order they came in.
    return [...list].sort((a, b) => (sort === 'name' ? a.title.localeCompare(b.title) : (b.nums[sort] ?? 0) - (a.nums[sort] ?? 0)));
  }, [items, query, filter, sort]);

  if (items.length === 0) return null;
  return (
    <div className="fold-list">
      <div className="fold-tools">
        <input className="signup-input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${noun}s`} aria-label={`Search ${noun}s`} />
        <label className="fold-sort">
          <span>Sort by</span>
          <select className="signup-input" value={sort} onChange={(e) => setSort(e.target.value)}>
            {sorts.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
            <option value="name">Name, A to Z</option>
          </select>
        </label>
      </div>
      <div className="fold-filters" role="group" aria-label={`Show which ${noun}s`}>
        {[{ key: 'all', label: 'All' }, ...filters].map((f) => {
          const n = f.key === 'all' ? items.length : items.filter((it) => it.flags[f.key]).length;
          return (
            <button key={f.key} type="button" className={`fold-chip${filter === f.key ? ' fold-chip-on' : ''}`} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
              {f.label} ({n})
            </button>
          );
        })}
      </div>
      {shown.length === 0 && <p className="note">No {noun}s match.</p>}
      {shown.map((it) => (
        <details key={it.id} className="fold">
          <summary>
            <span className="fold-arrow" aria-hidden="true" />
            <span className="fold-main">
              <span className="fold-title">{it.title}</span>
              <span className="fold-sub">{it.sub}</span>
            </span>
            <span className="fold-badges">
              {it.badges.map((b) => (
                <span key={b.text} className={`fold-badge fold-${b.tone ?? 'quiet'}`}>
                  {b.text}
                </span>
              ))}
            </span>
          </summary>
          <div className="fold-body">{it.body}</div>
        </details>
      ))}
    </div>
  );
}
