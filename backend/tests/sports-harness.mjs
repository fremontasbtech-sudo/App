// Runs SportsSync.gs in node with stand-ins for the Google services it uses. No network, no real sheet.
import fs from 'node:fs'
import vm from 'node:vm'

const SCRIPT = new URL('../SportsSync.gs', import.meta.url)

export function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++ } else q = false } else cur += c }
    else if (c === '"') q = true
    else if (c === ',') { row.push(cur); cur = '' }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = '' }
    else if (c !== '\r') cur += c
  }
  if (cur || row.length) { row.push(cur); rows.push(row) }
  return rows
}

class Sheet {
  constructor(values = [], colors = {}) { this.v = values.map((r) => [...r]); this.bg = {}; this.merged = new Set(); this.writes = 0; this.failAfter = Infinity; this.wasEmpty = false; Object.assign(this.bg, colors) }
  getLastRow() { let n = this.v.length; while (n && !(this.v[n - 1] || []).some((x) => x !== '' && x != null)) n--; return n }
  getLastColumn() { return Math.max(1, ...this.v.map((r) => r.length)) }
  getMaxRows() { return Math.max(1000, this.v.length) }
  getBandings() { return [] }
  insertRowsAfter() {} setFrozenRows() {} setRowHeight() {} setRowHeights() {} setColumnWidth() {} autoResizeColumns() {}
  getRange(r, c, h = 1, w = 1) {
    const sh = this
    const style = () => api
    const api = {
      getDisplayValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => String((sh.v[r - 1 + i] || [])[c - 1 + j] ?? ''))),
      getBackgrounds: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => sh.bg[`${r + i},${c + j}`] || '#ffffff')),
      setValues(vals) {
        if (++sh.writes > sh.failAfter) throw new Error('Service error: Spreadsheets')
        if (vals.length !== h || vals.some((x) => x.length !== w)) throw new Error('size mismatch')
        vals.forEach((x, i) => { const row = (sh.v[r - 1 + i] = sh.v[r - 1 + i] || []); x.forEach((y, j) => { while (row.length < c + j) row.push(''); if (!(sh.merged.has(r + i) && c + j > 1 && c + j <= 15)) row[c - 1 + j] = y }) })
        if (!sh.getLastRow()) sh.wasEmpty = true
        return api
      },
      setValue(x) { const row = (sh.v[r - 1] = sh.v[r - 1] || []); while (row.length < c) row.push(''); row[c - 1] = x; return api },
      setBackground(x) { for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) sh.bg[`${r + i},${c + j}`] = x.toLowerCase(); return api },
      breakApart() { for (let i = 0; i < h; i++) sh.merged.delete(r + i); return api },
      merge() { sh.merged.add(r); return api },
      setNumberFormat: style, setFontColor: style, setFontWeight: style, setFontSize: style, setHorizontalAlignment: style, setVerticalAlignment: style, setNote: style,
    }
    return api
  }
}

// pages: url text by a piece of its address (a sheet ID, "view=results", "fhs-schedule.js"). Missing = HTTP 500.
export function load({ now = '2026-12-26T19:30:00-08:00', tab = [], colors, pages = {}, props = {} } = {}) {
  const sheet = new Sheet(tab, colors), clock = { t: new Date(now).getTime() }, fetched = []
  class FakeDate extends Date { constructor(...a) { a.length ? super(...a) : super(clock.t) } static now() { return clock.t } }
  const respond = (url) => {
    fetched.push(url)
    const hit = Object.keys(pages).find((k) => url.includes(k)), text = hit === undefined ? null : pages[hit]
    return { getResponseCode: () => (text == null ? 500 : 200), getContentText: () => text ?? 'error' }
  }
  const p = (d, o) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', ...o }).format(d)
  const ctx = vm.createContext({
    Date: FakeDate, JSON, Math, Object, String, RegExp, Error, encodeURIComponent, console,
    Utilities: { sleep() {}, parseCsv, formatDate: (d, _z, f) => (f === 'H' ? String(+p(d, { hour: 'numeric', hourCycle: 'h23' })) : p(d, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })) },
    UrlFetchApp: { fetch: respond, fetchAll: (list) => list.map((x) => respond(x.url)) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v }, deleteProperty: (k) => { delete props[k] } }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => null, openById: () => ({ getSheetByName: () => sheet }) },
    ScriptApp: {},
  })
  vm.runInContext(fs.readFileSync(SCRIPT, 'utf8'), ctx)
  const rows = () => { const h = sheet.v[0] || []; return sheet.v.slice(1).filter((r) => /^\d{4}-/.test(r[2] || '')).map((r) => Object.fromEntries(h.slice(0, 15).map((k, i) => [k, r[i] ?? '']))) }
  return { ctx, sheet, pages, props, clock, fetched, rows, stamps: () => [0, 1, 2].map((i) => (sheet.v[i] || [])[16] || '') }
}
