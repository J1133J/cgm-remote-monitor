'use strict';

/**
 * Budget email reminder service.
 *
 * Runs a daily check (at 8 AM by default) and sends email reminders
 * for any bill whose due date falls within the configured reminder window.
 *
 * Required environment variables (SMTP):
 *   BUDGET_SMTP_HOST      – e.g. smtp.gmail.com
 *   BUDGET_SMTP_PORT      – e.g. 587
 *   BUDGET_SMTP_USER      – your email address / SMTP login
 *   BUDGET_SMTP_PASS      – your email password / app password
 *   BUDGET_SMTP_FROM      – From address (defaults to BUDGET_SMTP_USER)
 */

function init(ctx) {
  var schedule, nodemailer;

  try {
    schedule    = require('node-schedule');
    nodemailer  = require('nodemailer');
  } catch (e) {
    console.warn('[budget-reminders] node-schedule or nodemailer not installed – email reminders disabled. Run `npm install` to enable.');
    return;
  }

  var smtpConfig = {
    host:   process.env.BUDGET_SMTP_HOST || 'smtp.gmail.com',
    port:   parseInt(process.env.BUDGET_SMTP_PORT || '587'),
    secure: process.env.BUDGET_SMTP_SECURE === 'true',
    auth: {
      user: process.env.BUDGET_SMTP_USER || '',
      pass: process.env.BUDGET_SMTP_PASS || ''
    }
  };

  if (!smtpConfig.auth.user || !smtpConfig.auth.pass) {
    console.warn('[budget-reminders] BUDGET_SMTP_USER or BUDGET_SMTP_PASS not set – email reminders disabled.');
    return;
  }

  var transporter = nodemailer.createTransport(smtpConfig);
  var fromAddress = process.env.BUDGET_SMTP_FROM || smtpConfig.auth.user;

  function checkAndSend() {
    var store = ctx.store.db;
    var today = new Date();
    var dayOfMonth = today.getDate();

    store.collection('budget_settings').findOne({}, function(err, settings) {
      if (err || !settings || !settings.emailAddress) return;

      store.collection('budget_bills').find({ active: { $ne: false } }).toArray(function(err, bills) {
        if (err || !bills.length) return;

        bills.forEach(function(bill) {
          if (!bill.emailReminder) return;

          var reminderDays = parseInt(bill.reminderDays) || 3;
          var dueDay = parseInt(bill.dueDay);
          if (!dueDay) return;

          // How many days until due (within this month)?
          var daysUntilDue = dueDay - dayOfMonth;

          // Send reminder when exactly `reminderDays` away (or if overdue on same day)
          if (daysUntilDue === reminderDays || daysUntilDue === 0) {
            var subject = daysUntilDue === 0
              ? '[Budget Tracker] Bill DUE TODAY: ' + bill.name
              : '[Budget Tracker] Bill due in ' + daysUntilDue + ' day(s): ' + bill.name;

            var text = [
              'Hello,',
              '',
              daysUntilDue === 0
                ? 'Your bill is due TODAY!'
                : 'Your bill is due in ' + daysUntilDue + ' day(s).',
              '',
              'Bill:     ' + bill.name,
              'Amount:   $' + parseFloat(bill.amount).toFixed(2),
              'Due Day:  ' + dueDay + ' of each month',
              'Category: ' + (bill.category || 'General'),
              '',
              '– Budget Tracker'
            ].join('\n');

            transporter.sendMail({
              from:    fromAddress,
              to:      settings.emailAddress,
              subject: subject,
              text:    text
            }, function(sendErr) {
              if (sendErr) {
                console.error('[budget-reminders] Failed to send email for bill "' + bill.name + '":', sendErr.message);
              } else {
                console.info('[budget-reminders] Sent reminder email for bill "' + bill.name + '" to ' + settings.emailAddress);
              }
            });
          }
        });
      });
    });
  }

  // Run at 8:00 AM every day
  var cronTime = process.env.BUDGET_REMINDER_CRON || '0 8 * * *';
  schedule.scheduleJob(cronTime, checkAndSend);
  console.info('[budget-reminders] Email reminder scheduler started (cron: ' + cronTime + ')');
}

module.exports = { init: init };
