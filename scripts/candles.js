// Free candle history for DrezaFx. Runs on GitHub (see .github/workflows/candles.yml), never on Render.
// It downloads REAL 1 hour candles from Dukascopy (open, high, low, close), builds daily candles cut at
// 17:00 New York (the same cut the app and TradingView use) and saves small files:
//   h1/EURUSD.json  1 hour candles of the last H1_YEARS years
//   d1/EURUSD.json  daily candles from FROM_YEAR
// The app reads them from the branch candle-data, so Deriv is only needed for the newest candles.
// A file is updated a little at a time: only the days since the last run are downloaded.
//
// Settings (environment variables, all optional):
//   FROM_YEAR  first year of daily history (default 2005)
//   H1_YEARS   how many years of 1 hour candles to keep (default 8)
//   ONLY       comma list of pairs, e.g. XAUUSD,EURUSD (default: all pairs below)
//   BUDGET_MIN stop starting new pairs after this many minutes (default 300), the next run continues
//   OUT        folder for the files (default candles-data)
//   MOCK=1     make up random candles instead of downloading (only to test this script)
const fs = require("fs");
const path = require("path");

const OUT = process.env.OUT || "candles-data";
const FROM_YEAR = +(process.env.FROM_YEAR || 2005);
const H1_YEARS = +(process.env.H1_YEARS || 8);
const BUDGET_MIN = +(process.env.BUDGET_MIN || 300);
const MOCK = process.env.MOCK === "1";
const ONLY = (process.env.ONLY || "").split(",").map(s => s.trim().toUpperCase()).filter(Boolean);

// gold first, then the main pairs, then the rest (same list as the app)
const PAIRS = ("XAUUSD NAS100 US30 EURUSD GBPUSD USDJPY AUDUSD USDCAD USDCHF NZDUSD EURGBP EURJPY GBPJPY AUDJPY AUDCAD AUDCHF " +
  "AUDNZD CADCHF CADJPY CHFJPY EURAUD EURCAD EURCHF EURNZD GBPAUD GBPCAD GBPCHF GBPNZD NZDCAD NZDCHF NZDJPY " +
  "USDMXN USDNOK USDPLN USDSEK USDSGD USDZAR USDTRY USDHKD USDCNH USDDKK USDCZK USDHUF USDILS USDTHB " +
  "EURNOK EURSEK EURPLN EURTRY EURDKK EURCZK EURHUF EURZAR GBPNOK GBPSEK GBPPLN GBPZAR " +
  "AUDPLN AUDSGD NZDSGD SGDJPY ZARJPY NOKJPY SEKJPY").split(" ");

const wait = ms => new Promise(r => setTimeout(r, ms));
const now = () => Math.floor(Date.now() / 1000);

/* ---- 17:00 New York day cut (same maths as tvB in index.html) ---- */
const nyF = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const nyC = {};
const nyOff = t => {
  const h = Math.floor(t / 3600);
  let v = nyC[h];
  if (v === undefined) {
    const o = {};
    nyF.formatToParts(new Date(h * 36e5)).forEach(q => (o[q.type] = q.value));
    v = nyC[h] = Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour, +o.minute, +o.second) / 1e3 - h * 3600;
  }
  return v;
};
const dayStart = t => { const o = nyOff(t); return Math.floor((t + o + 25200) / 86400) * 86400 - 25200 - o; };

/* ---- file format: {v:2, p:decimals, c:[[seconds since previous row (first row: the time), open, high-open, low-open, close-open], ...]} all prices are whole numbers ---- */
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
function readRows(file) {
  try { return decode(fs.readFileSync(file, "utf8")); } catch (e) { return []; }
}
function save(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

/* ---- download (real) or make up (MOCK) 1 hour candles: [[time, o, h, l, c], ...] ---- */
let dk = null;
async function download(sym, fromSec, toSec) {
  if (MOCK) return mock(sym, fromSec, toSec);
  if (!dk) dk = require("dukascopy-node");
  const out = [];
  // one year at a time: a failed year is retried without starting again from the beginning
  for (let a = fromSec; a < toSec; ) {
    const d = new Date(a * 1e3);
    const b = Math.min(toSec, Date.UTC(d.getUTCFullYear() + 1, 0, 1) / 1e3);
    let rows = null, err = null;
    for (let n = 0; n < 4 && !rows; n++) {
      try {
        rows = await dk.getHistoricalRates({
          instrument: ({ NAS100: "usatechidxusd", US30: "usa30idxusd" })[sym] || sym.toLowerCase(),
          dates: { from: new Date(a * 1e3), to: new Date(b * 1e3) },
          timeframe: "h1",
          priceType: "bid",
          format: "array",
          volumes: false,
          batchSize: 5,
          pauseBetweenBatchesMs: 1000,
        });
      } catch (e) {
        err = e;
        if (/instrument/i.test(String(e && e.message)) && /unknown|invalid|must be/i.test(String(e && e.message))) throw e; // pair does not exist at Dukascopy
        await wait(3000 * (n + 1));
      }
    }
    if (!rows) throw err || new Error("download failed");
    rows.forEach(r => out.push([Math.round(r[0] / 1000), r[1], r[2], r[3], r[4]]));
    a = b;
  }
  return out;
}
function mock(sym, fromSec, toSec) {
  const out = [];
  let p = sym === "XAUUSD" ? 1500 : 1.1, seed = sym.length * 7919;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) - 0.5;
  for (let t = Math.ceil(fromSec / 3600) * 3600; t < toSec; t += 3600) {
    const wd = new Date(t * 1e3).getUTCDay();
    if (wd === 6 || (wd === 5 && new Date(t * 1e3).getUTCHours() >= 22) || (wd === 0 && new Date(t * 1e3).getUTCHours() < 22)) continue;
    const o = p, c = o + rnd() * p * 0.002, h = Math.max(o, c) + Math.abs(rnd()) * p * 0.001, l = Math.min(o, c) - Math.abs(rnd()) * p * 0.001;
    out.push([t, o, h, l, c]);
    p = c;
  }
  return out;
}

/* Dukascopy also sends the closed weekend hours as flat candles (open = high = low = close). They are not real trading, so they are removed. */
const isFlat = c => c[1] === c[2] && c[2] === c[3] && c[3] === c[4];
const weekendFlat = c => {
  if (!isFlat(c)) return false;
  const d = new Date(c[0] * 1e3), w = d.getUTCDay(), h = d.getUTCHours();
  return w === 6 || (w === 5 && h >= 21) || (w === 0 && h < 21);
};

/* ---- daily candles from 1 hour candles ---- */
function toDaily(h1) {
  const out = [];
  h1.forEach(c => {
    const d = dayStart(c[0]), l = out[out.length - 1];
    if (l && l[0] === d) { l[2] = Math.max(l[2], c[2]); l[3] = Math.min(l[3], c[3]); l[4] = c[4]; }
    else out.push([d, c[1], c[2], c[3], c[4]]);
  });
  return out;
}
const mergeRows = (a, b) => { const m = new Map(a.map(r => [r[0], r])); b.forEach(r => m.set(r[0], r)); return [...m.values()].sort((x, y) => x[0] - y[0]); };

async function update(sym) {
  const hFile = path.join(OUT, "h1", sym + ".json"), dFile = path.join(OUT, "d1", sym + ".json");
  const h1Old = readRows(hFile).filter(c => !weekendFlat(c)), d1Old = readRows(dFile).filter(c => !isFlat(c)), t = now();
  // a file with less hourly history than wanted is filled backwards once (older files kept only 2 years)
  const wantFrom = t - H1_YEARS * 365 * 86400, short = h1Old.length && h1Old[0][0] > wantFrom + 20 * 86400;
  const fromH = h1Old.length && d1Old.length ? (short ? wantFrom : h1Old[h1Old.length - 1][0] - 3 * 86400) : Date.UTC(FROM_YEAR, 0, 1) / 1e3;
  let fresh = await download(sym, fromH, t);
  fresh = fresh.filter(c => c[0] + 3600 <= t && !weekendFlat(c));   // only finished hours, no flat weekend hours
  if (!fresh.length && !h1Old.length) throw new Error("no candles");
  // hourly: keep the last H1_YEARS years
  const keepFrom = t - H1_YEARS * 365 * 86400;
  const h1 = mergeRows(h1Old, fresh.filter(c => c[0] >= keepFrom)).filter(c => c[0] >= keepFrom);
  // daily: the new days replace the old ones from the first new day on; only finished days are kept
  const cut = dayStart(fresh.length ? fresh[0][0] : t);
  const dNew = toDaily(fresh).filter(c => c[0] + 86400 <= t);
  const d1 = mergeRows(d1Old.filter(c => c[0] < cut), dNew);
  save(hFile, encode(sym, h1));
  save(dFile, encode(sym, d1));
  return { h1: [h1[0] && h1[0][0], h1.length && h1[h1.length - 1][0]], d1: [d1[0] && d1[0][0], d1.length && d1[d1.length - 1][0]], n: fresh.length };
}

(async () => {
  const start = Date.now();
  const list = ONLY.length ? PAIRS.filter(p => ONLY.includes(p)) : PAIRS;
  const idxFile = path.join(OUT, "index.json");
  let idx = {};
  try { idx = JSON.parse(fs.readFileSync(idxFile, "utf8")).pairs || {}; } catch (e) {}
  let ok = 0, bad = 0, skipped = 0;
  for (const sym of list) {
    if ((Date.now() - start) / 6e4 > BUDGET_MIN) { skipped++; continue; }
    try {
      const r = await update(sym);
      idx[sym] = { h1: r.h1, d1: r.d1 };
      ok++;
      console.log(`${sym}: ok, ${r.n} new hourly candles`);
    } catch (e) {
      bad++;
      console.log(`${sym}: FAILED ${String((e && (e.code || e.message)) || e).slice(0, 200)}`);
    }
  }
  save(idxFile, JSON.stringify({ updated: new Date().toISOString(), pairs: idx }));
  console.log(`done: ${ok} updated, ${bad} failed, ${skipped} left for the next run`);
  if (!ok) process.exit(1); // nothing worked at all: make the run show red so it is noticed
})();
