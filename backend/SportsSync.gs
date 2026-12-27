/**
 * Firebird Hub - Sports auto-sync (every sport, full season, formatted)
 * Builds the "Sports" tab of the Events spreadsheet. The website and the app read
 * dates, scores, senior nights and pinned games from that tab and nowhere else.
 *
 * WHERE THE GAMES COME FROM (the same rules for every sport and season)
 *  1. Each team's own schedule sheet, the ones fremontathletics.org shows. The list
 *     of teams is read from that site's fhs-schedule.js. The Notes column carries the
 *     final score ("W 20-12 (1-0)") and "Senior Night".
 *  2. The athletics results feed, only for a score the team sheet doesn't have. It
 *     covers one season at a time and is empty between seasons.
 *  3. What the tab already says. A source that is empty, partial or down never
 *     removes a score, a flag or a team: the tab keeps what it had.
 *
 * PUSH TO APP: type y in a game's push cell to feature it (survives refreshes, and
 * follows the game if its date moves).
 * SENIOR NIGHTS: the "Senior Night" note in the team sheets. Color a game's row RED to add one by hand.
 * syncSports (every 3 h) rewrites the tab. syncScores (every 5 min, hourly outside
 * 2 PM to midnight PT) only fills the section and score cells.
 * Column Q says when each ran and names any source that could not be read.
 * Run setupSportsSync once, then setupScoreSync once, from the editor.
 * Tests: node backend/tests/sports-sync.test.mjs
 */
var SPORTS_TAB = "Sports";
var EVENTS_ID  = "11Pm2zUc_O40E0oTZekYvsD_D8FenH9s7PiJ43m7JCH0";
var RESULTS_ENDPOINT = "https://script.google.com/macros/s/AKfycby_2RTRuFEiIRdoNQtzbuUQzSGCGJ3G_p7CxNrqcqOcQiPk268kXu63uLf21GIT5RfQ/exec?view=results";
var DIRECTORY_URL = "https://fremontathletics.org/fhs-schedule.js";

// Details the team sheets have wrong, by sport and date (add level for one game only). Any column can
// be set here, including senior:true or senior:false. Clear last year's lines every August.
var CORRECTIONS = [
  { sport:"Cross Country", date:"2026-10-29", time:"6:00 PM", location:"Lynbrook Track" } // Abir, 2026-10-19
];

// Used only if fremontathletics.org's own team list can't be read. Copied 2026-12-26.
var TEAMS = [
  { name:"Cross Country", id:"1WytTXScEVlwfqdT-9pMlJbl3eK1WOEeKg3o8Gy_9cJg", tab:"Schedule", season:"fall" },
  { name:"Field Hockey", id:"1L26ZHprpyEjx3U2oSQ1Ki1Sk91T9fwuruqr-YMZfkgc", tab:"Schedule", season:"fall" },
  { name:"Flag Football", id:"1wo1eGbnBVKa6K67zphLBk4ygJhJnlZ40vCjjYy-qf_s", tab:"Schedule", season:"fall" },
  { name:"Football", id:"1wqV9k2KxeAAILTziv-3c2bZvW3BA3iS8yTdOAxDmBtw", tab:"Schedule", season:"fall" },
  { name:"Girls Tennis", id:"1RAnIPoBEvA4hwVEC2uOyF7z4D3lGGFaM-6eSvCzXG7k", tab:"Schedule", season:"fall" },
  { name:"Girls Volleyball", id:"1CLuWL6RhGT3mGrTLjzIqnwKLoxfGzEQl-qaEw0QGteM", tab:"Schedule", season:"fall" },
  { name:"Boys Water Polo", id:"1NproAtqnvxQSqkGEQAkRnsNSKAmZuaS7c9L2b9OFo4E", tab:"Schedule", season:"fall" },
  { name:"Girls Water Polo", id:"1c6SvQNnFaQstzG7OfIab7zJp26J3mw6G0mX4F-lGg0o", tab:"Schedule", season:"fall" },
  { name:"Boys Basketball", id:"1Rg0AabmiU4lXzIfCPjZAWJ-q_sNK2qWhhymj5TyQIQY", tab:"Schedule", season:"winter" },
  { name:"Girls Basketball", id:"1MxIThHBhRnRR_mokkFyFEKq4sobMUxbtuxZKr_Ptyg0", tab:"Schedule", season:"winter" },
  { name:"Boys Soccer", id:"1sk78FWPrWlecEZGeiWub3BJFUQAvL1NXZpi_4pfEkUY", tab:"Schedule", season:"winter" },
  { name:"Girls Soccer", id:"1-cDp-2cwGUd9ymC_rRgRGxdsmaiUKpNk3IXOy09muPk", tab:"Schedule", season:"winter" },
  { name:"Wrestling", id:"13z-CCkvOemfQTmZAYLQ1u_sR38IPZucPA704JnbKs00", tab:"Schedule", season:"winter" },
  { name:"Badminton", id:"1rlp778IYRF8fyuTsEWeunkbaw4lYLIsEwwyHcp8kRUo", tab:"Schedule", season:"spring" },
  { name:"Baseball", id:"1iTWFYgei0QOd424fKKYvqKSIRO0N3jgcT75ujQRMu68", tab:"Schedule", season:"spring" },
  { name:"Golf", id:"1DyekHDGELy3YnqAT6xT6INImPSy5FQv_SJbmQhigLHk", tab:"Schedule", season:"spring" },
  { name:"Softball", id:"1nJHRAE_LtIIFIQtQl7d7WpnZj9y0ZZpLgCR9GvJRHKo", tab:"Schedule", season:"spring" },
  { name:"Swimming and Diving", id:"1Nqh_BEY_cGsvzo9kqLwS7vmKPK_YzxehJJUa0saSlCQ", tab:"Schedule", season:"spring" },
  { name:"Boys Tennis", id:"1qUsasiepEGujJvJYHke0vVdLz5PnNTC4jzMzK52PrKg", tab:"Schedule", season:"spring" },
  { name:"Track and Field", id:"1L1BmJ5Fm_LMuGPvFIVlSjDnzw4QWRmdPXnvhmSstaCo", tab:"Schedule", season:"spring" },
  { name:"Boys Volleyball", id:"1BLZwvY7ebk7Ld_r2gyFhkKMxVV62uwyDvh0YAHmaoXU", tab:"Schedule", season:"spring" }
];

var SEASONS = [
  ["FALL SPORTS",   ["Football","Cross Country","Field Hockey","Flag Football","Girls Tennis","Girls Volleyball","Boys Water Polo","Girls Water Polo"]],
  ["WINTER SPORTS", ["Boys Basketball","Girls Basketball","Boys Soccer","Girls Soccer","Wrestling"]],
  ["SPRING SPORTS", ["Badminton","Baseball","Softball","Golf","Swimming & Diving","Boys Tennis","Track & Field","Boys Volleyball"]]
];

var C_BANNER_BG="#8F1106", C_BANNER_FG="#FFFFFF";
var C_HEAD_BG="#FFC91F",   C_HEAD_FG="#271510";
var C_SENIOR="#F4C7C3", C_PICKED="#F4C7C4", // picked = a row a person colored red; the shade is how the next run knows
        C_PUSH="#B6D7A8", C_PUSHCELL="#FFF2CC", C_WHITE="#FFFFFF";

var HEADER = ["push","sport","date","day","time","level","homeAway","opponent","location","type","kind","section","score","seniorNight","title"];
var NCOLS = HEADER.length;
var PUSH_COL = 1; // column A
var LOW_WINS = /golf|cross country/i; // the lower score wins, so "W 23-32" is already in order
var SCORE_EVERY_MIN = 5;          // trigger interval for syncScores
var PATIENCE_MS = 2*24*3600*1000;  // how long a sheet that lost games is doubted
var GAME_HOURS = [14, 24];        // PT hours when every run checks; outside them, at most hourly

/* ---------- Triggers ---------- */
function setupSportsSync(){
  syncSports();
  ScriptApp.getProjectTriggers().forEach(function(t){
    if(t.getHandlerFunction() === "syncSports") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("syncSports").timeBased().everyHours(3).create();
}
function setupScoreSync(){
  ScriptApp.getProjectTriggers().forEach(function(t){
    if(t.getHandlerFunction() === "syncScores") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("syncScores").timeBased().everyMinutes(SCORE_EVERY_MIN).create();
  PropertiesService.getScriptProperties().deleteProperty("scoresLastRun");
  syncScores();
}

/* ---------- Full rebuild ---------- */
function syncSports(){
  var src = fetchSources_();          // first, so the tab is read and written within a few seconds
  var lock = LockService.getScriptLock();
  if(!lock.tryLock(120000)) return;   // never rebuild while syncScores is writing
  try{
    var sh = sportsSheet_();
    var before = readTab_(sh);        // throws if the tab can't be read, so nothing is overwritten
    var today = todayStr_();
    var games = mergeGames_(before, src, today);
    if(games.length) writeTab_(sh, buildRows_(games, today));
    sh.getRange(3, NCOLS+2).setValue(sourceNote_(src));
  } finally { lock.releaseLock(); }
  // Google emails the script's owner about failed runs, so a dead source gets noticed.
  if(!src.sheetsRead) throw new Error("No team schedule sheet could be read. The Sports tab was kept as it was.");
}

/* ---------- Fast score sync: only the section and score cells change ---------- */
function syncScores(){
  var props = PropertiesService.getScriptProperties();
  var now = new Date();
  var hour = +Utilities.formatDate(now, "America/Los_Angeles", "H");
  var last = +(props.getProperty("scoresLastRun") || 0);
  var inGameHours = hour >= GAME_HOURS[0] && hour < GAME_HOURS[1];
  if(!inGameHours && now.getTime() - last < 55*60*1000) return;   // quiet hours: hourly is enough

  var src = fetchSources_();
  var lock = LockService.getScriptLock();
  if(!lock.tryLock(30000)) return;                                  // a rebuild is running; try next time
  try{
    props.setProperty("scoresLastRun", String(now.getTime()));
    var sh = sportsSheet_(), rows = readTab_(sh), today = todayStr_();
    var fresh = freshScores_(rows, src, today), changed = 0;
    var cells = rows.map(function(p, i){
      var score = fresh[i], section = sectionOf_(p.date, score, today);
      if(score !== p.score || section !== p.section) changed++;
      return [section, score];
    });
    // Only game rows are written, in contiguous runs, because banner rows are merged.
    for(var i=0, start=0; changed && i<rows.length; i++){
      if(i+1 < rows.length && rows[i+1].row === rows[i].row + 1) continue;
      var rng = sh.getRange(rows[start].row, HEADER.indexOf("section")+1, i-start+1, 2);
      rng.setNumberFormat("@"); rng.setValues(cells.slice(start, i+1)); start = i+1;
    }
    sh.getRange(2, NCOLS+2).setValue("Scores checked " + stamp_(now) + " (" + changed + " changed)");
    sh.getRange(3, NCOLS+2).setValue(sourceNote_(src));
  } finally { lock.releaseLock(); }
}

/* ---------- Combining the sources ---------- */

/* Every game to list: each team's sheet when it can be trusted, otherwise that team's rows as
   they are in the tab. Scores, y flags and hand-picked senior nights move over by game, never
   by row number. before = readTab_ rows, src = fetchSources_ result. */
function mergeGames_(before, src, today){
  var games = [], covered = {}, off = {}, noted = {}, now = {}, renamed = {};
  src.teams.forEach(function(t){ now[t.sport] = true; });
  src.teams.forEach(function(t){ (t.aka || []).forEach(function(n){ if(!now[n]) renamed[n] = t.sport; }); });
  before = before.map(function(p){ p = copy_(p); p.sport = renamed[p.sport] || p.sport; return p; });
  src.teams.forEach(function(t){
    if(!usableTeam_(t, before, today)) return;
    covered[t.sport] = true;
    t.games.forEach(function(g){ games.push(copy_(g)); if(g.senior) noted[g.sport] = true; });
    (t.off || []).forEach(function(g){ off[gameKey_(g)] = true; });
  });
  var pair = pairGames_(before, games), twice = twice_(games);
  games.forEach(function(g, i){
    var p = pair.byGame[i] || {};
    g.push = p.push; g.picked = p.picked;
    if(!noted[g.sport] && p.senior) g.senior = true;                 // the Notes column is empty or gone: keep what was known
    if(g.date <= today) g.score = bestScore_(g, twice[gameKey_(g)] ? null : src.feed.index, p.score);
  });
  var gone = missingSince_(before.filter(function(p, i){ return pair.byRow[i] < 0 && covered[p.sport]; }));
  before.forEach(function(p, i){
    if(pair.byRow[i] >= 0) return;
    if(covered[p.sport]){
      // The team's sheet no longer lists this game. One that was played stays, since a final score is
      // never thrown away, unless it is a second copy. A game someone flagged stays for 2 days, in
      // case the sheet was only half loaded, unless the sheet says it is off. Any other game goes.
      var copy = games.some(function(g){ return gameKey_(g) === gameKey_(p) && g.time === p.time && g.score === p.score; });
      var flagged = p.push || p.picked || (p.senior && !noted[p.sport]);
      if(copy || (!p.score && (!flagged || off[gameKey_(p)] || gone[gameKey_(p)] > PATIENCE_MS))) return;
    }
    p = copy_(p);
    if(p.date <= today) p.score = bestScore_({ sport:p.sport, date:p.date, level:p.level, opponent:p.opponent }, twice[gameKey_(p)] ? null : src.feed.index, p.score);
    games.push(p);
  });
  // The feed lists games only for a team with no readable sheet.
  var extra = src.feed.games.filter(function(x){ return !covered[x.sport] && seasonOf_(x.sport); });
  var had = pairGames_(extra, games);
  extra.forEach(function(x, i){
    var twin = games.some(function(g){ return g.sport === x.sport && g.date === x.date && levelsMeet_(g.level, x.level) && (isPlaceholder_(x.opponent) || alike_(g.opponent, x.opponent)); });
    if(had.byRow[i] < 0 && !twin) games.push(copy_(x));
  });
  games.forEach(function(g){
    g.senior = !!(g.picked || g.senior);
    CORRECTIONS.forEach(function(c){
      if(c.sport === g.sport && c.date === g.date && (!c.level || c.level === g.level)) for(var k in c) g[k] = c[k];
    });
  });
  // Once a new school year has games, last year's rows leave the tab.
  var year = yearOf_(today);
  if(games.some(function(g){ return yearOf_(g.date) >= year; })) games = games.filter(function(g){ return yearOf_(g.date) >= year; });
  return games;
}

/* The team sheet's score wins, then the feed's score for exactly this game, then the score already in
   the tab, then the feed's likely match. So a correction gets through and nothing is ever blanked. */
function bestScore_(g, index, kept){
  if(g.score) return g.score;
  var exact = exactScore_(index, g), likely = exact || scoreFor_(index, g.sport, g.date, g.level, g.opponent);
  if(!kept) return likely;
  return /\d/.test(exact) || (/\d/.test(likely) && !/\d/.test(kept)) ? likely : kept;
}

/* Games listed more than once with the same opponent, day and level. The feed can't tell them apart. */
function twice_(games){
  var n = {}, out = {};
  games.forEach(function(g){ var k = gameKey_(g); n[k] = (n[k] || 0) + 1; if(n[k] > 1) out[k] = true; });
  return out;
}

/* How long each of these games has been missing from its team's sheet, in ms. */
function missingSince_(rows){
  var props = PropertiesService.getScriptProperties(), was = {}, is = {}, age = {}, now = new Date().getTime();
  try{ was = JSON.parse(props.getProperty("missing") || "{}"); }catch(e){}
  rows.forEach(function(p){ if(p.score || !(p.push || p.senior)) return; var k = gameKey_(p); is[k] = was[k] || now; age[k] = now - is[k]; });
  props.setProperty("missing", JSON.stringify(is));
  return age;
}

/* The score each row of the tab should have now. */
function freshScores_(rows, src, today){
  var games = [];
  src.teams.forEach(function(t){ games = games.concat(t.games); });
  var pair = pairGames_(rows, games), twice = twice_(rows);
  return rows.map(function(p, i){
    var g = games[pair.byRow[i]];
    if(p.date > today) return p.score;
    return bestScore_({ sport:p.sport, date:p.date, level:p.level, opponent:p.opponent, score:g && g.date <= today ? g.score : "" }, twice[gameKey_(p)] ? null : src.feed.index, p.score);
  });
}

/* Pairs rows of the tab with games from a sheet, closest match first, each used once:
   1. same sport, date, level, opponent and time;  2. the same without the time;
   3. the same opponent that day with the level renamed ("Varsity" to "JV/Varsity");
   4. a renamed opponent: the same day and level, and a similar name, a name filled in, the same
      score, or, for a game with no score yet, the same time;
   5. a moved game: the same opponent within 3 weeks, unless that would put a score on another game.
   Steps 3 and 4 need exactly one candidate on each side, so a score never lands on another game. */
function pairGames_(rows, games){
  var byRow = rows.map(function(){ return -1; }), byGame = games.map(function(){ return null; });
  var teamKey = function(g){ return skey_(g.sport,"",g.level); }, day = function(g){ return skey_(g.sport,g.date,g.level); };
  var passes = [
    [function(g){ return gameKey_(g) + "|" + timeMin_(g.time); }],
    [gameKey_],
    [function(g){ return skey_(g.sport,g.date,"") + "|" + oppKey_(g.opponent); }, function(p,g){ return levelsMeet_(p.level, g.level); }, true],
    [day, function(p,g){ return isPlaceholder_(p.opponent) || isPlaceholder_(g.opponent) || alike_(p.opponent, g.opponent) || (p.score ? p.score === g.score : timeMin_(p.time) < 9999 && timeMin_(p.time) === timeMin_(g.time)); }, true],
    [function(g){ return teamKey(g) + "|" + oppKey_(g.opponent); }, function(p,g){ var days = Math.abs(dayNum_(p.date) - dayNum_(g.date)); return days <= 21 && (!p.score || p.score === g.score); }]
  ];
  passes.forEach(function(pass){
    var pool = {}, found = rows.map(function(){ return []; }), wanted = {};
    games.forEach(function(g, j){ if(!byGame[j]){ var k = pass[0](g); (pool[k] = pool[k] || []).push(j); } });
    rows.forEach(function(p, i){
      if(byRow[i] >= 0) return;
      found[i] = (pool[pass[0](p)] || []).filter(function(j){ return !pass[1] || pass[1](p, games[j]); });
      found[i].forEach(function(j){ wanted[j] = (wanted[j] || 0) + 1; });
    });
    rows.forEach(function(p, i){
      if(pass[2] && (found[i].length !== 1 || wanted[found[i][0]] !== 1)) return;
      var j = found[i].filter(function(x){ return !byGame[x]; })[0];
      if(j !== undefined){ byRow[i] = j; byGame[j] = p; }
    });
  });
  return { byRow:byRow, byGame:byGame };
}
function gameKey_(g){ return skey_(g.sport,g.date,g.level) + "|" + oppKey_(g.opponent); }
/* "Varsity" and "JV/Varsity" share a level. A blank level or "All" can be any level. */
function levelsMeet_(a, b){
  var parts = function(l){ return String(l||"").toLowerCase().split(/\s*[\/,&+]\s*/).filter(function(x){ return x && x !== "all"; }); };
  var x = parts(a), y = parts(b);
  return !x.length || !y.length || x.some(function(l){ return y.indexOf(l) >= 0; });
}
/* The same school written two ways: "Live Oak" and "Live Oak (Morgan Hill)", or one typo, "Saratgoa".
   "Santa Clara" and "Santa Teresa" are not alike, nor are "Gunn" and "Gunn Tournament". */
function alike_(a, b){
  var x = oppKey_(a), y = oppKey_(b), event = /tournament|invit|classic|finals?\b/i;
  if(!x || !y || event.test(a) !== event.test(b)) return false;
  if(x === y) return true;
  var words = function(o){ return String(o).toLowerCase().replace(/^\s*(vs\.?|at|@)\s+/, "").split(/[^a-z0-9]+/).filter(String); };
  var v = words(a), w = words(b), short = v.length < w.length ? v : w, long = short === v ? w : v;
  if(short.join("").length > 3 && short.every(function(word, i){ return word === long[i]; })) return true;
  while(x && y && x.charAt(0) === y.charAt(0)){ x = x.slice(1); y = y.slice(1); }
  while(x && y && x.slice(-1) === y.slice(-1)){ x = x.slice(0,-1); y = y.slice(0,-1); }
  var typo = (x.length <= 1 && y.length <= 1) || (x.length === 2 && x === y.charAt(1) + y.charAt(0));
  return typo && oppKey_(a).length > 5;
}

/* A sheet that lost more than half of its games is more likely broken or half loaded than
   right. The tab keeps that team's rows until the sheet has looked that way for 2 days. */
function usableTeam_(t, before, today){
  if(!t.ok) return false;
  var year = yearOf_(today), props = PropertiesService.getScriptProperties(), key = "shrunk " + t.sport;
  var had = before.filter(function(p){ return p.sport === t.sport && yearOf_(p.date) >= year; }).length;
  if(had < 6 || t.games.length*2 >= had){ if(props.getProperty(key)) props.deleteProperty(key); return true; }
  var since = +(props.getProperty(key) || 0), now = new Date().getTime();
  if(!since) props.setProperty(key, String(now));
  if(since && now - since > PATIENCE_MS) return true;
  t.problem = "only " + t.games.length + " of " + had + " games";
  return false;
}

/* ---------- Reading the sources ---------- */
function fetchSources_(){
  var teams = fetchDirectory_();
  var urls = teams.map(function(t){
    return "https://docs.google.com/spreadsheets/d/" + t.id + "/gviz/tq?tqx=out:csv&sheet=" + encodeURIComponent(t.tab || "Schedule");
  }).concat([RESULTS_ENDPOINT]);
  var got = urls.map(function(){ return null; }), year = yearOf_(todayStr_());
  for(var attempt=0; attempt<3; attempt++){
    var todo = []; got.forEach(function(x, i){ if(x === null) todo.push(i); });
    if(!todo.length) break;
    if(attempt) Utilities.sleep(3000*attempt);
    var ask = todo.map(function(i){ return { url:urls[i], muteHttpExceptions:true, followRedirects:true }; }), res = null;
    try{ res = UrlFetchApp.fetchAll(ask); }catch(e){}               // one bad address fails the whole batch
    todo.forEach(function(i, n){
      try{
        var r = res ? res[n] : UrlFetchApp.fetch(urls[i], ask[n]);
        if(r.getResponseCode() !== 200) return;
        var text = r.getContentText();
        got[i] = i < teams.length ? parseTeamCsv_(text, sportName_(teams[i].name), year) : parseFeed_(text);
      }catch(e){}
    });
  }
  var props = PropertiesService.getScriptProperties(), aka = {};      // every name each sheet has had
  try{ aka = JSON.parse(props.getProperty("team names") || "{}"); }catch(e){}
  TEAMS.concat(teams).forEach(function(t){
    var list = aka[t.id] = aka[t.id] || [], name = sportName_(t.name);
    if(list.indexOf(name) < 0) list.push(name);
  });
  props.setProperty("team names", JSON.stringify(aka));
  var out = { teams:[], feed:got[teams.length] || { ok:false, games:[], index:{} }, sheetsRead:0 };
  teams.forEach(function(t, i){
    var games = got[i], ok = !!(games && games.length);
    addSport_(sportName_(t.name), t.season);
    if(games) out.sheetsRead++;
    out.teams.push({ sport:sportName_(t.name), aka:aka[t.id], ok:ok, games:games || [], off:(games && games.off) || [], problem: ok ? "" : games ? "no games listed" : "could not be read" });
  });
  return out;
}

/* fremontathletics.org's own list of teams and their sheets, so a replaced or added sheet is
   picked up by itself. Falls back to the last list that worked, then to TEAMS. */
function fetchDirectory_(){
  var props = PropertiesService.getScriptProperties();
  try{
    var r = UrlFetchApp.fetch(DIRECTORY_URL, { muteHttpExceptions:true, followRedirects:true });
    var list = r.getResponseCode() === 200 ? parseDirectory_(r.getContentText()) : [];
    if(list.length*2 >= TEAMS.length){ props.setProperty("teams", JSON.stringify(list)); return list; }
  }catch(e){}
  try{ var saved = JSON.parse(props.getProperty("teams") || "[]"); if(saved.length) return saved; }catch(e){}
  return TEAMS;
}
function parseDirectory_(js){
  var list = [], m, re = /name:\s*"([^"]+)",\s*sheetId:\s*"([\w-]+)",\s*tab:\s*"([^"]*)"(?:,\s*season:\s*"(\w+)")?/g;
  while((m = re.exec(String(js||"")))) if(m[2].length >= 30) list.push({ name:m[1], id:m[2], tab:m[3], season:m[4]||"" });
  return list;
}
function sportName_(name){ return normSport_(String(name||"").replace(/\s+and\s+/i, " & ")); }
function addSport_(sport, season){
  if(seasonOf_(sport)) return;
  SEASONS.forEach(function(s){ if(season && s[0].toLowerCase().indexOf(season.toLowerCase()) === 0) s[1].push(sport); });
}

/* One team's schedule sheet as games. Throws if the text is not a schedule. Columns are found by
   name, since each team's sheet orders them differently. */
function parseTeamCsv_(text, sport, year){
  var rows = Utilities.parseCsv(text), h = (rows[0]||[]).map(function(x){ return String(x).trim().toLowerCase(); });
  var col = function(re){ for(var i=0;i<h.length;i++) if(re.test(h[i])) return i; return -1; };
  var c = { date:col(/^date/), time:col(/^start|^time/), type:col(/^type/), category:col(/^category/), level:col(/^level/), opponent:col(/^opponent|^event/), location:col(/^location|^site/), notes:col(/^notes?/) };
  if(c.date < 0 || c.level < 0 || c.opponent < 0) throw new Error("not a schedule sheet");
  var today = todayStr_(), games = [];
  rows.slice(1).forEach(function(r){
    var cell = function(k){ return c[k] >= 0 ? String(r[c[k]]||"").trim() : ""; };
    var label = cell("type"), type = cell("category") || label, opponent = cell("opponent"), location = cell("location");
    var notes = cell("notes").replace(/\]\([^)]*\)/g, "]").replace(/https?:\/\/\S+/g, "");   // links hide digits that look like scores
    var date = isoDate_(cell("date"));
    if(!date || yearOf_(date) !== year) return;
    if(/practice|try\s*-?\s*outs?\b|open gym|\boptional\b|parent meeting/i.test(type + " " + label)) return;
    if(!opponent && !/league|game|match|meet|scrimmage|tournament|invit|playoff|final|dual/i.test(type)) return;
    var home = isHome_(location);
    if(/^(meet|scrimmage|tournament|match|game)?$/i.test(opponent)){     // the sheet names the event in another column
      if(opponent && !normTypeKnown_(type)){ opponent = type.replace(/^scrimmage\s+(?=vs)/i, ""); type = /scrimmage/i.test(type) ? "Scrimmage" : ""; }
      else if(!opponent && location && !home) opponent = location;
    }
    var score = date <= today ? scoreInNote_(notes, sport, opponent) : "";
    if(!score && date < today && isUndecided_(opponent)) return;        // a playoff slot we never filled
    var off = /^\W*(game\s+|match\s+)?(cancell?ed|postponed|rained out)\b|\brescheduled to\b/i.test(notes) && !/\b(postponed|rescheduled) (to|until) \d{1,2}(:\d\d)?\s*[ap]\.?m/i.test(notes);
    games.push({ off:off, sport:sport, date:date, time:cell("time"), level:cell("level"), homeAway:isUndecided_(location) ? "" : home ? "Home" : "Away",
                 opponent:opponent, location:location, type:type, score:score, senior:/senior\s*(night|day)/i.test(notes) });
  });
  // A called-off game leaves the list. If its result was typed on the old date, it goes to the makeup game.
  var on = games.filter(function(g){
    if(!g.off || !g.score) return !g.off;
    var makeup = games.filter(function(x){ return !x.off && !x.score && x.level === g.level && oppKey_(x.opponent) === oppKey_(g.opponent) && x.date > g.date && x.date <= today && dayNum_(x.date) - dayNum_(g.date) <= 21; })[0];
    if(makeup) makeup.score = g.score;
    return !makeup;
  });
  on.off = games.filter(function(g){ return on.indexOf(g) < 0; });
  return on;
}

/* Our score first: "W 20-12 (1-0)" is 20–12, "L 6-20" is 6–20, "Final: Los Altos 4, Fremont 3"
   is 3–4. Two different results in one note can't be told apart, so neither is used. */
function scoreInNote_(note, sport, opponent){
  var found = {}, m, n = "(\\d{1,3}(?:\\.\\d+)?)";
  var add = function(a, b, wl){
    var lost = /^l/i.test(wl), won = /^w/i.test(wl);
    if(!LOW_WINS.test(sport) && ((won && +a < +b) || (lost && +a > +b))){ var t = a; a = b; b = t; }   // "L 20-6", winner written first
    found[a + "\u2013" + b] = true;
  };
  var re = new RegExp("\\b(W|L|T|Won|Win|Lost|Loss|Tie|Tied|Draw)\\b[\\s:,]+" + n + "\\s*[-\u2013]\\s*" + n + "(?![\\d/]|\\s*,\\s*\\d+\\s*[-\u2013])", "g");   // "W 25-20, 25-18" lists sets, not a score
  while((m = re.exec(note))) add(m[2], m[3], m[1]);
  var named = new RegExp("final\\W+([A-Za-z][A-Za-z.' ]*?)\\s+" + n + "\\s*,\\s*([A-Za-z][A-Za-z.' ]*?)\\s+" + n + "(?![\\d/])", "ig");
  while((m = named.exec(note))){
    var us1 = /^fremont\b/i.test(m[1]), us2 = /^fremont\b/i.test(m[3]);
    if(us1 !== us2 && oppKey_(us1 ? m[3] : m[1]) === oppKey_(opponent)) add(us1 ? m[2] : m[4], us1 ? m[4] : m[2], "");
  }
  var all = Object.keys(found);
  return all.length === 1 ? all[0] : "";
}
function normTypeKnown_(type){ return /^(non[- ]?league|league|scrimmage|tournament|playoffs?|dual meet|match|game|meet)?$/i.test(String(type||"").trim()); }
/* At our school: "Fremont Pool", or a place with no school in its name ("Stadium", "Baseball Field"). */
function isHome_(location){
  var l = String(location||"").trim(), sports = SEASONS.map(function(x){ return x[1].join(" "); }).join(" ").toLowerCase().split(/[^a-z]+/);
  var place = /^(main|aux|auxiliary|lower|upper|house|gym|gymnasium|stadium|pool|complex|fields?|outfield|courts?)$/;
  return /^(fremont|fhs)\b/i.test(l) || (!!l && !l.toLowerCase().split(/[^a-z]+/).some(function(w){ return w && !place.test(w) && sports.indexOf(w) < 0; }));
}
/* No real name yet: blank, "TBA", "DA #4 or EC #4", "Winner of game 2". */
function isUndecided_(o){ return isPlaceholder_(o) || /\bt(ba|bd)\b|\bwinner of\b|#\s*\d.*\bor\b/i.test(String(o||"")); }
/* School year a date belongs to, by its first year: July 2026 to June 2027 is 2026. */
function yearOf_(iso){ return +String(iso).slice(0,4) - (+String(iso).slice(5,7) < 7 ? 1 : 0); }
function dayNum_(iso){ var p = String(iso).split("-"); return Date.UTC(+p[0], +p[1]-1, +p[2]) / 864e5; }
/* "Thursday, Oct 8, 2026", "10/8/2026", "10/8", "2026-10-08" and "8-Oct" to 2026-10-08. A date with no year
   is in the current school year. */
function isoDate_(raw){
  var s = String(raw||"").trim().replace(/^(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?,?\s+/i, ""), y, mo, d, m;
  var mon = function(w){ return "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(w.slice(0,3).toLowerCase())/3 + 1; };
  if((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))){ y=+m[1]; mo=+m[2]; d=+m[3]; }
  else if((m = s.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?/))){ mo=+m[1]; d=+m[2]; y=+(m[3]||0); }
  else if((m = s.match(/^([a-z]{3,9})\.?\s+(\d{1,2})(?:[a-z]{2})?(?:,?\s*(\d{4}))?/i))){ mo=mon(m[1]); d=+m[2]; y=+(m[3]||0); }
  else if((m = s.match(/^(\d{1,2})[\s\-]([a-z]{3,9})\.?,?[\s\-]*(\d{4})?/i))){ d=+m[1]; mo=mon(m[2]); y=+(m[3]||0); }
  else return "";
  if(!(mo >= 1 && mo <= 12 && mo % 1 === 0 && d >= 1 && d <= 31)) return "";
  if(y && y < 100) y += 2000;
  if(!y) y = yearOf_(todayStr_()) + (mo < 7 ? 1 : 0);
  return y + "-" + ("0"+mo).slice(-2) + "-" + ("0"+d).slice(-2);
}

/* The athletics results feed. An empty one is a normal answer (it is empty between seasons). */
function parseFeed_(text){
  var data = JSON.parse(text), res = { ok:true, season:data.season||"", games:[], index:{} }, results = [];
  if(!data.programs) throw new Error("not the results feed");
  data.programs.forEach(function(p){
    var sport = sportName_(p.sport || "");
    var handle = function(x, isResult){
      var date = x.date || ""; if(!sport || !date) return;
      var lvl = String(x.level || "").trim();
      var sc = isResult ? bestResult_(x) : "";
      if(isResult) results.push({ sport:sport, date:date, level:lvl, opp:x.opponent||x.matchup||"", score:sc });
      res.games.push({ sport:sport, date:date, time:x.time||"", level:lvl,
        homeAway:(x.home===true?"Home":(x.home===false?"Away":"")), opponent:x.opponent||x.matchup||"",
        location:x.location||"", type:(x.league?"League":""), score:sc });
    };
    (p.results||[]).forEach(function(x){ handle(x, true); });
    (p.upcoming||[]).forEach(function(x){ handle(x, false); });
  });
  res.index = scoreIndex_(results);
  return res;
}

/* One score per game. Scrimmages with no official score use the score written in the coach's note. */
function bestResult_(x){
  var sc = String(x.score || "").trim();
  if(sc && !x.noScore && !/scrimmage|no score|tbd/i.test(sc)) return sc;
  var m = String(x.note || "").match(/\b(\d{1,3})\s*[-\u2013]\s*(\d{1,3})\b/);
  if(m) return m[1] + "\u2013" + m[2];
  if(x.wlWord && !x.noScore && !/no score/i.test(x.wlWord)) return x.wlWord;
  return "";
}

/* Index feed results by sport|date|level|opponent and by sport|date|level.
   A score is never borrowed from another level (that put JV scores on Varsity rows). */
function scoreIndex_(results){
  var idx = { exact:{}, byLevel:{} };
  results.forEach(function(x){
    if(!x.score) return;
    var id = skey_(x.sport,x.date,x.level)+"|"+oppKey_(x.opp);
    idx.exact[id] = idx.exact[id] && idx.exact[id] !== x.score ? "?" : x.score;   // two games that day: can't tell which is which
    var k = skey_(x.sport,x.date,x.level);
    (idx.byLevel[k] = idx.byLevel[k] || []).push(x);
  });
  return idx;
}
function exactScore_(idx, g){ var s = idx && idx.exact ? idx.exact[gameKey_(g)] : ""; return s && s !== "?" ? s : ""; }
function scoreFor_(idx, sport, date, level, opp){
  if(!idx || !idx.exact) return "";
  date = dnorm_(date); level = String(level||"").trim();
  var s = idx.exact[skey_(sport,date,level)+"|"+oppKey_(opp)];
  if(s) return s === "?" ? "" : s;
  // Same level, one game that day, and the opponent isn't clearly someone else (e.g. "vs Gunn" vs "Gunn HS").
  var list = idx.byLevel[skey_(sport,date,level)] || [];
  if(list.length === 1 && (!oppKey_(opp) || !oppKey_(list[0].opp) || alike_(opp, list[0].opp))) return list[0].score;
  // The feed left the level blank (one Girls Water Polo game): match on opponent only.
  var blank = idx.byLevel[skey_(sport,date,"")] || [];
  for(var i=0;i<blank.length;i++){ if(oppKey_(blank[i].opp) && oppKey_(blank[i].opp) === oppKey_(opp)) return blank[i].score; }
  return "";
}
function oppKey_(o){
  var k = String(o||"").toLowerCase().replace(/^\s*(vs\.?|at|@)\s+/, "").replace(/\bhigh school\b|\bhs\b/g, "").replace(/[^a-z0-9]/g, "");
  return k.replace(/^(mtview|mtnview|mountainview)$/, "mountainview").replace(/^mcdonald$/, "macdonald");
}

/* ---------- The tab ---------- */
function sportsSheet_(){
  var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(EVENTS_ID);
  return ss.getSheetByName(SPORTS_TAB) || ss.insertSheet(SPORTS_TAB);
}

/* The game rows now in the tab, with y flags, scores and hand-picked (red) senior nights. */
function readTab_(sh){
  var lr = sh.getLastRow(), lc = sh.getLastColumn();
  if(lr < 2) return [];
  var vals = sh.getRange(1,1,lr,lc).getDisplayValues(), bgs = sh.getRange(1,1,lr,lc).getBackgrounds();
  var h = vals[0].map(function(x){ return String(x).trim().toLowerCase(); }), at = {};
  HEADER.forEach(function(name, i){ var j = h.indexOf(name.toLowerCase()); at[name] = j >= 0 ? j : i; });
  var rows = [], season = "";
  vals.forEach(function(r, i){
    if(/^(fall|winter|spring) sports$/i.test(r[0])) season = r[0].split(" ")[0];
    var cell = function(k){ return String(r[at[k]]||"").trim(); }, date = dnorm_(cell("date"));
    if(!i || !cell("sport") || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;       // header, banner and blank rows
    addSport_(cell("sport"), season);           // a team that left the team list keeps its rows
    // Every senior night row is painted. A person adds one by coloring a row red, and undoes it by clearing the color.
    var reds = [bgs[i][at.sport], bgs[i][at.opponent]].filter(hexReddish_);
    var red = reds.some(function(c){ return String(c).toUpperCase() !== C_SENIOR; });
    rows.push({ row:i+1, sport:cell("sport"), date:date, time:cell("time"), level:cell("level"), homeAway:cell("homeAway"),
      opponent:cell("opponent"), location:cell("location"), type:cell("type"), section:cell("section"), score:cell("score"),
      push:/^y(es)?$/i.test(cell("push")), picked:red, senior:red || (reds.length > 0 && /^y(es)?$/i.test(cell("seniorNight"))) });
  });
  return rows;
}

function buildRows_(games, today){
  var t = { out:[HEADER], banners:[], heads:[], seniors:[], picked:[], pushed:[] };
  SEASONS.forEach(function(season){
    var list = games.filter(function(g){ return season[1].indexOf(g.sport) >= 0; });
    if(!list.length) return;
    t.out.push(blankRow_(season[0])); t.banners.push(t.out.length);
    season[1].forEach(function(sp){
      var sg = list.filter(function(g){ return g.sport === sp; });
      if(!sg.length) return;
      sg.sort(function(a,b){ return a.date !== b.date ? (a.date < b.date ? -1 : 1) : timeMin_(a.time) - timeMin_(b.time); });
      t.out.push(blankRow_(sp + "  \u00b7  " + noun_(sp,true).toUpperCase())); t.heads.push(t.out.length);
      sg.forEach(function(g){
        var title = ((g.senior?"SENIOR NIGHT - ":"") + g.sport + (g.level?(" "+g.level):"") +
                     (g.homeAway?(" "+g.homeAway):"") + (g.opponent?(" vs "+g.opponent):"")).trim();
        t.out.push([ g.push?"y":"", g.sport, g.date, dayName_(g.date), g.time||"", g.level||"", g.homeAway||"",
                     g.opponent||"", g.location||"", normType_(g.type), kindOf_(g.type), sectionOf_(g.date, g.score, today), g.score||"", g.senior?"YES":"", title ]);
        if(g.push) t.pushed.push(t.out.length);
        if(g.senior) (g.picked ? t.picked : t.seniors).push(t.out.length);
      });
    });
  });
  return t;
}
function sectionOf_(date, score, today){ return (date < today || (score && date <= today)) ? "result" : "upcoming"; }

/* Writes over the old rows in one go. The tab is never emptied first, so a run that stops halfway
   can't lose anything and the site never reads a blank tab. */
function writeTab_(sh, t){
  var n = t.out.length, last = Math.max(n, sh.getLastRow()), all = t.out.slice();
  while(all.length < last) all.push(blankRow_(""));
  if(sh.getMaxRows() < last) sh.insertRowsAfter(sh.getMaxRows(), last - sh.getMaxRows());
  var rng = sh.getRange(1,1,last,NCOLS);
  try{ sh.getBandings().forEach(function(b){ b.remove(); }); }catch(e){}
  rng.breakApart();
  rng.setNumberFormat("@");              // keep dates and times as plain text for the site and app
  rng.setValues(all);
  rng.setBackground(C_WHITE).setFontColor(C_HEAD_FG).setFontWeight("normal").setFontSize(10).setHorizontalAlignment("left").setVerticalAlignment("bottom");
  sh.setRowHeights(1, last, 21);
  sh.getRange(1,1,1,NCOLS).setFontWeight("bold").setBackground("#5F0C03").setFontColor("#FFFFFF");
  sh.setFrozenRows(1);
  t.banners.forEach(function(r){
    sh.getRange(r,1,1,NCOLS).merge().setBackground(C_BANNER_BG).setFontColor(C_BANNER_FG)
      .setFontWeight("bold").setFontSize(14).setHorizontalAlignment("center").setVerticalAlignment("middle");
    sh.setRowHeight(r,34);
  });
  t.heads.forEach(function(r){
    sh.getRange(r,1,1,NCOLS).merge().setBackground(C_HEAD_BG).setFontColor(C_HEAD_FG).setFontWeight("bold").setFontSize(12);
    sh.setRowHeight(r,26);
  });
  [[t.pushed,C_PUSH],[t.seniors,C_SENIOR],[t.picked,C_PICKED]].forEach(function(x){
    x[0].forEach(function(r){ sh.getRange(r,1,1,NCOLS).setBackground(x[1]).setFontWeight("bold"); });
  });
  sh.getRange(1, PUSH_COL).setNote("Type y here to push this game to the app. Blank = not shown.");
  sh.setColumnWidth(PUSH_COL, 54);
  sh.getRange(1,NCOLS+2).setValue("Auto-updated " + stamp_(new Date()) + " \u2014 " + (n-1) + " rows, full season");
  try{ sh.autoResizeColumns(2, NCOLS-1); }catch(e){}
}
function blankRow_(label){ var r=[label]; for(var i=1;i<NCOLS;i++) r.push(""); return r; }
function stamp_(d){ return Utilities.formatDate(d, "America/Los_Angeles", "MMM d, yyyy h:mm a"); }
function sourceNote_(src){
  var bad = src.teams.filter(function(t){ return t.problem; }).map(function(t){ return t.sport + " (" + t.problem + ")"; });
  return "Sources: " + (src.teams.length - bad.length) + " of " + src.teams.length + " team sheets used" +
    (bad.length ? ", kept as they were: " + bad.join(", ") : "") + ". Results feed: " +
    (!src.feed.ok ? "could not be read" : src.feed.games.length ? src.feed.games.length + " games" : "empty") + ".";
}

/* ---------- Small helpers ---------- */
function copy_(g){ var o = {}; for(var k in g) o[k] = g[k]; return o; }
function hexReddish_(hex){
  var mm=/^#?([0-9a-fA-F]{6})$/.exec(String(hex||"").trim()); if(!mm) return false;
  var n=parseInt(mm[1],16), R=(n>>16)&255, G=(n>>8)&255, B=n&255;
  return R>=200 && (R-G)>=25 && (R-B)>=25;
}

/* scrimmage vs real game */
function kindOf_(type){ return /scrimmage/i.test(String(type||"")) ? "Scrimmage" : "Game"; }
function normType_(type){
  var t=String(type||"").trim();
  if(!t) return "Game";
  if(/scrimmage/i.test(t)) return "Scrimmage";
  if(/tournament/i.test(t)) return "Tournament";
  if(/non[- ]?league/i.test(t)) return "Non-League";
  if(/league/i.test(t)) return "League";
  return t.charAt(0).toUpperCase()+t.slice(1);
}

function noun_(sport,plural){
  var s=String(sport||"");
  if(/cross country|track|swim|dive|wrestl/i.test(s)) return plural?"meets":"meet";
  if(/tennis|badminton|golf/i.test(s)) return plural?"matches":"match";
  return plural?"games":"game";
}
function seasonOf_(sport){ for(var i=0;i<SEASONS.length;i++){ if(SEASONS[i][1].indexOf(sport)>=0) return SEASONS[i][0]; } return ""; }
function normSport_(s){
  s=String(s||"").trim();
  var map={ "girlswaterpolo":"Girls Water Polo","boyswaterpolo":"Boys Water Polo" };
  var k=s.toLowerCase().replace(/[^a-z]/g,"");
  if(map[k]) return map[k];
  return s.replace(/\b\w/g,function(c){return c.toUpperCase();});
}
function skey_(sport,date,level){ return (String(sport)+"|"+String(date)+"|"+String(level)).toLowerCase(); }
function isPlaceholder_(opp){ return /^(meet|tba|tbd|at opponent|vs opponent)?$/i.test(String(opp||"").trim()); }
function dnorm_(v){ if(v && typeof v.getMonth==="function"){ var m=("0"+(v.getMonth()+1)).slice(-2),d=("0"+v.getDate()).slice(-2); return v.getFullYear()+"-"+m+"-"+d; } var t=String(v||"").trim(); var mm=t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); return mm?(mm[1]+"-"+("0"+mm[2]).slice(-2)+"-"+("0"+mm[3]).slice(-2)):t; }
function dayName_(date){ var m=String(date||"").match(/^(\d{4})-(\d{2})-(\d{2})/); if(!m) return ""; var d=new Date(+m[1],+m[2]-1,+m[3]); return ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][d.getDay()]; }
function timeMin_(t){ var m=String(t||"").match(/(\d+):(\d+)\s*(AM|PM)/i); if(!m) return 9999; var h=+m[1]%12; if(/PM/i.test(m[3])) h+=12; return h*60+(+m[2]); }
function todayStr_(){ var d=new Date(new Date().toLocaleString("en-US",{timeZone:"America/Los_Angeles"})); var mm=("0"+(d.getMonth()+1)).slice(-2), dd=("0"+d.getDate()).slice(-2); return d.getFullYear()+"-"+mm+"-"+dd; }
