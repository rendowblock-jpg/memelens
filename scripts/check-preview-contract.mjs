// Check the generated browser-only fixture bridge without a browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

const file = process.argv[2];
if (!file) throw new Error("usage: node scripts/check-preview-contract.mjs PATH/preview-data.js");
const source = readFileSync(file, "utf8");
const clone = value => JSON.parse(JSON.stringify(value));
function bridge(search) {
  const sandbox = createContext({ window: {}, location: { search }, URLSearchParams, setTimeout: resolve => resolve() });
  runInContext(source, sandbox, { timeout: 1000 });
  return { api: sandbox.window.memelens, request: clone(runInContext("DEMO_REQUEST", sandbox)), report: clone(runInContext("REPORT", sandbox)) };
}
const { api, request, report } = bridge("?engine=ready");
assert.ok(report, "seeded report required");
assert.equal((await api.engineStatus()).data.installed, report.engineVersion);
assert.deepEqual(clone(await api.engineRun(request)), { ok: true, data: report });
assert.deepEqual(clone(await api.engineRun({ chain: request.chain, spec: request.spec })), { ok: true, data: report });
for (const edit of [
  r => { r.chain += "-other"; },
  r => { r.spec.from += 1; },
  r => { r.spec.strategy.wallets = ["different-wallet"]; },
  r => { r.spec.strategy.positionQuote = "2000000"; },
  r => { r.spec.strategy.latencyMs += 1000; },
  r => { r.spec.strategy.takeProfitBps = 100; },
  r => { r.spec.strategy.stopLossBps = 100; },
  r => { r.spec.strategy.maxHoldMs += 3600000; },
  r => { r.spec.costs.feeBps += 1; },
  r => { r.spec.costs.slippageBps += 1; },
]) {
  const changed = clone(request); edit(changed);
  const result = await api.engineRun(changed);
  assert.equal(result.ok, false); assert.match(result.error, /precomputed sample run/);
  assert.equal("data" in result, false);
}
assert.equal((await bridge("?engine=none").api.engineRun(request)).ok, false);
assert.equal((await bridge("?engine=ready&fail=1").api.engineRun(request)).ok, false);
console.log("Preview contract passed: valid sample accepted, changed inputs and unavailable engine refused.");

const rich = bridge("?scenario=research&engine=ready");
const richFeed = clone(await rich.api.feed({chain:"synthetic"}));
const baseFeed = clone(await api.feed({chain:"synthetic"}));
assert.equal(baseFeed.data.rows.length,5);
assert.equal(richFeed.data.rows.length,32);
assert.ok(rich.report);
assert.deepEqual(clone(await rich.api.engineRun(rich.request)),{ok:true,data:rich.report});
for(const row of richFeed.data.rows) assert.equal((await rich.api.token({chain:"synthetic",token:row.token})).ok,true);
assert.equal((await rich.api.wallet({chain:"synthetic",wallet:"demo-holder-1"})).ok,true);
assert.equal((await api.token({chain:"synthetic",token:"DEMO-001-FICTIONAL"})).ok,false);
console.log("Research scenario: 32 fictional tokens, independently baked engine report and isolated navigation.");
