/**
 * Interactive setup wizard — run once with:  npm run setup
 */

const readline = require('readline');
const fs = require('fs');
const path = require('path');
const db = require('./db');

const ENV_PATH = path.join(__dirname, '..', '.env');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((resolve) => rl.question(q, resolve));

async function main() {
  console.log('\n=== SMS Budget App — Setup Wizard ===\n');

  // ── Twilio credentials ──────────────────────────────────────────────────
  console.log('You will need a free Twilio account: https://www.twilio.com/try-twilio');
  console.log('After signing up, find your credentials in the Twilio Console.\n');

  const accountSid = await ask('Twilio Account SID: ');
  const authToken  = await ask('Twilio Auth Token:  ');
  const fromNumber = await ask('Twilio Phone Number (e.g. +15550001234): ');
  const webhookUrl = await ask('Your public webhook URL (e.g. https://abc.ngrok.io/sms): ');
  const port       = (await ask('Port to run on [3000]: ')) || '3000';

  // ── Starting balance ────────────────────────────────────────────────────
  const balanceStr = await ask('\nCurrent account balance (e.g. 1000.00): ');
  const balance = parseFloat(balanceStr);
  if (!isNaN(balance)) {
    db.setBalance(balance);
    console.log(`  ✓ Balance set to $${balance.toFixed(2)}`);
  }

  // ── Budget categories ───────────────────────────────────────────────────
  console.log('\nAdd budget categories (leave name blank to finish):');
  while (true) {
    const name = (await ask('  Category name: ')).trim();
    if (!name) break;
    const amtStr = await ask(`  Monthly budget for "${name}": `);
    const amt = parseFloat(amtStr);
    if (isNaN(amt) || amt <= 0) { console.log('  Skipped (invalid amount)'); continue; }
    db.upsertCategory(name, amt);
    console.log(`  ✓ "${name}" → $${amt.toFixed(2)}`);
  }

  // ── Write .env ──────────────────────────────────────────────────────────
  const env = [
    `TWILIO_ACCOUNT_SID=${accountSid}`,
    `TWILIO_AUTH_TOKEN=${authToken}`,
    `TWILIO_FROM_NUMBER=${fromNumber}`,
    `WEBHOOK_URL=${webhookUrl}`,
    `PORT=${port}`,
  ].join('\n') + '\n';

  fs.writeFileSync(ENV_PATH, env);
  console.log(`\n✓ Configuration saved to .env`);

  // ── Summary ─────────────────────────────────────────────────────────────
  const { balance: bal, categories, totalAllocated } = db.getSummary();
  console.log('\n=== Setup Complete ===');
  console.log(`Account Balance : $${bal.toFixed(2)}`);
  console.log(`Categories      : ${categories.length}`);
  console.log(`Total Allocated : $${totalAllocated.toFixed(2)}`);
  console.log('\nNext steps:');
  console.log('  1. npm start          — start the webhook server');
  console.log('  2. ngrok http 3000    — expose it publicly (or use your server)');
  console.log(`  3. Point Twilio SMS webhook to: ${webhookUrl || `http://<host>:${port}/sms`}`);
  console.log('\nThen text your Twilio number: balance, budget, help\n');

  rl.close();
}

main().catch((err) => { console.error(err); rl.close(); process.exit(1); });
