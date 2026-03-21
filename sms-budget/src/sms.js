/**
 * SMS command parser and response builder.
 *
 * Commands (case-insensitive):
 *   balance                         → Account balance + total budget remaining
 *   budget                          → Full category breakdown
 *   set balance <amount>            → Update account balance
 *   add <category> <amount>         → Add / update a budget category
 *   spent <category> <amount> [note]→ Record a purchase
 *   reset                           → Zero out spending for a new period
 *   help                            → Command list
 */

const db = require('./db');

function fmt(n) {
  return `$${Number(n).toFixed(2)}`;
}

function handleCommand(body) {
  const text = (body || '').trim();
  const lower = text.toLowerCase();
  const parts = text.split(/\s+/);

  // ── balance ──────────────────────────────────────────────────────────────
  if (lower === 'balance') {
    const { balance, totalRemaining } = db.getSummary();
    return (
      `Account Balance: ${fmt(balance)}\n` +
      `Budget Remaining: ${fmt(totalRemaining)}`
    );
  }

  // ── set balance <amount> ─────────────────────────────────────────────────
  if (lower.startsWith('set balance ')) {
    const amount = parseFloat(parts[2]);
    if (isNaN(amount) || amount < 0) return 'Usage: set balance 1000.00';
    db.setBalance(amount);
    const { totalRemaining } = db.getSummary();
    return (
      `Account Balance updated: ${fmt(amount)}\n` +
      `Budget Remaining: ${fmt(totalRemaining)}`
    );
  }

  // ── budget ────────────────────────────────────────────────────────────────
  if (lower === 'budget') {
    const { balance, categories, totalAllocated, totalSpent, totalRemaining } =
      db.getSummary();

    if (categories.length === 0) {
      return (
        `Account Balance: ${fmt(balance)}\n` +
        'No budget categories yet.\n' +
        'Add one: add groceries 300'
      );
    }

    const lines = categories.map((c) => {
      const remaining = c.allocated - c.spent;
      return `${c.name}: ${fmt(remaining)} left of ${fmt(c.allocated)}`;
    });

    return (
      `Account Balance: ${fmt(balance)}\n` +
      `─────────────────────\n` +
      lines.join('\n') +
      `\n─────────────────────\n` +
      `Total: ${fmt(totalRemaining)} left of ${fmt(totalAllocated)}`
    );
  }

  // ── add <category> <amount> ───────────────────────────────────────────────
  if (lower.startsWith('add ') && parts.length >= 3) {
    const name = parts[1];
    const amount = parseFloat(parts[2]);
    if (isNaN(amount) || amount <= 0) return 'Usage: add groceries 300.00';
    db.upsertCategory(name, amount);
    const { totalAllocated } = db.getSummary();
    return (
      `Budget category "${name}" set to ${fmt(amount)}\n` +
      `Total allocated: ${fmt(totalAllocated)}`
    );
  }

  // ── spent <category> <amount> [note] ─────────────────────────────────────
  if (lower.startsWith('spent ') && parts.length >= 3) {
    const name = parts[1];
    const amount = parseFloat(parts[2]);
    const note = parts.slice(3).join(' ') || null;

    if (isNaN(amount) || amount <= 0) {
      return 'Usage: spent groceries 45.00 [note]';
    }

    const cat = db.getCategory(name);
    if (!cat) {
      return (
        `Category "${name}" not found.\n` +
        `Create it first: add ${name} <budget-amount>`
      );
    }

    const updated = db.recordSpend(name, amount, note);
    const balance = db.getBalance();
    const remaining = updated.allocated - updated.spent;

    return (
      `Spent ${fmt(amount)} on ${name}${note ? ` (${note})` : ''}\n` +
      `${name} remaining: ${fmt(remaining)} of ${fmt(updated.allocated)}\n` +
      `Account Balance: ${fmt(balance)}`
    );
  }

  // ── reset ─────────────────────────────────────────────────────────────────
  if (lower === 'reset') {
    db.resetSpending();
    return 'All spending reset to $0.00. Ready for a new budget period!';
  }

  // ── help ──────────────────────────────────────────────────────────────────
  if (lower === 'help' || lower === '?') {
    return (
      'SMS Budget Commands:\n' +
      'balance - account balance & budget\n' +
      'budget - full category breakdown\n' +
      'set balance 1000 - update balance\n' +
      'add groceries 300 - add category\n' +
      'spent groceries 45 note - record spend\n' +
      'reset - new budget period\n' +
      'help - this message'
    );
  }

  // ── unknown ───────────────────────────────────────────────────────────────
  return 'Unknown command. Text HELP for a list of commands.';
}

module.exports = { handleCommand };
