// iddaa futbol mac detayinda pazar turleri: 9 secenekli olanlar (IY/MS) ve adlari
import fs from 'fs';
const H = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' };
const j = await (await fetch('https://sportsbookv2.iddaa.com/sportsbook/events?st=1&type=0&version=0', { headers: H })).json();
const evs = (j.data?.events || []).filter((e) => e.d * 1000 > Date.now() + 3600e3).slice(0, 3); const out = [];
for (const e of evs) {
  const d = await (await fetch(`https://sportsbookv2.iddaa.com/sportsbook/event/${e.i}`, { headers: H })).json();
  for (const m of d.data?.m || []) out.push(`${e.hn}-${e.an} | ${m.t}_${m.st} | sov=${m.sov} | n=${(m.o || []).length} | ${(m.o || []).map((o) => o.n + '@' + o.odd).join(', ')}`);
  out.push('-----');
}
console.log(out.filter((l) => /n=9 |-----/.test(l) || /\//.test(l)).slice(0, 40).join('\n'));
fs.mkdirSync('probe-out', { recursive: true }); fs.writeFileSync('probe-out/markets.txt', out.join('\n'));
