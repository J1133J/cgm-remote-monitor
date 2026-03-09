#!/usr/bin/env python3
"""
Household Personal Budget Manager
Tracks monthly bills, food, and gas expenses, and sends email reminders.
"""

import json
import os
import smtplib
import schedule
import time
import threading
from datetime import datetime, date
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from pathlib import Path

DATA_FILE = Path(__file__).parent / "budget_data.json"
CONFIG_FILE = Path(__file__).parent / "config.json"


# ---------------------------------------------------------------------------
# Data helpers
# ---------------------------------------------------------------------------

def load_data() -> dict:
    if DATA_FILE.exists():
        with open(DATA_FILE) as f:
            return json.load(f)
    return {"bills": [], "food_expenses": [], "gas_expenses": []}


def save_data(data: dict) -> None:
    with open(DATA_FILE, "w") as f:
        json.dump(data, f, indent=2)


def load_config() -> dict:
    if CONFIG_FILE.exists():
        with open(CONFIG_FILE) as f:
            return json.load(f)
    return {}


def save_config(config: dict) -> None:
    with open(CONFIG_FILE, "w") as f:
        json.dump(config, f, indent=2)


# ---------------------------------------------------------------------------
# Email
# ---------------------------------------------------------------------------

def send_email(subject: str, body: str, config: dict) -> bool:
    """Send an HTML email using the SMTP settings in config."""
    required = ["email_sender", "email_password", "email_recipient", "smtp_host", "smtp_port"]
    missing = [k for k in required if not config.get(k)]
    if missing:
        print(f"[Email] Missing config keys: {', '.join(missing)}")
        return False

    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = config["email_sender"]
        msg["To"] = config["email_recipient"]

        html_body = f"""
        <html><body>
        <h2 style="color:#2c3e50;">Household Budget Reminder</h2>
        <hr>
        <pre style="font-family:Arial,sans-serif; font-size:14px;">{body}</pre>
        <hr>
        <p style="color:#7f8c8d; font-size:12px;">Sent by your Household Budget Manager</p>
        </body></html>
        """
        msg.attach(MIMEText(body, "plain"))
        msg.attach(MIMEText(html_body, "html"))

        with smtplib.SMTP(config["smtp_host"], int(config["smtp_port"])) as server:
            server.ehlo()
            server.starttls()
            server.login(config["email_sender"], config["email_password"])
            server.sendmail(config["email_sender"], config["email_recipient"], msg.as_string())

        print(f"[Email] Reminder sent to {config['email_recipient']}")
        return True
    except Exception as e:
        print(f"[Email] Failed to send: {e}")
        return False


# ---------------------------------------------------------------------------
# Bills
# ---------------------------------------------------------------------------

def add_bill(data: dict) -> None:
    print("\n--- Add Monthly Bill ---")
    name = input("Bill name (e.g. Electricity): ").strip()
    amount = float(input("Amount ($): "))
    due_day = int(input("Due day of month (1-31): "))
    category = input("Category (e.g. Utilities, Rent, Insurance): ").strip()

    bill = {
        "id": int(datetime.now().timestamp() * 1000),
        "name": name,
        "amount": round(amount, 2),
        "due_day": due_day,
        "category": category,
        "paid_months": [],
    }
    data["bills"].append(bill)
    save_data(data)
    print(f"[+] Bill '{name}' added (${amount:.2f} due on day {due_day}).")


def mark_bill_paid(data: dict) -> None:
    bills = data["bills"]
    if not bills:
        print("No bills found.")
        return

    print("\n--- Mark Bill as Paid ---")
    _list_bills(bills)
    try:
        idx = int(input("Enter bill number to mark paid: ")) - 1
        bill = bills[idx]
    except (ValueError, IndexError):
        print("Invalid selection.")
        return

    month_key = date.today().strftime("%Y-%m")
    if month_key in bill.get("paid_months", []):
        print(f"'{bill['name']}' is already marked paid for {month_key}.")
    else:
        bill.setdefault("paid_months", []).append(month_key)
        save_data(data)
        print(f"[+] '{bill['name']}' marked as paid for {month_key}.")


def delete_bill(data: dict) -> None:
    bills = data["bills"]
    if not bills:
        print("No bills found.")
        return

    print("\n--- Delete Bill ---")
    _list_bills(bills)
    try:
        idx = int(input("Enter bill number to delete: ")) - 1
        removed = bills.pop(idx)
        save_data(data)
        print(f"[-] Bill '{removed['name']}' deleted.")
    except (ValueError, IndexError):
        print("Invalid selection.")


def _list_bills(bills: list) -> None:
    month_key = date.today().strftime("%Y-%m")
    print(f"\n{'#':<4} {'Name':<25} {'Amount':>10} {'Due Day':>8} {'Category':<20} {'Paid?'}")
    print("-" * 80)
    for i, b in enumerate(bills, 1):
        paid = "YES" if month_key in b.get("paid_months", []) else "no"
        print(f"{i:<4} {b['name']:<25} ${b['amount']:>9.2f} {b['due_day']:>8} {b['category']:<20} {paid}")


def view_bills(data: dict) -> None:
    bills = data["bills"]
    if not bills:
        print("\nNo bills recorded yet.")
        return
    print("\n--- Monthly Bills ---")
    _list_bills(bills)
    total = sum(b["amount"] for b in bills)
    print(f"\nTotal monthly bills: ${total:.2f}")


# ---------------------------------------------------------------------------
# Food expenses
# ---------------------------------------------------------------------------

def add_food_expense(data: dict) -> None:
    print("\n--- Add Food Expense ---")
    description = input("Description (e.g. Grocery run, Takeout): ").strip()
    amount = float(input("Amount ($): "))
    entry = {
        "date": date.today().isoformat(),
        "description": description,
        "amount": round(amount, 2),
    }
    data["food_expenses"].append(entry)
    save_data(data)
    print(f"[+] Food expense of ${amount:.2f} recorded.")


def view_food_expenses(data: dict) -> None:
    expenses = _current_month_entries(data["food_expenses"])
    if not expenses:
        print("\nNo food expenses for this month.")
        return
    print(f"\n--- Food Expenses ({date.today().strftime('%B %Y')}) ---")
    _print_expense_list(expenses)


# ---------------------------------------------------------------------------
# Gas expenses
# ---------------------------------------------------------------------------

def add_gas_expense(data: dict) -> None:
    print("\n--- Add Gas Expense ---")
    description = input("Description (e.g. Fill-up at Shell): ").strip()
    amount = float(input("Amount ($): "))
    gallons = input("Gallons (optional, press Enter to skip): ").strip()
    entry = {
        "date": date.today().isoformat(),
        "description": description,
        "amount": round(amount, 2),
    }
    if gallons:
        entry["gallons"] = float(gallons)
    data["gas_expenses"].append(entry)
    save_data(data)
    print(f"[+] Gas expense of ${amount:.2f} recorded.")


def view_gas_expenses(data: dict) -> None:
    expenses = _current_month_entries(data["gas_expenses"])
    if not expenses:
        print("\nNo gas expenses for this month.")
        return
    print(f"\n--- Gas Expenses ({date.today().strftime('%B %Y')}) ---")
    _print_expense_list(expenses, show_gallons=True)


# ---------------------------------------------------------------------------
# Summary
# ---------------------------------------------------------------------------

def monthly_summary(data: dict) -> None:
    today = date.today()
    month_key = today.strftime("%Y-%m")
    month_label = today.strftime("%B %Y")

    bills = data["bills"]
    food = _current_month_entries(data["food_expenses"])
    gas = _current_month_entries(data["gas_expenses"])

    total_bills = sum(b["amount"] for b in bills)
    paid_bills = sum(b["amount"] for b in bills if month_key in b.get("paid_months", []))
    unpaid_bills = total_bills - paid_bills
    total_food = sum(e["amount"] for e in food)
    total_gas = sum(e["amount"] for e in gas)
    grand_total = total_bills + total_food + total_gas

    print(f"\n{'=' * 50}")
    print(f"  Monthly Budget Summary — {month_label}")
    print(f"{'=' * 50}")
    print(f"  Bills (total):      ${total_bills:>8.2f}")
    print(f"    Paid this month:  ${paid_bills:>8.2f}")
    print(f"    Unpaid remaining: ${unpaid_bills:>8.2f}")
    print(f"  Food expenses:      ${total_food:>8.2f}")
    print(f"  Gas expenses:       ${total_gas:>8.2f}")
    print(f"  {'─' * 35}")
    print(f"  Grand Total:        ${grand_total:>8.2f}")
    print(f"{'=' * 50}")

    unpaid = [b for b in bills if month_key not in b.get("paid_months", [])]
    if unpaid:
        print("\n  Unpaid Bills:")
        for b in unpaid:
            print(f"    - {b['name']:<22} ${b['amount']:.2f}  (due day {b['due_day']})")


# ---------------------------------------------------------------------------
# Reminders
# ---------------------------------------------------------------------------

def check_and_send_reminders(data: dict, config: dict, days_ahead: int = 3) -> None:
    """Check for bills due within `days_ahead` days and email reminders."""
    today = date.today()
    month_key = today.strftime("%Y-%m")
    upcoming = []

    for bill in data["bills"]:
        if month_key in bill.get("paid_months", []):
            continue
        try:
            due_date = date(today.year, today.month, bill["due_day"])
        except ValueError:
            # Handle months with fewer days (e.g. due_day=31 in April)
            import calendar
            last_day = calendar.monthrange(today.year, today.month)[1]
            due_date = date(today.year, today.month, last_day)

        delta = (due_date - today).days
        if 0 <= delta <= days_ahead:
            upcoming.append((bill, due_date, delta))

    if not upcoming:
        print("[Reminder] No upcoming bills within the reminder window.")
        return

    lines = [f"You have {len(upcoming)} bill(s) due soon:\n"]
    for bill, due_date, delta in upcoming:
        when = "TODAY" if delta == 0 else f"in {delta} day(s)"
        lines.append(f"  • {bill['name']:<22} ${bill['amount']:.2f}   due {due_date.strftime('%B %d')} ({when})")

    body = "\n".join(lines)
    print("\n[Reminder] Upcoming bills:\n" + body)
    send_email("Bill Payment Reminder", body, config)


def run_scheduler(data_ref: list, config_ref: list, days_ahead: int) -> None:
    """Background thread that runs the daily reminder check at 8 AM."""
    def job():
        data = load_data()
        config = load_config()
        check_and_send_reminders(data, config, days_ahead)

    schedule.every().day.at("08:00").do(job)
    print("[Scheduler] Daily reminder check set for 08:00.")
    while True:
        schedule.run_pending()
        time.sleep(60)


# ---------------------------------------------------------------------------
# Email / config setup
# ---------------------------------------------------------------------------

def setup_email(config: dict) -> dict:
    print("\n--- Email Setup ---")
    print("(Tip: For Gmail, use an App Password, not your regular password.)")
    config["smtp_host"] = input(f"SMTP host [{config.get('smtp_host', 'smtp.gmail.com')}]: ").strip() or config.get("smtp_host", "smtp.gmail.com")
    config["smtp_port"] = input(f"SMTP port [{config.get('smtp_port', 587)}]: ").strip() or config.get("smtp_port", 587)
    config["email_sender"] = input("Your email address: ").strip()
    config["email_password"] = input("Email password / app password: ").strip()
    config["email_recipient"] = input("Recipient email (your reminder address): ").strip()
    days = input("Remind me this many days before due date [3]: ").strip()
    config["days_ahead"] = int(days) if days.isdigit() else 3
    save_config(config)
    print("[+] Email settings saved.")
    return config


def test_email(config: dict) -> None:
    print("\n[Email] Sending test email...")
    ok = send_email(
        "Budget Manager — Test Email",
        "Your email reminders are configured correctly!",
        config,
    )
    if ok:
        print("[Email] Test email sent successfully.")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _current_month_entries(entries: list) -> list:
    prefix = date.today().strftime("%Y-%m")
    return [e for e in entries if e["date"].startswith(prefix)]


def _print_expense_list(entries: list, show_gallons: bool = False) -> None:
    total = 0.0
    print(f"\n{'Date':<12} {'Description':<35} {'Amount':>10}" + ("  Gallons" if show_gallons else ""))
    print("-" * (60 + (10 if show_gallons else 0)))
    for e in entries:
        gallons_str = f"  {e.get('gallons', '')}" if show_gallons and "gallons" in e else ""
        print(f"{e['date']:<12} {e['description']:<35} ${e['amount']:>9.2f}{gallons_str}")
        total += e["amount"]
    print(f"\nTotal this month: ${total:.2f}")


# ---------------------------------------------------------------------------
# Main menu
# ---------------------------------------------------------------------------

MENU = """
╔══════════════════════════════════════╗
║    Household Budget Manager          ║
╠══════════════════════════════════════╣
║  Bills                               ║
║   1. Add monthly bill                ║
║   2. View bills                      ║
║   3. Mark bill as paid               ║
║   4. Delete bill                     ║
╠══════════════════════════════════════╣
║  Expenses                            ║
║   5. Add food expense                ║
║   6. View food expenses              ║
║   7. Add gas expense                 ║
║   8. View gas expenses               ║
╠══════════════════════════════════════╣
║  Reports & Reminders                 ║
║   9. Monthly summary                 ║
║  10. Check & send reminders now      ║
╠══════════════════════════════════════╣
║  Settings                            ║
║  11. Setup email / reminder settings ║
║  12. Send test email                 ║
║   0. Exit                            ║
╚══════════════════════════════════════╝
"""


def main() -> None:
    data = load_data()
    config = load_config()
    days_ahead = config.get("days_ahead", 3)

    # Start background reminder scheduler if email is configured
    if config.get("email_sender"):
        t = threading.Thread(target=run_scheduler, args=([data], [config], days_ahead), daemon=True)
        t.start()

    while True:
        print(MENU)
        choice = input("Choose an option: ").strip()

        if choice == "1":
            add_bill(data)
        elif choice == "2":
            view_bills(data)
        elif choice == "3":
            mark_bill_paid(data)
        elif choice == "4":
            delete_bill(data)
        elif choice == "5":
            add_food_expense(data)
        elif choice == "6":
            view_food_expenses(data)
        elif choice == "7":
            add_gas_expense(data)
        elif choice == "8":
            view_gas_expenses(data)
        elif choice == "9":
            monthly_summary(data)
        elif choice == "10":
            check_and_send_reminders(data, config, days_ahead)
        elif choice == "11":
            config = setup_email(config)
            days_ahead = config.get("days_ahead", 3)
        elif choice == "12":
            test_email(config)
        elif choice == "0":
            print("Goodbye!")
            break
        else:
            print("Invalid option, please try again.")

        # Reload data after modifications
        data = load_data()


if __name__ == "__main__":
    main()
