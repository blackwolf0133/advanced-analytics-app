import fs from 'fs';
const H = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' };
const r = await (await fetch('https://statisticsv2.iddaa.com/statistics/eventsummary/1/3336919', { headers: H })).json();
const d = r.data, lm = d.lastEventModel;
console.log('KEYS', Object.keys(d), Object.keys(lm));
console.log('HOME0', JSON.stringify(lm.homeOverAll?.[0]));
console.log('HOME1', JSON.stringify(lm.homeOverAll?.[1]));
for (const k of Object.keys(d)) if (k !== 'lastEventModel') console.log('D.' + k, JSON.stringify(d[k]).slice(0, 600));
for (const u of ['https://statisticsv2.iddaa.com/statistics/matchinfo/1/3336919', 'https://statisticsv2.iddaa.com/statistics/eventdetail/1/3336919', 'https://statisticsv2.iddaa.com/statistics/event/1/3336919', 'https://statisticsv2.iddaa.com/statistics/scoreboard/1/3336919']) { try { const x = await fetch(u, { headers: H }); console.log('U', x.status, u, (await x.text()).slice(0, 400)); } catch (e) { console.log('U err', u); } }
fs.mkdirSync('probe-out', { recursive: true }); fs.writeFileSync('probe-out/summary.json', JSON.stringify(r).slice(0, 200000));
