import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ReplayAdapter, Store, ingest, parseFixture } from "@memelens/data";
import { handle } from "@memelens/service";
import { researchFixture, type RawFixture } from "./research-fixture";

const base: RawFixture = JSON.parse(readFileSync(new URL("../packages/data/fixtures/sample.json",import.meta.url),"utf8"));
describe("isolated synthetic research dataset",()=>{
  it("is deterministic, synthetic-only and does not change the canonical fixture",()=>{
    const original=JSON.stringify(base), rich=researchFixture(base);
    expect(researchFixture(base)).toEqual(rich);
    expect(JSON.stringify(base)).toBe(original);
    expect(rich.tokens).toHaveLength(32);
    expect(rich.trades).toHaveLength(589);
    expect(rich.snapshots).toHaveLength(25);
    expect(()=>researchFixture({...base,chain:"solana"})).toThrow("synthetic");
    expect(new Set(rich.trades.map(t=>t.id)).size).toBe(rich.trades.length);
  });
  it("ingests into the actual service and supports every token and holder link",async()=>{
    const rich=researchFixture(base), store=Store.open(":memory:");
    try {
      await ingest(store,new ReplayAdapter(parseFixture(rich)));
      const feed=handle(store,"feed",{chain:"synthetic"});
      expect(feed.ok).toBe(true);
      for(const t of rich.tokens) expect(handle(store,"token",{chain:"synthetic",token:t.token}).ok).toBe(true);
      for(const w of new Set(rich.snapshots.flatMap(s=>s.holdings.map(h=>h.address)))) expect(handle(store,"wallet",{chain:"synthetic",wallet:w}).ok).toBe(true);
    } finally { store.close(); }
  });
});
