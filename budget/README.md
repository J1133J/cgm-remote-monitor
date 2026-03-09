# Household Budget Manager

A command-line tool to track monthly bills, food expenses, and gas expenses — with automatic email reminders so you never miss a payment.

## Features

- **Monthly Bills** — Add, view, mark as paid, and delete recurring bills (rent, electricity, insurance, etc.)
- **Food Expenses** — Log grocery runs and dining out, summarized by month
- **Gas Expenses** — Log fuel fill-ups with optional gallon tracking
- **Monthly Summary** — At-a-glance view of total spending vs. paid/unpaid bills
- **Email Reminders** — Automatically emails you when bills are due within a configurable number of days
- **Background Scheduler** — Checks for upcoming bills daily at 08:00 without you lifting a finger

## Quick Start

```bash
# 1. Install dependencies
pip install -r budget/requirements.txt

# 2. Run the app
python budget/budget.py
```

## Email Setup (Gmail)

1. Enable **2-Step Verification** on your Google account.
2. Generate an **App Password** at [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords).
3. In the app choose option **11 (Setup email / reminder settings)** and enter:
   - SMTP host: `smtp.gmail.com`
   - SMTP port: `587`
   - Your Gmail address
   - The App Password (not your regular Gmail password)
   - Recipient email (can be the same address)
   - Days before due date to remind you (default: 3)

For other email providers (Outlook, Yahoo, etc.) use their respective SMTP settings.

## Data Storage

All data is stored locally in two JSON files inside the `budget/` folder:

| File | Contents |
|------|----------|
| `budget_data.json` | Bills, food & gas expense records |
| `config.json` | Email / SMTP settings |

**Do not commit `config.json`** — it contains your email password.

## Menu Reference

| Option | Action |
|--------|--------|
| 1 | Add a monthly bill |
| 2 | View all bills (highlights paid/unpaid for this month) |
| 3 | Mark a bill as paid for the current month |
| 4 | Delete a bill |
| 5 | Add a food expense |
| 6 | View food expenses for the current month |
| 7 | Add a gas expense |
| 8 | View gas expenses for the current month |
| 9 | Monthly summary (bills + food + gas totals) |
| 10 | Manually trigger reminder check & email |
| 11 | Configure email / reminder settings |
| 12 | Send a test email to verify setup |
| 0 | Exit |
