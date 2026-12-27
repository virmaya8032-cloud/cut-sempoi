// Playwright config for the QA suites (tests/qa). Runs against a local production preview only.
// One run of the 100-case matrix:  npm run qa
const { defineConfig } = require('@playwright/test');
const fs = require('node:fs');

const PORT = 4173;
process.env.CUT_URL = process.env.CUT_URL || `http://localhost:${PORT}`;
const browsersPath = process.env.PLAYWRIGHT_BROWSERS_PATH || '';
const has = (prefix) => { try { return fs.readdirSync(browsersPath).some((d) => d.startsWith(prefix)); } catch { return false; } };

const projects = [{ name: 'chromium', use: { browserName: 'chromium' } }];
// Firefox / WebKit only when their browsers are installed on this machine (reported as BLOCKED otherwise).
if (has('firefox')) projects.push({ name: 'firefox', use: { browserName: 'firefox' } });
if (has('webkit')) projects.push({ name: 'webkit', use: { browserName: 'webkit' } });

module.exports = defineConfig({
  testDir: 'tests/qa',
  testMatch: /.*\.spec\.cjs$/,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: 5,
  retries: 0,
  outputDir: 'tests/qa/out/artifacts',
  globalSetup: './tests/qa/global-setup.cjs',
  reporter: [['list'], ['./tests/qa/csv-reporter.cjs'], ['html', { outputFolder: 'tests/qa/out/html', open: 'never' }]],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure', video: 'off' },
  projects,
  webServer: { command: `npx vite preview --port ${PORT} --strictPort`, url: process.env.CUT_URL, reuseExistingServer: true, timeout: 60_000 },
});
