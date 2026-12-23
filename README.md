# Resend dashboard

Email performance for our Resend account: the last 30 days, every broadcast, addresses to check, audiences and sending domains.

**Live page:** https://claude.ai/artifact/YQ82Yf3firFj3Umv7NjsuB (private to its owner until shared)

## What's here

| Path | What it is |
| --- | --- |
| `page/index.html` | The dashboard page: markup, styles and scripts |
| `scripts/refresh.py` | Pulls the numbers from Resend and writes them as CSV files |

The numbers themselves are not in this repo, because they include people's email addresses. `data/` is ignored.

## How it runs

The page runs inside Claude, as a dashboard artifact. Claude supplies `d3` and `dash`, which hands the page its data, so opening `page/index.html` directly in a browser shows an empty page. The fonts and logos (`/_blob/…`) are files attached to the artifact, copied from our design system.

This repo is a copy of the page. Pushing here does not change the live dashboard, and words edited on the live page do not come back here by themselves.

## Refreshing the numbers

```sh
python3 scripts/refresh.py data
```

This makes read-only requests to Resend and writes six files: `summary`, `daily`, `broadcasts`, `problems`, `audiences` and `domains`. Each one is then uploaded to the dashboard under the same name.

The script needs Python 3.11 or later and `curl`. It sends no API key of its own: in Claude's cloud environment the key is added to requests to `api.resend.com` outside the script. Anywhere else, the script would need to be changed to send one. Never commit a key.

## Good to know

- Opens and clicks are tracked on `events.ortizandco.com` from December 23, 2026 at 2:14 PM New York time. Earlier broadcasts show "Not tracked". That start time is `TRACKING_SINCE` in `scripts/refresh.py`.
- Resend's account-wide numbers go back about 30 days. Broadcast results go back further because they are looked up one by one.
- Colors, type and spacing are copied from the O&C. Design System into the page's CSS. When the design system changes, update the values at the top of `page/index.html`.
