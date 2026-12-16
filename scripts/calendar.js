const fs = require("fs");

(async () => {
  const res = await fetch("https://nfs.faireconomy.media/ff_calendar_thisweek.json");
  if (!res.ok) throw new Error("Feed returned " + res.status);
  const fresh = (await res.json())
    .filter(e => e.impact === "High" || e.impact === "Medium")
    .map(e => ({ t: e.date, c: e.country, n: e.title, i: e.impact, f: e.forecast, p: e.previous }));
  const old = JSON.parse(fs.readFileSync("calendar.json", "utf8"));
  const times = fresh.map(e => Date.parse(e.t));
  const from = Math.min(...times), oldest = Date.now() - 120 * 864e5;
  const kept = old.filter(e => Date.parse(e.t) < from && Date.parse(e.t) > oldest);
  fs.writeFileSync("calendar.json", JSON.stringify(kept.concat(fresh)));
})();
