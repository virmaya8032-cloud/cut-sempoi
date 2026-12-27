// Writes tests/qa/out/<label>-results.csv: one row per test and attempt (first try and retries kept apart).
const fs = require('node:fs');
const path = require('node:path');

const esc = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

class CsvReporter {
  constructor() { this.rows = []; }
  onTestEnd(test, result) {
    const att = result.attachments.find((a) => a.name === 'observation');
    let obs = {};
    try { obs = att?.body ? JSON.parse(att.body.toString()) : {}; } catch { /* keep empty */ }
    const title = test.title;
    const id = obs.id || (title.match(/^(CS\d+|[A-Z]+-\d+)/) || [])[1] || title;
    const status = { passed: 'PASS', failed: 'FAIL', timedOut: 'FAIL', skipped: 'SKIPPED', interrupted: 'BLOCKED' }[result.status] || result.status;
    const evidence = result.attachments.filter((a) => a.path).map((a) => path.relative(process.cwd(), a.path)).join(' ');
    this.rows.push({
      ID: id, Browser: test.parent.project()?.name ?? '', Viewport: obs.size ?? '', Target: obs.target ?? title,
      Expected: obs.expected ?? '', Observed: obs.observed ?? '', DurationMs: result.duration, Attempt: result.retry + 1,
      Status: status, Error: (result.error?.message || '').split('\n')[0].replace(/\u001b\[[0-9;]*m/g, '').slice(0, 200), Evidence: evidence,
    });
  }
  onEnd() {
    const label = process.env.QA_LABEL || 'run';
    const dir = path.join(process.cwd(), 'tests/qa/out');
    fs.mkdirSync(dir, { recursive: true });
    const cols = ['ID', 'Browser', 'Viewport', 'Target', 'Expected', 'Observed', 'DurationMs', 'Attempt', 'Status', 'Error', 'Evidence'];
    this.rows.sort((a, b) => (a.ID > b.ID ? 1 : a.ID < b.ID ? -1 : a.Attempt - b.Attempt));
    fs.writeFileSync(path.join(dir, `${label}-results.csv`), [cols.join(','), ...this.rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n') + '\n');
    const count = (s) => this.rows.filter((r) => r.Status === s && r.Attempt === 1).length;
    console.log(`\n[csv] ${label}: PASS ${count('PASS')} · FAIL ${count('FAIL')} · BLOCKED ${count('BLOCKED')} · SKIPPED ${count('SKIPPED')} (first attempts) → tests/qa/out/${label}-results.csv`);
  }
}
module.exports = CsvReporter;
