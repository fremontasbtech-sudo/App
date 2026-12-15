const G = require('../FirebirdHub/grade-math.js');
const ok = (c, m) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); if(!c) process.exitCode = 1; };
const c = { pct: 85, categories: [{ id: "h", title: "HW", weight: 30 }, { id: "t", title: "Tests", weight: 70 }],
  work: [
    { id: "1", score: 9, max: 10, cat: "h", graded: "2026-10-01" },
    { id: "2", score: null, max: 10, cat: "h", missing: true, graded: "2026-10-05" },
    { id: "3", score: 80, max: 100, cat: "t", graded: "2026-10-10" },
    { id: "4", score: 5, max: 10, cat: "h", excused: true, graded: "2026-10-11" }],
  upcoming: [{ id: "u", max: 100, cat: "t", due: "2026-12-20" }] };
const base = G.calc(c);
// HW: 9/20 = 45%, tests 80% → .3*45 + .7*80 = 69.5
ok(Math.abs(base.pct - 69.5) < 1e-9, 'weighted calc with missing=0 and excused skipped: ' + base.pct);
ok(G.project(c, {}).pct === 85 && G.project(c, {}).delta === 0, 'no what-if = Schoology grade');
const w = { scores: { "2": 10 } }; // turn in missing → HW 19/20=95 → .3*95+56 = 84.5 (+15)
ok(G.project(c, w).delta === 15 && G.project(c, w).pct === 100, 'what-if shifts from official: ' + JSON.stringify(G.project(c, w)));
const w2 = { scores: { u: 100 } }; // tests 180/200=90 → 13.5+63=76.5 (+7)
ok(G.project(c, w2).pct === 92, 'what-if on upcoming: ' + G.project(c, w2).pct);
const w3 = { extra: [{ score: 50, max: 100, cat: "t" }] }; // tests 130/200=65 → 13.5+45.5=59 (-10.5)
ok(G.project(c, w3).pct === 74.5, 'added what-if assignment: ' + G.project(c, w3).pct);
ok(G.project(c, { scores: { "2": "drop" } }).pct === 85 + (0.3*90+56 - 69.5), 'drop item');
const t = G.trend(c);
ok(t.length === 3 && t[t.length-1].pct === 85, 'trend ends at official: ' + JSON.stringify(t));
ok(G.needed(85, 20, 90) === 110 && G.needed(92, 20, 90) === 82, 'final needed');
ok(G.afterFinal(92, 20, 70) === 87.6, 'after final');
ok(G.letter(89.99) === 'B' && G.gpa([{ pct: 95 }, { pct: 85 }, { pct: null }]) === 3.5, 'letter/gpa');
const p = { pct: null, categories: [], work: [{ id: "a", score: 8, max: 10 }, { id: "b", score: 15, max: 20 }] };
ok(Math.round(G.calc(p).pct * 10) / 10 === 76.7 && G.project(p, { scores: { b: 20 } }).pct === 93.3, 'points mode, no official');
// needed on upcoming test (50 pts, tests 70%): from 85, target 85 → 0? base 69.5 calc. tests 80/100 → (80+s)/200
const need = G.neededOn(c, {}, "u", 85);
ok(Math.abs(G.project(c, { scores: { u: need } }).pct - 85) < 0.6 && need > 0, 'neededOn ' + need);
ok(G.neededOn(c, {}, "u", 200) === null, 'impossible target');
ok(JSON.stringify(G.standing(88.6)) === '{"up":{"letter":"A","gap":1.4},"keep":{"letter":"B","cushion":8.6}}', 'standing ' + JSON.stringify(G.standing(88.6)));
const sp = G.smoothPath([[0,10],[10,0],[20,0],[30,20]]);
ok(/^M0\.0 10\.0 C/.test(sp) && (sp.match(/C/g)||[]).length === 3, 'smooth path');
ok(G.trend(c)[0].titles.length === 1, 'trend titles');
