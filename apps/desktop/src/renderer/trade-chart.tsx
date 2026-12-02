import { useState, type ReactElement } from "react";
import type { TokenData } from "./views";
import { formatPrice, formatTime } from "./format";
import type { Quote } from "./quote";

type Trade = TokenData["recentTrades"][number];
const compare = (a: Trade, b: Trade): bigint => BigInt(a.quote) * BigInt(b.amount) - BigInt(b.quote) * BigInt(a.amount);

/** Exact price comparisons; only normalized SVG coordinates are rounded. */
export function plotRecordedTrades(trades: readonly Trade[]) {
  const priced = trades.filter(t => BigInt(t.amount) > 0n && BigInt(t.quote) > 0n).slice()
    .sort((a,b) => a.time - b.time || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (priced.length === 0) return null;
  let low = priced[0]!, high = priced[0]!;
  for (const t of priced) {
    if (compare(t,low) < 0n) low = t;
    if (compare(t,high) > 0n) high = t;
  }
  const first = priced[0]!, last = priced[priced.length - 1]!;
  const spread = compare(high,low);
  const points = priced.map(t => {
    const x = first.time === last.time ? 180 : 12 + 336 * (t.time-first.time)/(last.time-first.time);
    const y = spread === 0n ? 56 : 100 - 88 * Number(compare(t,low)*BigInt(high.amount)*10000n/(spread*BigInt(t.amount)))/10000;
    return {id:t.id,x:Math.round(x*100)/100,y:Math.round(y*100)/100};
  });
  return {points, low, high, first, last, trades:priced};
}

export function TradePriceChart({trades, tokenDecimals, quote}: {trades: readonly Trade[]; tokenDecimals:number; quote:Quote}): ReactElement {
  const plot = plotRecordedTrades(trades);
  const [index,setIndex] = useState<number|null>(null);
  const active = plot === null ? 0 : Math.min(index ?? plot.points.length-1,plot.points.length-1);
  const price = (t: Trade) => formatPrice(t.amount,t.quote,tokenDecimals,quote.decimals);
  return <figure className="trade-chart" aria-label="Recorded trade prices">
    <div className="trade-chart-head"><div><span className="workspace-kicker">Price action</span><strong>Recorded trades</strong></div><span className="muted">{plot?.points.length ?? 0} observations</span></div>
    {plot === null ? <p className="muted">No priced trades available.</p> : <>
      <div className="trade-chart-scale"><span>High {price(plot.high)} {quote.symbol}</span><span>Low {price(plot.low)} {quote.symbol}</span></div>
      <div className="chart-current"><div><span className="workspace-kicker">Selected trade</span><strong>{price(plot.trades[active]!)} <small>{quote.symbol}</small></strong></div><span className="chart-current-meta">{formatTime(plot.trades[active]!.time)} · {plot.trades[active]!.side}</span></div>
      <svg viewBox="0 0 360 112" role="img" aria-label={`Recorded trade prices from ${formatTime(plot.first.time)} to ${formatTime(plot.last.time)}; low ${price(plot.low)}, high ${price(plot.high)} ${quote.symbol}`}>
        {[12,56,100].map(y => <path key={y} className="chart-grid" d={`M12 ${y}H348`}/>)}
        <polyline className="chart-line" points={plot.points.map(p => `${p.x},${p.y}`).join(" ")}/>
        <path className="chart-crosshair" d={`M${plot.points[active]!.x} 8V104`}/>
        {plot.points.map((p,i) => <circle className={i===active?"chart-point chart-point-active":"chart-point"} key={p.id} cx={p.x} cy={p.y} r={i===active?4:3}/>)}
      </svg>
      <div className="chart-inspector">
        <button type="button" aria-label="Previous trade observation" disabled={active===0} onClick={() => setIndex(active-1)}>←</button>
        <label><span className="sr-only">Inspect recorded trade</span><select value={active} onChange={e => setIndex(Number(e.target.value))}>{plot.trades.map((t,i) => <option key={t.id} value={i}>{i+1} / {plot.trades.length} · {price(t)} {quote.symbol}</option>)}</select></label>
        <button type="button" aria-label="Next trade observation" disabled={active===plot.points.length-1} onClick={() => setIndex(active+1)}>→</button>
      </div>
      <div className="trade-chart-time"><time>{formatTime(plot.first.time)}</time><time>{formatTime(plot.last.time)}</time></div>
    </>}
    <figcaption>Recent priced trades only. Lines connect observations; not candles or a live price feed.</figcaption>
  </figure>;
}
