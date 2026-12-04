# Commit Watch redesign (v2)

v2 rebuilds the app end to end. It is now a multi-route workspace with light and dark themes. Each change fixes a UX problem found in the v1 audit.

| v1 problem | v2 change |
| --- | --- |
| Everything in one page behind `/#hash` views; no deep links or back button | Real routes: `/`, `/students`, `/repositories`, `/repositories/[id]`, `/reports`, `/reports/[weekStart]`, `/settings`. Old `/#roster`-style links redirect. |
| 10–11px text throughout | 14px body, 12px minimum for metadata, 26–30px page titles |
| "0 students · 1 on track" summary was contradictory; no sign that newly added repos were missing from the report | Four labelled key numbers with explanations. A callout lists repos missing from the latest report and offers a crawl. A second callout appears when there is no roster. |
| First run was a blank table | A three-step setup checklist (repositories → roster → first crawl) |
| Mobile table scrolled sideways and hid status | Rows turn into cards on mobile, with a bottom tab bar and no horizontal overflow at 390px |
| Row expansion showed four numbers | A student drawer shows status explanation, threshold progress, +/− lines, and per-repo commits linking to repo detail |
| Contacts duplicated on the overview | Owner contact and "Remind owner" now live in the Repositories list, with column headers |
| `window.confirm` for removal; inline banners for every action | A confirm dialog for removal, and toasts for crawl progress, saves, and errors |
| Unsorted table | Sortable columns. The default sort puts the most urgent cases first (No commits → Below threshold → Unavailable → On track). |
| Repository URLs only validated after submit | A live preview marks each line valid, duplicate, or invalid. `owner/name` shorthand works. |
| Roster editor gave no feedback | A live "+N new / −N removed" diff, @handles and profile URLs accepted, and one-click "add" for committers not on the roster |
| Repo detail: plain diff, single date range | 4/8/12/26-week presets, commits grouped by day, author filter, diffs with colored +/− lines, copyable SHA |
| Hidden `notificationsEnabled` setting; UTC impossible to select | Alert toggle, inline email validation, a sticky save bar for unsaved changes, and an Appearance (theme) setting |

## Design system

Tokens live in `app/globals.css`. Each one has a dark-mode value under `.dark`. next-themes handles theming and defaults to the system theme.

- Neutral paper canvas, white surfaces, one indigo accent (`--accent`) for actions and selection.
- Four status hues (`ok`, `warn`, `alert`, `neutral`). Each always appears with a text label.
- Public Sans (self-hosted, OFL) for UI; monospace only for SHAs, paths, and diffs.
- Shared primitives are in `components/workspace/ui.tsx` (Panel, Pill, StatusBadge, Avatar, Callout, EmptyState, skeletons). The shell, data provider, and contributor table are in `components/workspace/`.

## Verification

`scripts/redesign-e2e.mjs` runs the full journey against a real production server and a separate SQLite database. Settings and roster saves use the real API. GitHub activity/commit reads and the crawl job are mocked at the browser boundary, so no GitHub crawl or email happens.

```bash
npx next build
DATABASE_PATH=/path/to/commit-watch-e2e.sqlite node --import tsx scripts/migrate.ts
DATABASE_PATH=/path/to/commit-watch-e2e.sqlite npx next start --hostname 127.0.0.1 --port 3100

E2E_DATABASE_PATH=/path/to/commit-watch-e2e.sqlite \
PLAYWRIGHT_MODULE=/path/to/node_modules/playwright/index.mjs \
CHROMIUM_PATH=/usr/bin/chromium \
node scripts/redesign-e2e.mjs
```

The script resets the database you give it. It refuses unless the file is named `commit-watch-*` and sits outside `data/`. Screenshots, `report.json`, and a Playwright trace are written to `output/verification/`.
