// node backend/tests/sports-sync.test.mjs
// Offline checks for SportsSync.gs. The rule under test: whatever happens to a source, a score or a
// flag already in the Sports tab stays, for every sport, matched by game and never by row number.
import assert from 'node:assert/strict'
import { load } from './sports-harness.mjs'

const id = (n) => `sheet-${n}-`.padEnd(40, 'x')
const team = (key, name, season) => `"${key}": { name: "${name}", sheetId: "${id(key)}", tab: "Schedule", season: "${season}" },`
const TEAMS = [['football', 'Football', 'fall'], ['girls-soccer', 'Girls Soccer', 'winter'], ['track', 'Track and Field', 'spring']]
const directory = (teams = TEAMS) => teams.concat(Array.from({ length: 12 }, (_, i) => [`x${i}`, `Extra ${i}`, 'fall'])).map((t) => team(...t)).join('\n')
const csv = (rows, head = 'Date,Start,End,Type,Level,Opponent/Event,Location,Notes') => [head, ...rows].map((r) => (Array.isArray(r) ? r.map((x) => `"${x}"`).join(',') : r)).join('\n')
const g = (date, level, opp, notes = '', o = {}) => [date, o.time || '7:00 PM', '', o.type || 'League', level, opp, o.loc || opp, notes]
const football = [
  g('Friday, September 4, 2026', 'JV', 'Westmont', '[Tickets](https://x.org/1-2) · W 21-14 (1-0)', { time: '4:00 PM', loc: 'Fremont Field' }),
  g('Friday, September 4, 2026', 'Varsity', 'Westmont', 'L 0-22 (1-1)', { loc: 'Fremont Field' }),
  g('Friday, Oct 9, 2026', 'Varsity', 'Mt. View', 'W 35-7 (2-1)'),
  g('Monday, Aug 10, 2026', 'JV/Varsity', '', '', { type: 'Practice' }),
]
const soccer = [
  g('Tuesday, December 8, 2026', 'Varsity', 'Los Altos', 'Final: Los Altos 4, Fremont 3', { loc: 'Fremont' }),
  g('Tuesday, January 5, 2027', 'Varsity', 'Milpitas', '', { time: '6:00 PM' }),
  g('Tuesday, February 9, 2027', 'Varsity', 'Gunn', 'Senior Night', { loc: 'Stadium' }),
]
const EMPTY = JSON.stringify({ ok: true, season: 'Winter', programs: [] })
const pages = (o = {}) => ({ 'fhs-schedule.js': directory(), [id('football')]: csv(football), [id('girls-soccer')]: csv(soccer), [id('track')]: csv([]), 'view=results': EMPTY, ...o })
const find = (t, sport, date, level = 'Varsity') => t.rows().filter((r) => r.sport === sport && r.date === date && r.level === level)
const score = (t, ...a) => find(t, ...a).map((r) => r.score).join(' ')
const built = (o) => { const t = load({ pages: pages(o) }); t.ctx.syncSports(); return t }
let n = 0
const test = (name, fn) => { fn(); n++; console.log('ok', name) }

test('scores, home or away and senior nights come from the team sheets, in every season', () => {
  const t = built()
  assert.equal(score(t, 'Football', '2026-09-04', 'JV'), '21–14')
  assert.equal(score(t, 'Football', '2026-09-04'), '0–22')
  assert.equal(score(t, 'Girls Soccer', '2026-12-08'), '3–4')
  assert.equal(find(t, 'Football', '2026-09-04')[0].homeAway, 'Home')
  assert.equal(find(t, 'Football', '2026-10-09')[0].homeAway, 'Away')
  assert.deepEqual(t.rows().filter((r) => r.seniorNight).map((r) => r.sport + r.date), ['Girls Soccer2027-02-09'])
  assert.equal(t.rows().length, 6)
})

for (const [name, gone] of [
  ['the feed is empty', { 'view=results': EMPTY }], ['the feed is down', { 'view=results': null }], ['the feed sends a web page', { 'view=results': '<html>' }],
  ['a team sheet is down', { [id('football')]: null }], ['a team sheet sends a sign-in page', { [id('football')]: '<html>Sign in</html>' }],
  ['a team sheet is emptied', { [id('football')]: csv([]) }], ['the notes are cleared', { [id('football')]: csv(football.map((r) => [...r.slice(0, 7), ''])) }],
  ['past games are deleted from a sheet', { [id('football')]: csv([g('Friday, Jan 8, 2027', 'Varsity', 'Gunn')]) }],
  ['the team list is down', { 'fhs-schedule.js': null }],
  ['every source is down', { 'fhs-schedule.js': null, 'view=results': null, sheet: null, [id('football')]: null, [id('girls-soccer')]: null }],
]) test(`no score is lost when ${name}`, () => {
  const t = built(), before = t.rows().filter((r) => r.score).map((r) => r.title + r.date + r.score)
  Object.assign(t.pages, gone)
  for (let i = 0; i < 3; i++) { try { t.ctx.syncSports() } catch (e) { assert.match(e.message, /No team schedule sheet/) } t.clock.t += 3 * 3600e3; t.ctx.syncScores() }
  const after = t.rows().filter((r) => r.score).map((r) => r.title + r.date + r.score)
  assert.deepEqual(after, before)
})

test('a run that dies halfway leaves the old rows in place', () => {
  const t = built(), before = JSON.stringify(t.rows())
  t.sheet.failAfter = t.sheet.writes
  assert.throws(() => t.ctx.syncSports(), /Service error/)
  assert.equal(JSON.stringify(t.rows()), before)
  assert.equal(t.sheet.wasEmpty, false)
})

test('running again changes nothing', () => {
  const t = built(), before = JSON.stringify(t.rows())
  t.ctx.syncSports(); t.clock.t += 3600e3; t.ctx.syncScores()
  assert.equal(JSON.stringify(t.rows()), before)
  assert.match(t.stamps()[1], /0 changed/)
})

test('a corrected or new score replaces the old one, within minutes', () => {
  const t = built()
  t.pages[id('football')] = csv(football.map((r) => [...r.slice(0, 7), r[7].replace('35-7', '35-14')]))
  t.ctx.syncScores()
  assert.equal(score(t, 'Football', '2026-10-09'), '35–14')
  assert.equal(score(t, 'Football', '2026-09-04', 'JV'), '21–14')
})

test('the feed fills a missing score but never beats the team sheet, and never crosses levels', () => {
  const blank = csv([...football.map((r) => [...r]), g('Friday, Oct 16, 2026', 'JV', 'Gunn'), g('Friday, Oct 16, 2026', 'Varsity', 'Gunn')])
  const feed = JSON.stringify({ programs: [{ sport: 'Football', results: [{ date: '2026-10-16', level: 'JV', opponent: 'vs Gunn HS', score: '6–0' }, { date: '2026-10-09', level: 'Varsity', opponent: 'Mountain View', score: '1–2' }] }] })
  const t = built({ [id('football')]: blank, 'view=results': feed })
  assert.equal(score(t, 'Football', '2026-10-16', 'JV'), '6–0')
  assert.equal(score(t, 'Football', '2026-10-16'), '')
  assert.equal(score(t, 'Football', '2026-10-09'), '35–7')
})

test('y flags and red rows follow a game that moves or is renamed; removed games leave', () => {
  const t = built(), i = t.sheet.v.findIndex((r) => r[2] === '2027-01-05')
  t.sheet.v[i][0] = 'y'; t.sheet.getRange(i + 1, 1, 1, 15).setBackground('#ff0000')
  t.pages[id('girls-soccer')] = csv([soccer[0], g('Thursday, January 7, 2027', 'Varsity', 'Milpitas High School', '', { time: '6:00 PM' }), soccer[2]])
  t.ctx.syncSports(); t.ctx.syncSports()
  const moved = find(t, 'Girls Soccer', '2027-01-07')
  assert.deepEqual([moved[0].push, moved[0].seniorNight], ['y', 'YES'])
  assert.equal(find(t, 'Girls Soccer', '2027-01-05').length, 0)
})

test('a senior night note that moves to another game does not leave two', () => {
  const t = built()
  t.pages[id('girls-soccer')] = csv([soccer[0], [...soccer[1].slice(0, 7), 'Senior Night'], [...soccer[2].slice(0, 7), '']])
  t.ctx.syncSports()
  assert.deepEqual(t.rows().filter((r) => r.seniorNight).map((r) => r.date), ['2027-01-05'])
})

test('two games with the same opponent on one day keep their own scores', () => {
  const day = (a, b) => csv([g('Saturday, Sep 12, 2026', 'Varsity', 'Gunn', a, { time: '9:00 AM' }), g('Saturday, Sep 12, 2026', 'Varsity', 'Gunn', b, { time: '3:00 PM' })])
  const t = built({ [id('football')]: day('W 7-0', 'L 0-6') })
  t.pages[id('football')] = day('', '')
  t.ctx.syncSports()
  assert.equal(score(t, 'Football', '2026-09-12'), '7–0 0–6')
})

test('called-off games leave, and a result typed on the old date goes to the makeup game', () => {
  const t = built({ [id('football')]: csv([g('Thursday, Oct 22, 2026', 'JV', 'Saratoga', 'Rained out · Rescheduled to Wed 10/28 · L 0-7 (2-7)'), g('Wednesday, Oct 28, 2026', 'JV', 'Saratoga', 'Makeup of 10/22 rainout'), g('Friday, Nov 6, 2026', 'JV', 'Harbor', 'CANCELLED by Harbor')]) })
  assert.deepEqual(t.rows().filter((r) => r.sport === 'Football').map((r) => r.date + r.score), ['2026-10-280–7'])
})

test('a sheet that suddenly loses most of its games is not trusted for 2 days', () => {
  const many = Array.from({ length: 10 }, (_, i) => g(`Friday, Jan ${10 + i}, 2027`, 'Varsity', `School ${String.fromCharCode(65 + i)}`))
  const t = built({ [id('football')]: csv(many) })
  t.pages[id('football')] = csv(many.slice(0, 2))
  t.ctx.syncSports()
  assert.equal(t.rows().filter((r) => r.sport === 'Football').length, 10)
  assert.match(t.stamps()[2], /Football \(only 2 of 10 games\)/)
  t.clock.t += 49 * 3600e3; t.ctx.syncSports()
  assert.equal(t.rows().filter((r) => r.sport === 'Football').length, 2)
})

test('a new school year starts clean once the first new games are posted, not before', () => {
  const t = built()
  t.clock.t = Date.parse('2027-07-20T12:00:00-07:00'); t.ctx.syncSports()
  assert.equal(t.rows().length, 6)
  t.pages[id('football')] = csv([g('Friday, September 3, 2027', 'Varsity', 'Westmont')])
  t.ctx.syncSports()
  assert.deepEqual(t.rows().map((r) => r.date), ['2027-09-03'])
})

const six = (o = {}) => Array.from({ length: 6 }, (_, i) => g(o.date?.[i] || `Friday, Jan ${10 + i}, 2027`, o.level?.[i] || 'Varsity', `School ${'ABCDEF'[i]}`, o.notes?.[i] || ''))
const results = (list) => JSON.stringify({ programs: [{ sport: 'Football', results: list.map(([level, opponent, score, date = '2026-10-16']) => ({ date, level, opponent, score })) }] })
const fb = (t) => t.rows().filter((r) => r.sport === 'Football')

test('a score the feed corrects is corrected in the tab, by both runs', () => {
  for (const run of ['syncSports', 'syncScores']) {
    const t = built({ [id('football')]: csv([g('Friday, Oct 16, 2026', 'Varsity', 'Gunn')]), 'view=results': results([['Varsity', 'Gunn', 'W']]) })
    for (const want of ['3–1', '1–3']) { t.pages['view=results'] = results([['Varsity', 'Gunn', want]]); t.clock.t += 3600e3; t.ctx[run](); assert.equal(fb(t)[0].score, want) }
    t.pages['view=results'] = EMPTY; t.clock.t += 3600e3; t.ctx[run]()
    assert.equal(fb(t)[0].score, '1–3')
  }
})

test('two feed results for one opponent on one day are not guessed', () => {
  const t = built({ [id('football')]: csv([g('Friday, Oct 16, 2026', 'Varsity', 'Gunn', '', { time: '3:00 PM' }), g('Friday, Oct 16, 2026', 'Varsity', 'Gunn', '', { time: '5:00 PM' })]), 'view=results': results([['Varsity', 'Gunn', '7–0'], ['Varsity', 'Gunn', '0–6']]) })
  assert.deepEqual(fb(t).map((r) => r.score), ['', ''])
})

test('a y flag outlives a half loaded sheet or a TBA date, and leaves if the game stays gone', () => {
  const broken = { 'half loaded': six().slice(0, 3), 'date TBA': six({ date: { 3: 'TBA' } }) }
  for (const [name, rows] of Object.entries(broken)) {
    const t = built({ [id('football')]: csv(six()) })
    t.sheet.v[t.sheet.v.findIndex((r) => r[7] === 'School D')][0] = 'y'
    t.pages[id('football')] = csv(rows); t.ctx.syncSports()
    t.pages[id('football')] = csv(six()); t.ctx.syncSports()
    assert.deepEqual(fb(t).filter((r) => r.push).map((r) => r.opponent), ['School D'], name)
    t.pages[id('football')] = csv(rows); t.ctx.syncSports(); t.clock.t += 49 * 3600e3; t.ctx.syncSports()
    assert.equal(fb(t).filter((r) => r.push).length, 0, name)
  }
})

test('a flagged game the sheet cancels leaves at once', () => {
  const t = built({ [id('football')]: csv(six()) })
  t.sheet.v[t.sheet.v.findIndex((r) => r[7] === 'School D')][0] = 'y'
  t.pages[id('football')] = csv(six({ notes: { 3: 'Cancelled' } })); t.ctx.syncSports()
  assert.equal(fb(t).length, 5)
})

test('a renamed level keeps the flag and the score, with no second row', () => {
  const t = built({ [id('football')]: csv([g('Friday, Oct 16, 2026', 'Varsity', 'Gunn', 'W 7-0')]) })
  t.sheet.v[t.sheet.v.findIndex((r) => r[7] === 'Gunn')][0] = 'y'
  t.pages[id('football')] = csv([g('Friday, Oct 16, 2026', 'JV/Varsity', 'Gunn')]); t.ctx.syncSports()
  assert.deepEqual(fb(t).map((r) => [r.level, r.score, r.push]), [['JV/Varsity', '7–0', 'y']])
})

test('JV and Varsity never swap when one of them is dropped', () => {
  const t = built({ [id('football')]: csv([g('Friday, Oct 16, 2026', 'JV', 'Gunn', 'W 7-0'), g('Friday, Oct 16, 2026', 'Varsity', 'Gunn')]) })
  t.pages[id('football')] = csv([g('Friday, Oct 16, 2026', 'Varsity', 'Gunn')]); t.ctx.syncSports()
  assert.deepEqual(fb(t).map((r) => [r.level, r.score]).sort(), [['JV', '7–0'], ['Varsity', '']])
})

test('a senior night stays when the notes go blank, and follows the note when the game moves', () => {
  const t = built()
  t.pages[id('girls-soccer')] = csv(soccer.map((r) => [...r.slice(0, 7), ''])); t.ctx.syncSports()
  assert.deepEqual(t.rows().filter((r) => r.seniorNight).map((r) => r.date), ['2027-02-09'])
  t.pages[id('girls-soccer')] = csv([soccer[0], soccer[1], g('Wednesday, February 10, 2027', 'Varsity', 'Gunn', 'Senior Night')]); t.ctx.syncSports()
  assert.deepEqual(t.rows().filter((r) => r.seniorNight).map((r) => r.date), ['2027-02-10'])
})

test('in a tournament a new opponent never takes the score of the one it replaced', () => {
  const at9 = (list) => csv(list.map(([o, n]) => g('Saturday, Sep 12, 2026', 'Varsity', o, n, { time: '9:00 AM' })))
  const t = built({ [id('football')]: at9([['Harker', 'W 2-0'], ['Prospect', 'L 0-2'], ['Marina', 'W 1-0']]) })
  t.pages[id('football')] = at9([['Prospect', 'L 0-2'], ['Marina', 'W 1-0'], ['Gilroy', '']]); t.ctx.syncSports()
  assert.deepEqual(fb(t).map((r) => r.opponent + r.score).sort(), ['Gilroy', 'Harker2–0', 'Marina1–0', 'Prospect0–2'])
})

test('no second copy: a duplicate row is cleaned up, a blank feed level is the same game', () => {
  const twice = g('Friday, Oct 16, 2026', 'Varsity', 'Gunn', 'W 7-0')
  const t = built({ [id('football')]: csv([twice, twice]) })
  t.pages[id('football')] = csv([twice]); t.ctx.syncSports()
  assert.equal(fb(t).length, 1)
  Object.assign(t.pages, { [id('football')]: null, 'view=results': results([['', 'Gunn', '7–0']]) }); t.ctx.syncSports()
  assert.equal(fb(t).length, 1)
})

test('two games with one opponent on one day keep their scores when the feed has only one', () => {
  const day = (a, b) => csv([g('Friday, Oct 16, 2026', 'Varsity', 'Gunn', a, { time: '9:40 AM' }), g('Friday, Oct 16, 2026', 'Varsity', 'Gunn', b, { time: '2:50 PM' })])
  const t = built({ [id('football')]: day('W 7-0', 'L 0-6') })
  Object.assign(t.pages, { [id('football')]: day('', ''), 'view=results': results([['Varsity', 'Gunn', '7–0']]) })
  t.ctx.syncSports(); t.clock.t += 3600e3; t.ctx.syncScores()
  assert.deepEqual(fb(t).map((r) => r.score), ['7–0', '0–6'])
})

test('a score never moves to a rematch or to a school with a similar name', () => {
  for (const [was, now] of [[['Dec 22', 'Gunn'], ['Dec 24', 'Gunn']], [['Oct 16', 'Santa Clara'], ['Oct 16', 'Santa Teresa']], [['Oct 16', 'M-A'], ['Oct 16', 'MacDonald']], [['Oct 16', 'Los Gatos'], ['Oct 16', 'Los Altos']], [['Oct 16', 'Gunn'], ['Oct 16', 'Gunn Tournament']]]) {
    const t = built({ [id('football')]: csv([g(`${was[0]}, 2026`, 'Varsity', was[1], 'W 3-1')]) })
    t.pages[id('football')] = csv([g(`${now[0]}, 2026`, 'Varsity', now[1])]); t.ctx.syncSports()
    assert.deepEqual(fb(t).map((r) => r.opponent + r.score).sort(), [was[1] + '3–1', now[1]].sort(), was[1])
  }
  const { ctx } = load()
  for (const [a, b] of [['Live Oak', 'Live Oak (Morgan Hill)'], ['Saratgoa', 'Saratoga'], ['vs Gunn', 'Gunn HS'], ['Mt. View', 'Mountain View']]) assert.equal(ctx.alike_(a, b), true, a)
})

test('clearing the red undoes a hand-picked senior night', () => {
  const t = built(), i = t.sheet.v.findIndex((r) => r[2] === '2026-10-09') + 1
  t.sheet.getRange(i, 1, 1, 15).setBackground('#ff0000'); t.ctx.syncSports(); t.ctx.syncSports()
  assert.equal(find(t, 'Football', '2026-10-09')[0].seniorNight, 'YES')
  t.sheet.getRange(i, 1, 1, 15).setBackground('#ffffff'); t.ctx.syncSports()
  assert.equal(find(t, 'Football', '2026-10-09')[0].seniorNight, '')
})

test('a game pushed back a few hours stays', () => {
  const t = built({ [id('football')]: csv(six({ notes: { 3: 'Postponed to 5:30 PM' } })) })
  assert.equal(fb(t).length, 6)
})

test('a team renamed on the athletics site keeps its scores, once each', () => {
  const t = built()
  t.pages['fhs-schedule.js'] = directory([['football', 'Boys Football', 'fall'], ...TEAMS.slice(1)]); t.ctx.syncSports()
  assert.equal(fb(t).length, 0)
  assert.equal(t.rows().length, 6)
  assert.equal(score(t, 'Boys Football', '2026-10-09'), '35–7')
})

test('a sport new to the school is listed, and stays if the team list drops it', () => {
  const golf = ['girls-golf', 'Girls Golf', 'fall']
  const t = built({ 'fhs-schedule.js': directory([...TEAMS, golf]), [id('girls-golf')]: csv([g('Friday, Sep 11, 2026', 'Varsity', 'Gunn', 'W 198-210')]) })
  const u = load({ pages: pages(), tab: t.sheet.v, now: '2026-12-26T19:00:00-08:00' })
  u.ctx.syncSports()
  assert.equal(score(u, 'Girls Golf', '2026-09-11'), '198–210')
})

test('reading notes and dates', () => {
  const { ctx } = load(), s = (note, sport = 'Football', opp = 'Gunn') => ctx.scoreInNote_(note, sport, opp)
  assert.equal(s('L 0-2 (15-25, 23-25) (0-1)'), '0–2')
  assert.equal(s('L 20-6'), '6–20')
  assert.equal(s('W 198-210', 'Golf'), '198–210')
  assert.equal(s('T 7-7 (10-1-1)'), '7–7')
  assert.equal(s('Final: Fremont 5, Gunn 0'), '5–0')
  for (const note of ['Runs Dec 1-4', 'Moved from Tue 12/15', 'W 2-0, L 0-2', 'W 25-20, 25-18', 'Final: Gunn 5, Lynbrook 0', 'Bus leaves 3-4 PM']) assert.equal(s(note), '', note)
  for (const [raw, iso] of [['Thu, Oct 8, 2026', '2026-10-08'], ['1/5', '2027-01-05'], ['9/4/26', '2026-09-04'], ['Dates TBA', ''], ['', '']]) assert.equal(ctx.isoDate_(raw), iso, raw)
})
console.log(n, 'passed')
