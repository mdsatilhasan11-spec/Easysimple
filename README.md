# Expense Tracker 2026

This is a small web app inspired by the structure of `/Users/mr.toast/Downloads/Expenses 2026.xlsx`.

## What it does

- Tracks monthly expense entries in a spreadsheet-style table
- Collects `product/service`, `amount`, `payment type`, and an optional note
- Keeps visible monthly totals for total spent and payment breakdown
- Lets the user set a fixed daily reminder time
- Opens a reminder dialog each day while the app is open
- Stores everything in browser `localStorage`
- Exports the current month to CSV
- Includes a simple loans tracker based on the workbook's `Loans 26` sheet
- Can also be installed on Android as a PWA
- Works offline after the first successful load

## Run it

Because it is plain HTML, CSS, and JavaScript, you can run it locally as a web app:

```bash
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000).

You can also double-click [start-web-app.command](/Users/mr.toast/Documents/codex/start-web-app.command) on your Mac to start it quickly.

## Install on Android

1. Put this project on any web host or run it from a computer on the same network.
2. Open the app in Chrome on your Android phone.
3. Tap `Install app` in the page, or use Chrome menu and choose `Add to Home screen`.
4. Open it from your home screen like a normal app.

## Important note about reminders

The daily reminder works reliably while the app is open in the browser or installed PWA. If you want reminders to fire even when the app is fully closed, the next step would be turning this into:

- a mobile app with local notifications, or
- a web app with a backend scheduler plus email/SMS/push notifications
