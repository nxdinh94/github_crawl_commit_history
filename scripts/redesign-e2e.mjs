/** Run only against the isolated database and server documented in output/design/README.md. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import Database from 'better-sqlite3';

const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3100';
const databasePath = process.env.E2E_DATABASE_PATH;
assert(databasePath && path.basename(databasePath).startsWith('commit-watch-') && !path.resolve(databasePath).startsWith(path.resolve('data')),
  'Use a separate commit-watch-*.sqlite database outside data/; never use workspace data.');
assert(['127.0.0.1', 'localhost'].includes(new URL(baseURL).hostname), 'E2E must target a local test server.');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const output = path.resolve('output/verification');
await fs.rm(output, { recursive: true, force: true });
await fs.mkdir(output, { recursive: true });
const db = new Database(databasePath);
db.pragma('busy_timeout = 5000');
const tables = ['contributor_summaries', 'repository_runs', 'crawl_runs', 'roster_members', 'repositories', 'settings'];
const reset = () => db.transaction(() => { for (const table of tables) db.prepare(`DELETE FROM ${table}`).run(); })();
const passed = [];
const check = (name) => { passed.push(name); console.log(`PASS ${name}`); };
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
const nav = (name) => page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: new RegExp(`^${name}`) });
const visible = async (locator) => { await locator.waitFor({ state: 'visible' }); };
const heading = (name) => page.getByRole('heading', { level: 1, name, exact: true });
const ready = async () => { await page.getByText('Workspace connected', { exact: true }).waitFor({ state: 'attached' }); await page.waitForLoadState('networkidle'); };
const toast = (text) => page.locator('[data-sonner-toast]').filter({ hasText: text });
const screenshot = async (name) => { await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: `${output}/${name}.png`, fullPage: true }); };
const noOverflow = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `Page must not overflow horizontally at ${page.url()} (${page.viewportSize().width}px).`);
const students = page.locator('#students');

try {
  // 1. Empty workspace → guided setup
  reset();
  await page.goto(baseURL);
  await ready();
  await visible(heading('Welcome to Commit Watch'));
  await visible(page.getByText('0 of 3 steps complete'));
  await screenshot('empty-desktop');
  await page.getByRole('link', { name: 'Add repositories' }).click();
  await visible(heading('Repositories'));
  const urls = page.getByRole('textbox', { name: 'GitHub repository URLs' });
  await urls.fill('https://example.com/not-github');
  await visible(page.getByText('not a repo URL'));
  assert.equal(await page.getByRole('button', { name: 'Fix 1 invalid line' }).isDisabled(), true);
  await urls.fill('class/web-shop\nhttps://github.com/class/api-server');
  await visible(page.getByRole('button', { name: 'Add 2 repositories' }));
  await urls.fill('');
  check('Empty workspace shows a setup checklist; repository input validates live before submit');

  // 2. Seed a realistic report directly in the isolated database
  const names = ['minh-nguyen', 'linh-tran', 'alex-chen', 'sara-le', 'james-wu', 'mai-pham', 'daniel-kim', 'tuan-vo', 'emma-do', 'noah-lee', 'lily-ho', 'lucas-ngo'];
  db.transaction(() => {
    db.prepare('INSERT INTO settings (id, timezone, shallow_threshold) VALUES (1, ?, ?)').run('Asia/Bangkok', 20);
    db.prepare('INSERT INTO repositories (id,url,owner,name,owner_email,owner_email_fetched_at) VALUES (?,?,?,?,?,?)').run('class-web-shop', 'https://github.com/class/web-shop', 'class', 'web-shop', 'class@example.test', new Date().toISOString());
    db.prepare('INSERT INTO repositories (id,url,owner,name,owner_email,owner_email_fetched_at) VALUES (?,?,?,?,?,?)').run('class-api', 'https://github.com/class/api', 'class', 'api', 'class@example.test', new Date().toISOString());
    db.prepare('INSERT INTO crawl_runs (id,week_start,week_end,status,completed_at) VALUES (?,?,?,?,?)').run('e2e-run', '2026-10-26', '2026-11-01', 'completed', new Date().toISOString());
    db.prepare('INSERT INTO repository_runs (id,crawl_run_id,repository_id,owner,name,status,commit_count) VALUES (?,?,?,?,?,?,?)').run('e2e-repo-run', 'e2e-run', 'class-web-shop', 'class', 'web-shop', 'completed', 65);
    names.forEach((username, i) => {
      if (i < 11) db.prepare('INSERT INTO roster_members (id,github_username) VALUES (?,?)').run(`member-${username}`, username);
      const status = i === 0 ? 'no_commit' : i === 1 ? 'shallow' : i === 2 ? 'unavailable' : 'ok';
      const commits = i === 0 ? 0 : i + 2;
      db.prepare('INSERT INTO contributor_summaries (id,crawl_run_id,github_username,commit_count,latest_commit_at,additions,deletions,changed_files,repositories_json,status) VALUES (?,?,?,?,?,?,?,?,?,?)').run(`e2e-${i}`, 'e2e-run', username, commits, commits ? '2026-10-30T09:42:00Z' : null, i === 2 ? null : i * 30, i === 2 ? null : i * 4, i === 2 ? null : i * 2, JSON.stringify(commits ? [{ repositoryId: 'class-web-shop', owner: 'class', name: 'web-shop', commitCount: commits }] : []), status);
    });
  })();

  // 3. Overview
  await page.goto(baseURL);
  await ready();
  await visible(heading('Weekly overview'));
  await visible(page.getByText('3 students need a follow-up this week.'));
  await visible(page.getByText("1 repository isn't in this report"));
  await visible(page.getByText('1–10 of 12', { exact: true }));
  await screenshot('overview-desktop');
  // Default sort puts follow-ups first
  assert.equal(await students.locator('tbody tr').first().getByRole('button').innerText(), 'minh-nguyen');
  await page.getByRole('button', { name: 'Next page' }).click();
  await visible(page.getByText('11–12 of 12', { exact: true }));
  await students.getByRole('button', { name: /^Follow-up/ }).click();
  await visible(students.getByText('3 students', { exact: true }));
  assert.equal(await students.locator('tbody tr').count(), 3);
  await students.getByRole('button', { name: /^All/ }).click();
  const search = page.getByRole('searchbox', { name: 'Search students or repositories' });
  await search.fill('ALEX-CHEN');
  await visible(students.getByText('1 student', { exact: true }));
  await students.getByRole('button', { name: 'alex-chen' }).click();
  const sheet = page.getByRole('dialog');
  await visible(sheet.getByRole('heading', { name: 'alex-chen' }));
  await visible(sheet.getByText('Stats unavailable'));
  await screenshot('student-sheet-desktop');
  await page.keyboard.press('Escape');
  await search.fill('no-such-student');
  await visible(page.getByText('No students match'));
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await search.fill('web-shop');
  await visible(students.getByText('1–10 of 11', { exact: true }));
  await search.fill('');
  await students.getByRole('button', { name: 'Commits' }).click();
  assert.equal(await students.locator('thead th[aria-sort]').getAttribute('aria-sort'), 'descending');
  assert.equal(await students.locator('tbody tr').first().getByRole('button').innerText(), 'lucas-ngo');
  check('Overview: summary, stale-repo callout, urgency sort, paging, filters, search, sortable columns, student sheet');

  // Follow-up queue opens the same detail sheet
  await page.locator('section', { hasText: 'Follow-up queue' }).getByRole('button', { name: /minh-nguyen/ }).click();
  await visible(page.getByRole('dialog').getByText('No commits found in any monitored repository this week.'));
  await page.keyboard.press('Escape');
  check('Follow-up queue opens student details');

  // 4. Settings
  await nav('Settings').click();
  await visible(heading('Settings'));
  await page.getByLabel('Timezone', { exact: true }).selectOption('UTC');
  await page.getByLabel('Contribution threshold', { exact: true }).fill('35');
  await page.getByLabel('Send alerts to', { exact: true }).fill('not-an-email');
  await visible(page.getByText('Enter a valid email address.'));
  await page.getByLabel('Send alerts to', { exact: true }).fill('teacher@example.test');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await visible(toast('Settings saved'));
  await page.reload();
  await ready();
  await visible(heading('Settings'));
  assert.equal(await page.getByLabel('Timezone', { exact: true }).inputValue(), 'UTC');
  assert.equal(await page.getByLabel('Contribution threshold', { exact: true }).inputValue(), '35');
  await screenshot('settings-desktop');
  check('Settings validate inline, save through the API, and persist across reload');

  // 5. Students / roster
  await nav('Students').click();
  await visible(heading('Students'));
  await visible(page.getByText('Committers not on the roster'));
  await page.getByRole('button', { name: 'Add lucas-ngo to roster' }).click();
  await visible(toast('Added 1 student to the roster'));
  await visible(page.getByRole('heading', { name: '12 students', exact: true }));
  const roster = page.getByRole('textbox', { name: 'GitHub usernames', exact: true });
  await roster.fill([...names, '@new-student', 'https://github.com/url-student'].join('\n'));
  await visible(page.getByText('+2 new'));
  await page.getByRole('button', { name: /^Save roster/ }).click();
  await visible(toast('Roster saved'));
  await page.reload();
  await ready();
  await visible(page.getByRole('heading', { name: '14 students', exact: true }));
  await visible(page.getByText('url-student', { exact: true }).first());
  await screenshot('students-desktop');
  check('Roster: one-click add of unknown committers, @handles/URLs normalised, diff preview, persists');

  // 6. Reports
  await nav('Reports').click();
  await visible(heading('Reports'));
  await page.getByRole('link', { name: /26 Oct/ }).click();
  await visible(page.getByRole('link', { name: 'All reports' }));
  await visible(page.getByText('Completed', { exact: true }));
  await students.getByRole('button', { name: /^Follow-up/ }).click();
  await visible(page.getByText('3 students', { exact: true }));
  await screenshot('report-detail-desktop');
  await page.getByRole('link', { name: 'All reports' }).click();
  await visible(heading('Reports'));
  check('Saved report opens on its own URL, filters, and returns to the list');

  // 7. Repositories + detail (GitHub reads mocked at the browser boundary)
  await nav('Repositories').click();
  await visible(heading('Repositories'));
  await screenshot('repositories-desktop');
  await page.getByRole('button', { name: 'Remove class/api' }).click();
  await visible(page.getByRole('alertdialog').getByText('Stop monitoring class/api?'));
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
  await visible(page.getByRole('button', { name: 'Remove class/api' }));
  const commit = { sha: 'abc1234test', githubUsername: 'alex-chen', authorName: 'Alex Chen', authorAvatarUrl: null, date: '2026-10-30T09:42:00Z', message: 'Improve repository activity view\n\nAlso tidies the layout.', htmlUrl: 'https://github.com/class/web-shop/commit/abc1234test' };
  const ranges = [];
  await page.route('**/api/repositories/class-web-shop/activity*', async (route) => {
    const url = new URL(route.request().url());
    ranges.push(url.search);
    await route.fulfill({ json: { repository: { id: 'class-web-shop', owner: 'class', name: 'web-shop', url: 'https://github.com/class/web-shop' }, startDate: url.searchParams.get('start') || '2026-10-01', endDate: url.searchParams.get('end') || '2026-11-01', commits: [commit], weeklyConsistency: [{ startDate: '2026-10-26', endDate: '2026-11-01', commitCount: 1 }] } });
  });
  await page.route('**/api/repositories/class-web-shop/commits/*', (route) => route.fulfill({ json: { commit: { ...commit, additions: 7, deletions: 2, changedFiles: 1, files: [{ filename: 'app/page.tsx', status: 'modified', additions: 7, deletions: 2, patch: '@@ -1 +1 @@\n-old\n+new' }] } } }));
  await page.getByRole('link', { name: /web-shop/ }).first().click();
  await visible(heading('web-shop'));
  await page.getByRole('button', { name: /Improve repository activity view/ }).click();
  await visible(page.locator('.diff .d-add').filter({ hasText: '+new' }));
  await visible(page.getByText('Also tidies the layout.'));
  await page.getByRole('button', { name: '8w' }).click();
  await visible(page.getByRole('button', { name: '8w', pressed: true }));
  await page.getByLabel('From', { exact: true }).fill('2026-10-05');
  await page.getByLabel('to', { exact: true }).fill('2026-10-31');
  await page.getByRole('button', { name: 'Apply' }).click();
  await visible(page.getByRole('button', { name: /Improve repository activity view/ }));
  assert(ranges.some((query) => query.includes('start=2026-10-05') && query.includes('end=2026-10-31')));
  await page.locator('button[aria-pressed]', { hasText: 'alex-chen' }).click();
  await visible(page.getByRole('heading', { name: '1 commit by alex-chen' }));
  await screenshot('repository-detail-desktop');
  await page.getByRole('link', { name: 'Repositories', exact: true }).first().click();
  await visible(heading('Repositories'));
  check('Repository removal confirms first; detail expands colored diffs, presets and custom ranges, author filter');

  // 8. Crawl + refresh error recovery
  await nav('Overview').click();
  await visible(heading('Weekly overview'));
  await page.route('**/api/jobs/run', (route) => route.fulfill({ json: { ok: true } }));
  await page.getByRole('banner').getByRole('button', { name: 'Run crawl', exact: true }).click();
  await visible(toast('Weekly report updated'));
  await page.route('**/api/roster', (route) => route.fulfill({ status: 503, json: { error: 'Roster temporarily unavailable. Refresh to try again.' } }), { times: 1 });
  await page.getByRole('button', { name: 'Reload workspace data' }).click();
  await visible(toast('Roster temporarily unavailable'));
  await page.getByRole('button', { name: 'Reload workspace data' }).click();
  await visible(page.getByText('1–10 of 12', { exact: true }));
  check('Run crawl reports progress via toast (job mocked); refresh failure is visible and recoverable');

  // 9. Legacy hash links still work
  await page.goto(`${baseURL}/#roster`);
  await page.waitForURL(`${baseURL}/students`);
  await visible(heading('Students'));
  check('Legacy /#hash bookmarks redirect to the new routes');

  // 10. Responsive + dark mode
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [route, title] of [['/', 'Weekly overview'], ['/students', 'Students'], ['/repositories', 'Repositories'], ['/reports', 'Reports'], ['/settings', 'Settings']]) {
      await page.goto(`${baseURL}${route}`);
      await ready();
      await visible(heading(title));
      await noOverflow();
      if (width === 390) await screenshot(`${title.toLowerCase().replace(/\s+/g, '-')}-mobile`);
    }
  }
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(baseURL);
  await ready();
  await nav('Repositories').click();
  await visible(heading('Repositories'));
  await nav('Overview').click();
  await visible(heading('Weekly overview'));
  await page.getByRole('button', { name: 'minh-nguyen' }).first().click();
  await visible(page.getByRole('dialog').getByRole('heading', { name: 'minh-nguyen' }));
  await screenshot('student-sheet-mobile');
  await page.keyboard.press('Escape');
  check('All five views fit 390px, 768px and 1440px; mobile tab bar navigates; student sheet works on mobile');

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${baseURL}/settings`);
  await ready();
  await page.getByRole('radio', { name: 'Dark theme' }).first().click();
  assert(await page.evaluate(() => document.documentElement.classList.contains('dark')));
  await page.goto(baseURL);
  await ready();
  assert(await page.evaluate(() => document.documentElement.classList.contains('dark')), 'Theme choice must persist across navigation.');
  await screenshot('overview-dark');
  check('Dark theme applies and persists');

  assert.deepEqual(errors, []);
  check('No uncaught browser errors');
  await fs.writeFile(`${output}/report.json`, JSON.stringify({ status: 'passed', baseURL, checks: passed, externalBoundaries: ['GitHub activity and commit API reads mocked at browser boundary', 'Crawl job mocked; no GitHub crawl or email is sent'], screenshots: (await fs.readdir(output)).filter((file) => file.endsWith('.png')) }, null, 2));
} catch (error) {
  await screenshot('failure').catch(() => {});
  await fs.writeFile(`${output}/report.json`, JSON.stringify({ status: 'failed', checks: passed, error: error.stack, browserErrors: errors }, null, 2));
  throw error;
} finally {
  await context.tracing.stop({ path: `${output}/browser-trace.zip` });
  await browser.close();
  db.close();
}
