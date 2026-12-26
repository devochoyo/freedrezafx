// Free 1-minute candle history for DrezaFx. Runs on GitHub (see .github/workflows/minutes.yml), never on Render.
// It downloads REAL 1-minute candles from Dukascopy and saves one small file per pair per month:
//   m1/EURUSD/2025-03.json
// The paper trade page reads them from the branch minute-data and builds 1m, 3m, 5m, 10m, 15m and 30m candles from them,
// so replay and timeframe switching do not wait for Deriv. Finished months are never downloaded again.
//
// Settings (environment variables, all optional):
//   M1_YEARS   how many years of minutes to keep (default 3)
//   LONG_PAIRS / LONG_YEARS   the main pairs keep more years (default XAUUSD EURUSD GBPUSD GBPJPY, 8 years)
//   PAIRS      pairs to build (default: gold and the main pairs below)
//   ONLY       comma list that replaces PAIRS for one run, e.g. XAUUSD,EURUSD
//   BUDGET_MIN stop starting new months after this many minutes (default 300), the next run continues (newest months first)
//   OUT        folder for the files (default minutes-data)
//   MOCK=1     make up random candles instead of downloading (only to test this script)
const fs = require("fs");
const path = require("path");

const OUT = process.env.OUT || "minutes-data";
const YEARS = +(process.env.M1_YEARS || 3);
const BUDGET_MIN = +(process.env.BUDGET_MIN || 300);
const LONG_YEARS = +(process.env.LONG_YEARS || 8);   // the main pairs keep this many years (same depth as the 1 hour files)
const LONG = (process.env.LONG_PAIRS || "XAUUSD EURUSD GBPUSD GBPJPY").split(/[ ,]+/).map(x => x.trim().toUpperCase()).filter(Boolean);
const yearsFor = sym => (LONG.includes(sym) ? LONG_YEARS : YEARS);
const MOCK = process.env.MOCK === "1";
const ONLY = (process.env.ONLY || "").split(/[ ,]+/).map(s => s.trim().toUpperCase()).filter(Boolean);
const DEFAULT = "XAUUSD NAS100 US30 EURUSD GBPUSD USDJPY GBPJPY AUDUSD USDCAD USDCHF NZDUSD EURJPY EURGBP AUDJPY";
const PAIRS = ONLY.length ? ONLY : (process.env.PAIRS || DEFAULT).split(/[ ,]+/).map(s => s.trim().toUpperCase()).filter(Boolean);

const wait = ms => new Promise(r => setTimeout(r, ms));
const now = () => Math.floor(Date.now() / 1000);

/* same file format as the 1 hour files: {v:2, p:decimals, c:[[seconds since previous row, open, high-open, low-open, close-open], ...]} */
const decimals = s => (s.endsWith("JPY") || s.endsWith("HUF") || s === "XAUUSD" || s === "NAS100" || s === "US30" ? 3 : 5);
function encode(sym, rows) {
  const p = decimals(sym), m = Math.pow(10, p);
  let prev = 0;
  const c = rows.map(r => {
    const o = Math.round(r[1] * m);
    const out = [r[0] - prev, o, Math.round(r[2] * m) - o, Math.round(r[3] * m) - o, Math.round(r[4] * m) - o];
    prev = r[0];
    return out;
  });
  return JSON.stringify({ v: 2, p, c });
}
function decode(text) {
  const j = JSON.parse(text), m = Math.pow(10, j.p);
  let t = 0;
  return j.c.map(r => { t += r[0]; const o = r[1]; return [t, o / m, (o + r[2]) / m, (o + r[3]) / m, (o + r[4]) / m]; });
}
const readRows = file => { try { return decode(fs.readFileSync(file, "utf8")); } catch (e) { return []; } };
const save = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

let dk = null;
async function download(sym, fromSec, toSec) {
  if (MOCK) return mock(sym, fromSec, toSec);
  if (!dk) dk = require("dukascopy-node");
  let rows = null, err = null;
  for (let n = 0; n < 4 && !rows; n++) {
    try {
      rows = await dk.getHistoricalRates({
        instrument: ({ NAS100: "usatechidxusd", US30: "usa30idxusd" })[sym] || sym.toLowerCase(),
        dates: { from: new Date(fromSec * 1e3), to: new Date(toSec * 1e3) },
        timeframe: "m1", priceType: "bid", format: "array", volumes: false,
        batchSize: 10, pauseBetweenBatchesMs: 500,
      });
    } catch (e) {
      err = e;
      if (/instrument/i.test(String(e && e.message)) && /unknown|invalid|must be/i.test(String(e && e.message))) throw e;
      await wait(3000 * (n + 1));
    }
  }
  if (!rows) throw err || new Error("download failed");
  return rows.map(r => [Math.round(r[0] / 1000), r[1], r[2], r[3], r[4]]);
}
function mock(sym, fromSec, toSec) {
  const out = [];
  let p = sym === "XAUUSD" ? 1500 : 1.1, seed = sym.length * 7919 + Math.floor(fromSec / 86400);
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) - 0.5;
  for (let t = Math.ceil(fromSec / 60) * 60; t < toSec; t += 60) {
    const d = new Date(t * 1e3), wd = d.getUTCDay(), h = d.getUTCHours();
    if (wd === 6 || (wd === 5 && h >= 22) || (wd === 0 && h < 22)) continue;
    const o = p, c = o + rnd() * p * 0.0004, hi = Math.max(o, c) + Math.abs(rnd()) * p * 0.0002, lo = Math.min(o, c) - Math.abs(rnd()) * p * 0.0002;
    out.push([t, o, hi, lo, c]); p = c;
  }
  return out;
}

/* closed weekend minutes come as flat candles: not real trading, removed */
const isFlat = c => c[1] === c[2] && c[2] === c[3] && c[3] === c[4];
const weekendFlat = c => {
  if (!isFlat(c)) return false;
  const d = new Date(c[0] * 1e3), w = d.getUTCDay(), h = d.getUTCHours();
  return w === 6 || (w === 5 && h >= 21) || (w === 0 && h < 21);
};

const keyOf = (y, m) => y + "-" + String(m + 1).padStart(2, "0");
function months(t, years) {   // newest first
  const d0 = new Date((t - years * 365 * 86400) * 1e3), n = new Date(t * 1e3), out = [];
  let y = d0.getUTCFullYear(), m = d0.getUTCMonth();
  while (y < n.getUTCFullYear() || (y === n.getUTCFullYear() && m <= n.getUTCMonth())) { out.push([y, m]); if (++m > 11) { m = 0; y++; } }
  return out.reverse();
}

async function update(sym, start) {
  const t = now(), list = months(t, yearsFor(sym)), dir = path.join(OUT, "m1", sym);
  let got = 0, left = 0, last = 0;
  for (const [y, m] of list) {
    const a = Date.UTC(y, m, 1) / 1e3, end = Date.UTC(y, m + 1, 1) / 1e3, file = path.join(dir, keyOf(y, m) + ".json");
    const old = readRows(file);
    if (old.length && end < t - 4 * 86400) { last = Math.max(last, old[old.length - 1][0]); continue; }   // finished month already saved
    if ((Date.now() - start) / 6e4 > BUDGET_MIN) { left++; continue; }
    const fresh = (await download(sym, a, Math.min(end, t))).filter(c => c[0] >= a && c[0] < end && c[0] + 60 <= t && !weekendFlat(c));
    const map = new Map(old.map(r => [r[0], r]));
    fresh.forEach(r => map.set(r[0], r));
    const rows = [...map.values()].sort((x, y2) => x[0] - y2[0]);
    if (!rows.length) continue;
    save(file, encode(sym, rows));
    got += fresh.length; last = Math.max(last, rows[rows.length - 1][0]);
  }
  // months older than the wanted history are removed so the branch does not grow for ever
  const keepKey = keyOf(list[list.length - 1][0], list[list.length - 1][1]);
  try { fs.readdirSync(dir).forEach(f => { if (f.slice(0, 7) < keepKey) fs.unlinkSync(path.join(dir, f)); }); } catch (e) {}
  return { got, left, last };
}

(async () => {
  const start = Date.now(), idxFile = path.join(OUT, "index.json");
  let idx = {};
  try { idx = JSON.parse(fs.readFileSync(idxFile, "utf8")).pairs || {}; } catch (e) {}
  let ok = 0, bad = 0;
  for (const sym of PAIRS) {
    try {
      const r = await update(sym, start);
      idx[sym] = { last: r.last };
      ok++;
      console.log(`${sym}: ok, ${r.got} minutes saved${r.left ? ", " + r.left + " months left for the next run" : ""}`);
    } catch (e) {
      bad++;
      console.log(`${sym}: FAILED ${String((e && (e.code || e.message)) || e).slice(0, 200)}`);
    }
  }
  save(idxFile, JSON.stringify({ updated: new Date().toISOString(), pairs: idx }));
  console.log(`done: ${ok} ok, ${bad} failed`);
  if (!ok) process.exit(1);
})();
