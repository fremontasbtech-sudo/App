/* Grade math for the Schoology grades screen: what-if grades, the final exam calculator,
   the grade trend graph and a GPA estimate. Pure functions, no DOM. Works in the browser
   (window.GradeMath) and in Node tests (module.exports).

   A course looks like the /api/schoology grades entry:
     { pct, categories:[{id,title,weight}], work:[{id,title,score,max,cat,missing,excused,incomplete,graded,due}],
       upcoming:[{id,title,max,cat,due}] }
   Schoology's own grade (pct) stays the anchor: what-if and trend numbers are our own
   calculation shifted by the gap between it and Schoology's, so rounding, drops or teacher
   settings we can't see don't make the app disagree with Schoology. */
(function(root){
  "use strict";
  function isNum(v){ return typeof v === "number" && isFinite(v); }
  function round1(v){ return Math.round(v * 10) / 10; }

  // The items that count: graded work (with what-if changes), what-if scores typed on upcoming
  // work, and made-up what-if assignments. Missing counts as 0; excused and incomplete don't count.
  function items(course, w){
    w = w || {};
    const ov = w.scores || {}, out = [];
    (course.work || []).forEach(function(a){
      const o = ov[a.id];
      if(o === "drop") return;
      if(isNum(o)){ if(isNum(a.max) && a.max > 0) out.push({ cat: a.cat, score: o, max: a.max, date: a.graded || a.due, title: a.title }); return; }
      if(a.excused || a.incomplete) return;
      if(!isNum(a.max) || a.max <= 0){ if(isNum(a.score) && a.score > 0) out.push({ cat: a.cat, score: a.score, max: 0, date: a.graded || a.due }); return; }
      out.push({ cat: a.cat, score: a.missing ? 0 : (isNum(a.score) ? a.score : 0), max: a.max, date: a.graded || a.due, title: a.title });
    });
    (course.upcoming || []).forEach(function(a){
      const o = ov[a.id];
      if(isNum(o) && isNum(a.max) && a.max > 0) out.push({ cat: a.cat, score: o, max: a.max, date: a.due });
    });
    (w.extra || []).forEach(function(a){
      if(isNum(a.score) && isNum(a.max) && a.max > 0) out.push({ cat: String(a.cat || ""), score: a.score, max: a.max, date: "9999" });
    });
    return out;
  }

  // Our calculation: weighted categories when the class has weights, else total points.
  function calcItems(course, list){
    const cats = (course.categories || []).filter(function(c){ return c.weight > 0; });
    const known = {}; cats.forEach(function(c){ known[c.id] = c; });
    const by = {};
    list.forEach(function(i){
      const k = known[i.cat] ? i.cat : "_";
      const b = by[k] || (by[k] = { earned: 0, possible: 0 });
      b.earned += i.score; b.possible += i.max;
    });
    const rows = cats.map(function(c){
      const b = by[c.id];
      return { id: c.id, title: c.title, weight: c.weight, earned: b ? b.earned : 0, possible: b ? b.possible : 0,
        pct: b && b.possible > 0 ? b.earned / b.possible * 100 : null };
    });
    let pct = null;
    const used = rows.filter(function(r){ return r.pct !== null; });
    if(used.length){
      const wsum = used.reduce(function(s, r){ return s + r.weight; }, 0);
      pct = used.reduce(function(s, r){ return s + r.weight * r.pct; }, 0) / wsum;
    } else {
      let e = 0, p = 0;
      Object.keys(by).forEach(function(k){ e += by[k].earned; p += by[k].possible; });
      pct = p > 0 ? e / p * 100 : null;
    }
    return { pct: pct, cats: rows, weighted: cats.length > 0 };
  }
  function calc(course, w){ return calcItems(course, items(course, w)); }

  function hasWhatIf(w){
    if(!w) return false;
    return Object.keys(w.scores || {}).length > 0 || (w.extra || []).length > 0;
  }
  // { pct, base, delta }: the grade with the what-if changes, anchored to Schoology's grade.
  function project(course, w){
    const base = calc(course, null).pct, now = calc(course, w).pct, off = course.pct;
    if(now === null) return { pct: isNum(off) ? off : null, delta: 0 };
    if(isNum(off) && base !== null){
      const p = Math.max(0, off + (now - base));
      return { pct: round1(p), delta: round1(p - off) };
    }
    return { pct: round1(now), delta: base !== null ? round1(now - base) : 0 };
  }

  // The grade after each graded item, oldest first (one point per day), shifted to end at
  // Schoology's grade. [{ date:"YYYY-MM-DD", pct }]
  function trend(course){
    const list = items(course, null).filter(function(i){ return i.date && i.date !== "9999"; })
      .sort(function(a, b){ return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    const pts = [];
    for(let n = 1; n <= list.length; n++){
      const r = calcItems(course, list.slice(0, n)).pct;
      if(r === null) continue;
      const d = list[n - 1].date.slice(0, 10);
      const t = list[n - 1].title || "";
      if(pts.length && pts[pts.length - 1].date === d){ pts[pts.length - 1].pct = r; pts[pts.length - 1].titles.push(t); }
      else pts.push({ date: d, pct: r, titles: [t] });
    }
    if(pts.length && isNum(course.pct)){
      const shift = course.pct - pts[pts.length - 1].pct;
      // Ease the gap in along the line, so the end matches Schoology and early points stay ours.
      const n = pts.length;
      pts.forEach(function(p, i){ p.pct = p.pct + shift * (n > 1 ? i / (n - 1) : 1); });
    }
    pts.forEach(function(p){ p.pct = Math.max(0, round1(p.pct)); });
    return pts;
  }

  // Score needed on a final worth `weight` % of the class grade to end with `target` %.
  function needed(current, weight, target){
    if(!isNum(current) || !isNum(weight) || !isNum(target) || weight <= 0 || weight >= 100) return null;
    const w = weight / 100;
    return round1((target - current * (1 - w)) / w);
  }
  // The class grade after the final, for a given final score.
  function afterFinal(current, weight, score){
    if(!isNum(current) || !isNum(weight) || !isNum(score)) return null;
    const w = weight / 100;
    return round1(current * (1 - w) + score * w);
  }

  // Lowest score on one assignment (graded or upcoming) that keeps the class at `target` %,
  // with the other what-if changes in place. 0 if any score works; null if even 150% won't.
  function neededOn(course, w, id, target){
    const all = (course.work || []).concat(course.upcoming || []);
    const a = all.find(function(x){ return x.id === id; });
    if(!a || !isNum(a.max) || a.max <= 0 || !isNum(target)) return null;
    const at = function(score){
      const sc = {}; Object.keys((w && w.scores) || {}).forEach(function(k){ sc[k] = w.scores[k]; });
      sc[id] = score;
      return project(course, { scores: sc, extra: (w && w.extra) || [] }).pct;
    };
    const top = a.max * 1.5;
    if(at(0) >= target) return 0;
    if(at(top) < target) return null;
    let lo = 0, hi = top;
    for(let i = 0; i < 40; i++){ const m = (lo + hi) / 2; if(at(m) >= target) hi = m; else lo = m; }
    return Math.ceil(hi * 2) / 2;
  }
  // Distance to the letter above and cushion over the current cutoff.
  function standing(p){
    if(!isNum(p)) return null;
    const cuts = [90, 80, 70, 60], L = ["A", "B", "C", "D"];
    let above = null, below = null;
    for(let i = 0; i < cuts.length; i++){ if(p >= cuts[i]){ below = { letter: L[i], cushion: round1(p - cuts[i]) }; if(i > 0) above = { letter: L[i - 1], gap: round1(cuts[i - 1] - p) }; break; } }
    if(!below) above = { letter: "D", gap: round1(60 - p) };
    return { up: above, keep: below };
  }
  // Smooth line through points without overshoot (monotone cubic, Fritsch-Carlson), as SVG path.
  function smoothPath(pts){
    const n = pts.length;
    if(!n) return "";
    const f = function(v){ return v.toFixed(1); };
    if(n === 1) return "M" + f(pts[0][0]) + " " + f(pts[0][1]);
    if(n === 2) return "M" + f(pts[0][0]) + " " + f(pts[0][1]) + " L" + f(pts[1][0]) + " " + f(pts[1][1]);
    const dx = [], dy = [], m = [], t = [];
    for(let i = 0; i < n - 1; i++){ dx[i] = pts[i + 1][0] - pts[i][0]; dy[i] = pts[i + 1][1] - pts[i][1]; m[i] = dx[i] ? dy[i] / dx[i] : 0; }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for(let i = 1; i < n - 1; i++) t[i] = (m[i - 1] * m[i] <= 0) ? 0 : (m[i - 1] + m[i]) / 2;
    for(let i = 0; i < n - 1; i++){
      if(m[i] === 0){ t[i] = 0; t[i + 1] = 0; continue; }
      const a = t[i] / m[i], b = t[i + 1] / m[i], h = a * a + b * b;
      if(h > 9){ const k = 3 / Math.sqrt(h); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
    }
    let d = "M" + f(pts[0][0]) + " " + f(pts[0][1]);
    for(let i = 0; i < n - 1; i++){
      const h = dx[i] / 3;
      d += " C" + f(pts[i][0] + h) + " " + f(pts[i][1] + t[i] * h) + " " + f(pts[i + 1][0] - h) + " " + f(pts[i + 1][1] - t[i + 1] * h) + " " + f(pts[i + 1][0]) + " " + f(pts[i + 1][1]);
    }
    return d;
  }

  function letter(p){ return !isNum(p) ? "" : p >= 90 ? "A" : p >= 80 ? "B" : p >= 70 ? "C" : p >= 60 ? "D" : "F"; }
  function points(p){ return ({ A: 4, B: 3, C: 2, D: 1, F: 0 })[letter(p)]; }
  // Unweighted 4.0 estimate from the current class grades.
  function gpa(courses){
    const ps = (courses || []).map(function(c){ return c.pct; }).filter(isNum);
    if(!ps.length) return null;
    return Math.round(ps.reduce(function(s, p){ return s + points(p); }, 0) / ps.length * 100) / 100;
  }

  const api = { items: items, calc: calc, project: project, hasWhatIf: hasWhatIf, trend: trend,
    needed: needed, afterFinal: afterFinal, letter: letter, gpa: gpa,
    neededOn: neededOn, standing: standing, smoothPath: smoothPath };
  if(typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GradeMath = api;
})(typeof window !== "undefined" ? window : this);
