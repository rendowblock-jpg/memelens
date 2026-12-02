import { useMemo, useState, type ReactElement } from "react";
import { FeedTable, type FeedData, type FeedRowData } from "./views";
import type { Quote } from "./quote";

export type RiskFilter = "all" | "flagged" | "elevated" | "unknown";
export type DiscoverySort = "newest" | "volume" | "trades" | "coverage";

export function filterDiscovery(rows: readonly FeedRowData[], query: string, risk: RiskFilter): FeedRowData[] {
  const q = query.trim().toLowerCase();
  return rows.filter(r =>
    (q === "" || r.token.toLowerCase().includes(q) || (r.symbol ?? "").toLowerCase().includes(q)) &&
    (risk === "all" || (risk === "flagged" && r.risk.hardFlags.length > 0) ||
     (risk === "elevated" && (r.risk.level === "high" || r.risk.level === "critical")) ||
     (risk === "unknown" && r.risk.level === "unknown")));
}
export function sortDiscovery(rows: readonly FeedRowData[], sort: DiscoverySort): FeedRowData[] {
  if (sort === "newest") return [...rows];
  return [...rows].sort((a, b) => {
    if (sort === "volume") {
      const av = BigInt(a.volumeQuote), bv = BigInt(b.volumeQuote);
      return av === bv ? 0 : av > bv ? -1 : 1;
    }
    return sort === "trades" ? b.trades - a.trades : b.risk.coverage - a.risk.coverage;
  });
}

const FILTERS: readonly [RiskFilter, string][] = [["all","All"],["flagged","Flagged"],["elevated","High risk"],["unknown","Unknown"]];
const SORTS: Record<DiscoverySort, string> = { newest:"Newest first", volume:"Recorded volume", trades:"Trade count", coverage:"Evidence coverage" };

export function Discovery({ feed, quote, selected, onSelect }: { feed: FeedData; quote: Quote; selected: string | null; onSelect: (token: string) => void }): ReactElement {
  const [query, setQuery] = useState("");
  const [risk, setRisk] = useState<RiskFilter>("all");
  const [sort, setSort] = useState<DiscoverySort>("newest");
  const rows = useMemo(() => sortDiscovery(filterDiscovery(feed.rows, query, risk), sort), [feed.rows, query, risk, sort]);
  const counts = useMemo(() => ({
    elevated: feed.rows.filter(r => r.risk.level === "high" || r.risk.level === "critical").length,
    unknown: feed.rows.filter(r => r.risk.level === "unknown").length,
  }), [feed.rows]);
  return <section className="discovery" aria-label="Token discovery">
    <div className="discovery-intro">
      <span className="workspace-kicker">Market intelligence / Discovery</span>
      <h2>Explore the market</h2>
      <p>Screen recorded tokens, investigate risk and follow the evidence.</p>
      <dl className="discovery-stats">
        <div><dt>Tokens in feed</dt><dd>{feed.rows.length}</dd></div>
        <div><dt>High / critical</dt><dd className="stat-elevated">{counts.elevated}</dd></div>
        <div><dt>Unknown risk</dt><dd>{counts.unknown}</dd></div>
      </dl>
    </div>
    <div className="discovery-tools">
      <label className="search-field">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg>
        <span className="sr-only">Search tokens by symbol or address</span>
        <input type="search" placeholder="Search symbol or address" value={query} onChange={e => setQuery(e.target.value)} />
      </label>
      <div className="segmented discovery-filters" role="group" aria-label="Filter by risk">
        {FILTERS.map(([value,label]) => <button type="button" key={value} aria-pressed={risk === value} onClick={() => setRisk(value)}>{label}</button>)}
      </div>
      <div className="discovery-toolbar-bottom">
        <p className="discovery-count muted" role="status">{rows.length} of {feed.rows.length} tokens · {SORTS[sort]} · Provisional risk</p>
        <label className="discovery-sort"><span className="sr-only">Sort tokens</span><select value={sort} onChange={e => setSort(e.target.value as DiscoverySort)}>{(Object.keys(SORTS) as DiscoverySort[]).map(k => <option key={k} value={k}>{SORTS[k]}</option>)}</select></label>
      </div>
    </div>
    {rows.length === 0 ? <div className="discovery-empty"><strong>No matching tokens</strong><p className="muted">Try a different search or risk filter.</p><button type="button" onClick={() => {setQuery("");setRisk("all");}}>Clear filters</button></div> : <FeedTable feed={{...feed, rows}} quote={quote} selected={selected} onSelect={onSelect} showCaption={false}/>}
  </section>;
}
