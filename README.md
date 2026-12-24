# CSI2000 Hybrid Strategy Dashboard

Website: https://quant002.gofintech.cn/

Vercel serves the static dashboard from the `docs/` output directory.

Public static website snapshot for CSI2000 hybrid strategy follow-up.

This repository intentionally contains only the sanitized published page. The
research notebook, Python reproduction script, model implementation, Tushare
cache, and backtest detail files are kept out of the public repository.

Published content:

- `docs/index.html`
- `docs/dashboard.css`, `docs/dashboard.js`, and `docs/kline.js`
- `docs/data/dashboard.json`
- `docs/intraday.js`
- `docs/data/intraday.json`
- `docs/favicon.svg`
- `vercel.json`

The page is data-driven. Future public updates should regenerate and replace the
sanitized `docs/data/dashboard.json` snapshot and push the site again; no raw
research cache or notebook is required in the public repository.

## Deployment and Update Path

This repository is published through Vercel only. GitHub Pages is intentionally
disabled and should not be re-enabled.

Vercel configuration:

- Branch: `main`
- Framework preset: Other / static
- Build command: none
- Output directory: `docs`
- Config file: `vercel.json`

Update workflow:

1. Regenerate the sanitized dashboard payload locally with the private
   entry-close daily publisher:
   `.venv/bin/python scripts/build_entry_close_dashboard.py`
   The daily updater uses this same entry point. The legacy reproduction script
   is retained for research and is no longer the public snapshot generator.
2. Replace `docs/data/dashboard.json` and `docs/data/intraday.json`, unless the public page layout itself
   needs a deliberate update in `docs/index.html` or `docs/intraday.js`.
3. Run `git status --ignored -sb` before committing. The local research paths
   `data/`, `outputs/`, `scripts/`, `requirements.txt`, and
   `strategy_dashboard.html` must remain ignored and uncommitted.
4. Commit and push to `main`; Vercel will redeploy automatically from `docs/`.

Do not add a root `index.html`, `.nojekyll`, GitHub Pages settings, raw cache
files, notebooks, model scripts, holdings, signal details, or backtest details
to this public repository.

The **entry-close, all-holiday-gap** backtest advances with each verified
market close. The index series starts on 2018-06-01 and the 159531 ETF
series starts on 2023-09-22. The daily calculation checks the original
2026-09-22 archive for historical consistency. Both instruments include idle
trading days. The index retains the corrected signal-availability and
position-handoff logic. Daily and monthly NAV, metrics, component rows
and completed index trades use the same closing date.

The overview switches between the ETF and index. Daily NAV can be
downloaded as CSV. The trade review shows simulated index prices only.
The snapshot date and the closing date are displayed separately. Historical
open/close fills are assumed. Actual after-close execution remains unverified.

## Conditional intraday observations

After the Shanghai 21:00 update, the private publisher prepares the next
exchange session's observation plan. Candidate sessions include holiday-gap
entries/exits, scheduled main-strategy trades, and days on which the frozen
trend conditions can admit a new main signal. The public page shows the plan.

On an armed date, the Mac runner collects a first snapshot around **14:50
Asia/Shanghai**, then refreshes about every three minutes before 15:00.
Eastmoney is the primary source, Tencent is a partial fallback, and CSI's
official intraday feed backs up the CSI 2000 index. Quotes require valid source
timestamps and matching previous closes. Missing or stale essential inputs
produce a waiting state. An unavailable or incomplete overseas close also
blocks decisions when the main-strategy state depends on it.

The observation panel separates the main strategy's new signal from gap-leg
arrangements. Each card explains its result and execution constraints. Main
signal explanations distinguish failed conditions, occupied dates, and missing
or pending overseas inputs. Gap exit dates are explicitly conditional on an
actual position. Archived snapshots remain labeled with their observation date;
the last formal gap signal is a separate historical reference, not a combined
trade instruction.

The panel also shows provisional decisions, price boundaries,
changes relative to the previous close and the snapshot, and the decisions
below/at/above each boundary. These are conditional scenarios with other inputs
held fixed. Main-strategy priority and two-session cooldown still apply; actual
positions and fills are not tracked. Snapshots expire at 15:00 and remain visible
as history. The nightly update compares the raw gap estimate with the official
gap signal when the closing data arrives.

Local entry points (private and ignored):

```bash
.venv/bin/python scripts/intraday_update.py --check
.venv/bin/python scripts/intraday_update.py --no-push
.venv/bin/python scripts/intraday_update.py --install-agent
```

The installed LaunchAgent is `com.gofintech.csi2000-intraday`. It checks the
Shanghai clock once a minute without requesting quotes outside an armed
window, independently of the Mac's local timezone and DST. The Mac must remain
awake, online and logged in. Private plans, fitted parameters, logs and snapshot
archives stay under `.runtime/intraday/`; only sanitized public observations
are published. Intraday data never changes daily bars or the closing-price backtest.

## Local shared market store

The Mac research scripts now read and update market files in
`../stock_data/market/csi2000/` through `scripts/market_storage.py`.
The shared provider client lives in `../stock_data/stockdata/client.py`.
Project-local market caches and automatic BigFall/Windows fallback paths have
been removed. See the local `MACOS_SETUP.md` for update commands.

Important research records are versioned in a separate local Git repository at
`research/`, without a remote. Its results, frozen inputs, reproduction code, and
verification receipts remain excluded from this public repository.
