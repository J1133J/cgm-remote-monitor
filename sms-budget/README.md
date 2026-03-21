# SMS Budget App

A Linux app that lets you manage your personal budget via text message using Twilio.

## SMS Commands

| Text this          | What it does                                    |
|--------------------|-------------------------------------------------|
| `balance`          | Account balance + total budget remaining        |
| `budget`           | Full breakdown of every category                |
| `set balance 1000` | Update your account balance                     |
| `add groceries 300`| Create / update a budget category               |
| `spent groceries 45.00 target run` | Record a purchase              |
| `reset`            | Zero out spending for a new month               |
| `help`             | Command reference                               |

### Example reply to `balance`

```
Account Balance: $1000.00
Budget Remaining: $450.00
```

### Example reply to `budget`

```
Account Balance: $1000.00
─────────────────────
dining: $150.00 left of $200.00
groceries: $255.00 left of $300.00
utilities: $45.00 left of $100.00
─────────────────────
Total: $450.00 left of $600.00
```

---

## Quick Start

### 1. Prerequisites

- Node.js 18+
- A [Twilio](https://www.twilio.com/try-twilio) account (free tier works)
- [ngrok](https://ngrok.com) (for local development)

### 2. Install

```bash
cd sms-budget
npm install
```

### 3. Run the setup wizard

```bash
npm run setup
```

This will:
- Ask for your Twilio credentials
- Set your starting account balance
- Let you add budget categories
- Write your `.env` file

### 4. Start the server

```bash
npm start
```

### 5. Expose it with ngrok (local dev)

```bash
ngrok http 3000
```

Copy the HTTPS forwarding URL (e.g. `https://abc123.ngrok.io`) and set it as
your Twilio phone number's **SMS Webhook** in the [Twilio Console](https://console.twilio.com):

```
https://abc123.ngrok.io/sms   (HTTP POST)
```

### 6. Text your Twilio number

Send `balance` to your Twilio number and you'll receive your current balance
and total budget remaining.

---

## Production Deployment

Run on any Linux server (VPS, Raspberry Pi, etc.):

1. Clone the repo and `cd sms-budget`
2. `npm install --production`
3. Set your `.env` with the server's public IP/domain as `WEBHOOK_URL`
4. Run with a process manager: `pm2 start src/server.js --name sms-budget`
5. Point your Twilio webhook to `https://yourdomain.com/sms`

---

## Data

All data is stored locally in `data/budget.db` (SQLite). No cloud required.
