// Builds apps/desktop/dist/preview: the built renderer plus a stand-in for window.memelens whose answers were
// produced by the real handler over the sample fixture. For inspecting the design with browser tools only; it is
// never shipped, and it is not the app (no Electron, no CSP). usage: node --import tsx scripts/preview-build.ts
//
// With MEMELENS_SIDECAR_BIN set (a built engine), the Backtest result is a REAL report from that engine over the sample;
// without it the result state is not available in the preview. Every screen state is reachable by URL:
//   ?db=empty                      the first-run screen (loadSample then fills the database)
//   ?go=backtest&engine=none|ready|problem   the Backtest screen with no engine / an installed one / a broken one
//   ?go=backtest&engine=ready&run=1          fills the form with the values the packaged check uses and runs it
//   ?go=backtest&engine=ready&run=1&fail=1   the same, but the run fails
//   ?go=tok1 | ?go=smart | ?go=wallet-alice  as before
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ReplayAdapter, Store, ingest, parseFixture } from "@memelens/data";
import { handle, handleEngine } from "@memelens/service";
import { activate, binaryName, currentPlatform, SidecarClient, SidecarManager } from "@memelens/sidecar";
import { createEngineService } from "../apps/desktop/src/main/engine";
import { buildSpec, DEFAULT_FORM } from "../apps/desktop/src/renderer/backtest";
import { MIN_CLOSED_TOKENS } from "../apps/desktop/src/renderer/controller";
import { smartWindow, type SmartSpan } from "../apps/desktop/src/renderer/model";
import { quoteFor } from "../apps/desktop/src/renderer/quote";
import { researchFixture, type RawFixture } from "./research-fixture";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "apps/desktop/dist/preview");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, "apps/desktop/dist/renderer"), out, { recursive: true });

const fixture: RawFixture = JSON.parse(readFileSync(join(root, "packages/data/fixtures/sample.json"), "utf8"));
const research = researchFixture(fixture);
async function buildReplies(data: RawFixture) {
  const store = Store.open(":memory:");
  try {
    await ingest(store, new ReplayAdapter(parseFixture(data)));
    const chain = data.chain;
    const latest = store.latestTime(chain)!;
    const replies: Record<string, unknown> = {};
    const ask = (channel: string, request: object): void => { replies[channel + "|" + JSON.stringify(request)] = handle(store, channel, request); };
    ask("overview", {});
    ask("feed", { chain });
    for (const t of data.tokens) ask("token", { chain, token: t.token });
    const wallets = new Set([...data.trades.map(t=>t.wallet), ...data.snapshots.flatMap(s=>s.holdings.map(h=>h.address))]);
    for (const wallet of wallets) ask("wallet", { chain, wallet });
    for (const span of ["1d", "7d", "30d", "all"] as SmartSpan[]) ask("smart", { chain, ...smartWindow(latest, span), minClosed: MIN_CLOSED_TOKENS });
    const demo = buildSpec({ ...DEFAULT_FORM, wallets: "alice carol", positionSize: "0.001" }, latest, quoteFor(chain));
    if (!demo.ok) throw new Error(JSON.stringify(demo.errors));
    return { replies, demoRequest:{spec:demo.spec,chain}, sample:{chain,tokens:data.tokens.length,trades:data.trades.length} };
  } finally { store.close(); }
}
const baseline = await buildReplies(fixture);
const extended = await buildReplies(research);

/** A real engine run over the sample, or null when no engine binary was given. */
async function bakeReport(fixture: RawFixture, demoRequest: typeof baseline.demoRequest): Promise<unknown> {
  const chain = fixture.chain;
  const bin = process.env["MEMELENS_SIDECAR_BIN"];
  if (bin === undefined || !existsSync(bin)) return null;
  const work = mkdtempSync(join(tmpdir(), "memelens-preview-"));
  try {
    const probe = await SidecarClient.start({ command: bin, helloTimeoutMs: 20_000 });
    const version = probe.info.engineVersion;
    await probe.close();
    const dir = join(work, "engine", "versions", version);
    mkdirSync(dir, { recursive: true });
    const target = join(dir, binaryName(currentPlatform()));
    copyFileSync(bin, target);
    const sha256 = createHash("sha256").update(readFileSync(target)).digest("hex");
    writeFileSync(join(dir, "manifest.json"), JSON.stringify({ manifestVersion: 1, engineVersion: version, protocol: 1, file: binaryName(currentPlatform()), size: statSync(target).size, sha256 }));
    activate(join(work, "engine"), version);
    const path = join(work, "app.sqlite");
    const file = Store.open(path);
    await ingest(file, new ReplayAdapter(parseFixture(fixture)));
    const manager = new SidecarManager({ root: join(work, "engine"), dbPath: path, chain, idleMs: 5000 });
    try {
      const reply = await handleEngine(createEngineService({ manager, log: () => {} }), "engineRun", demoRequest);
      if (!reply.ok) throw new Error(reply.error);
      return reply.data;
    } finally {
      await manager.shutdown();
      file.close();
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
const report = await bakeReport(fixture, baseline.demoRequest);
const researchReport = await bakeReport(research, extended.demoRequest);

const shim = `// PREVIEW ONLY. Real handlers over isolated synthetic scenarios.
const BASELINE_REPORT = ${JSON.stringify(report)};
const RESEARCH_REPORT = ${JSON.stringify(researchReport)};
const q = new URLSearchParams(location.search);
const isResearch = q.get("scenario") === "research";
const replies = isResearch ? ${JSON.stringify(extended.replies)} : ${JSON.stringify(baseline.replies)};
const REPORT = isResearch ? RESEARCH_REPORT : BASELINE_REPORT;
const DEMO_REQUEST = isResearch ? ${JSON.stringify(extended.demoRequest)} : ${JSON.stringify(baseline.demoRequest)};
const PREVIEW_ENGINE = REPORT?.engineVersion ?? "0.1.2";
const SAMPLE = isResearch ? ${JSON.stringify(extended.sample)} : ${JSON.stringify(baseline.sample)};
const sorted = (v) => Array.isArray(v) ? v.map(sorted) : (v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
const ask = (channel) => async (request) => replies[channel + "|" + JSON.stringify(request)] ?? { ok: false, error: "not in the preview data" };
const go = q.get("go");
const emptyDb = q.get("db") === "empty";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const when = (sel, then) => { const t = setInterval(() => { const el = document.querySelector(sel); if (el) { clearInterval(t); then(el); } }, 50); };
const rail = (name) => [...document.querySelectorAll(".rail-item")].find((b) => b.textContent.includes(name));
const setField = (id, value) => {
  const el = document.getElementById(id);
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
};
if (go === "tok1") when(".token-panel .gauge", () => document.querySelector('tr[data-token="TOK1"] button').click());
else if (go === "smart" || (go && go.startsWith("wallet-"))) when(".rail-item", () => {
  rail("Smart").click();
  if (go.startsWith("wallet-")) { const timer = setInterval(() => { const b = [...document.querySelectorAll("button.wallet")].find(x=>x.title === go.slice(7)); if (b) { clearInterval(timer); b.click(); } }, 50); setTimeout(()=>clearInterval(timer),10000); }
});
else if (go === "backtest") when(".rail-item", () => {
  rail("Backtest").click();
  if (q.get("run") === "1") when("#bt-wallets", async () => {
    await wait(300);
    setField("bt-wallets", "alice carol");
    setField("bt-positionSize", "0.001");
    await wait(100);
    [...document.querySelectorAll("button")].find((b) => b.textContent === "Run backtest").click();
  });
});

// Preview simulation only: no download or engine execution occurs in the browser.
let loaded = !emptyDb;
let engine = q.get("engine") ?? "none";
let offered = null;
const status = () => ({
  installed: engine === "ready" ? PREVIEW_ENGINE : null,
  running: false,
  busy: false,
  problem: engine === "problem" ? "The installed engine did not pass its check, so it was not started. Install it again with Check for update." : null,
  canUpdate: true,
  offered,
});
const ok = (data) => ({ ok: true, data });
const api = {
  overview: async (request) => (loaded ? ask("overview")(request) : ok({ chains: [] })),
  feed: ask("feed"), token: ask("token"), wallet: ask("wallet"), smart: ask("smart"),
  loadSample: async () => { await wait(500); loaded = true; return ok(SAMPLE); },
  engineStatus: async () => ok(status()),
  engineCheck: async () => { await wait(400); offered = PREVIEW_ENGINE; return ok({ kind: "available", version: PREVIEW_ENGINE }); },
  engineInstall: async () => { await wait(900); engine = "ready"; offered = null; return ok({ version: PREVIEW_ENGINE }); },
  engineCancel: async () => ok({ cancelled: false }),
  engineRun: async (request) => {
    await wait(900);
    if (q.get("fail") === "1") return { ok: false, error: "The engine stopped before it answered. Nothing was changed." };
    if (REPORT === null) return { ok: false, error: "The preview was built without an engine, so there is no real report to show." };
    if (engine !== "ready") return { ok: false, error: "The preview engine is not ready." };
    if (JSON.stringify(sorted(request)) !== JSON.stringify(sorted(DEMO_REQUEST))) return { ok: false, error: "This browser preview has one precomputed sample run: alice carol, 0.001 SOL position size, and the other default settings. Changed settings require the desktop engine." };
    return ok(REPORT);
  },
};
window.memelens = Object.freeze(api);
`;
writeFileSync(join(out, "preview-data.js"), shim);
const html = readFileSync(join(out, "index.html"), "utf8").replace('<script type="module" src="main.js">', '<script src="preview-data.js"></script>\n    <script type="module" src="main.js">');
writeFileSync(join(out, "index.html"), html);
console.log("preview built:", out, Object.keys(baseline.replies).length, "baseline replies;", Object.keys(extended.replies).length, "research replies");
