// birlesik pazarlar: MS+A/U, MS+KG, A/U+KG kodlari ve cizgileri
import fs from 'fs';
const H = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' };
const j = await (await fetch('https://sportsbookv2.iddaa.com/sportsbook/events?st=1&type=0&version=0', { headers: H })).json();
const evs = (j.data?.events || []).filter((e) => e.d * 1000 > Date.now() + 3600e3).slice(0, 6); const out = [];
for (const e of evs) {
  const d = await (await fetch(`https://sportsbookv2.iddaa.com/sportsbook/event/${e.i}`, { headers: H })).json();
  const ms = (d.data?.m || []).find((m) => m.t === 1 && m.st === 1), ou = (d.data?.m || []).filter((m) => m.t === 2 && m.st === 101 || (m.o || []).some((o) => /^(Alt|Üst)$/.test(o.n)));
  out.push(`== ${e.hn}-${e.an} MS ${(ms?.o || []).map((o) => o.odd).join('/')}`);
  for (const m of d.data?.m || []) { if (!(m.o || []).some((o) => / ve /.test(o.n))) continue; const { o, ...rest } = m; out.push(`${m.t}_${m.st} ${JSON.stringify(rest).slice(0, 160)} :: ${o.map((x) => x.n + '@' + x.odd).join(', ')}`); }
  for (const m of d.data?.m || []) { if (!(m.o || []).some((o) => o.n === 'Üst')) continue; const { o, ...rest } = m; out.push(`  AU ${m.t}_${m.st} ${JSON.stringify(rest).slice(0, 120)} :: ${o.map((x) => x.n + '@' + x.odd).join(', ')}`); }
}
console.log(out.join('\n')); fs.mkdirSync('probe-out', { recursive: true }); fs.writeFileSync('probe-out/birlesik.txt', out.join('\n'));
