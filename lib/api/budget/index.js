'use strict';

var express = require('express');

function create(app, wares, ctx, env) {
  var router = express.Router();
  var bodyParser = require('body-parser');
  var mongodb = require('mongodb');
  var ObjectID = mongodb.ObjectID;

  router.use(bodyParser.json());

  // Helper: get the budget db (uses the same Mongo connection as main app)
  function db() {
    return ctx.store.db;
  }

  // ── SETTINGS ──────────────────────────────────────────────────────────────
  router.get('/settings', function(req, res) {
    db().collection('budget_settings').findOne({}, function(err, doc) {
      if (err) return res.status(500).json({ error: err.message });
      res.json(doc || {});
    });
  });

  router.post('/settings', function(req, res) {
    var settings = req.body;
    delete settings._id;
    db().collection('budget_settings').findOneAndUpdate(
      {},
      { $set: settings },
      { upsert: true, returnOriginal: false },
      function(err, result) {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result.value || settings);
      }
    );
  });

  // ── INCOME ────────────────────────────────────────────────────────────────
  router.get('/income', function(req, res) {
    db().collection('budget_income').find({}).toArray(function(err, docs) {
      if (err) return res.status(500).json({ error: err.message });
      res.json(docs);
    });
  });

  router.post('/income', function(req, res) {
    var item = req.body;
    delete item._id;
    db().collection('budget_income').insertOne(item, function(err, result) {
      if (err) return res.status(500).json({ error: err.message });
      item._id = result.insertedId;
      res.json(item);
    });
  });

  router.put('/income/:id', function(req, res) {
    var item = req.body;
    delete item._id;
    db().collection('budget_income').findOneAndUpdate(
      { _id: new ObjectID(req.params.id) },
      { $set: item },
      { returnOriginal: false },
      function(err, result) {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result.value);
      }
    );
  });

  router.delete('/income/:id', function(req, res) {
    db().collection('budget_income').deleteOne(
      { _id: new ObjectID(req.params.id) },
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ ok: true });
      }
    );
  });

  // ── BILLS ─────────────────────────────────────────────────────────────────
  router.get('/bills', function(req, res) {
    db().collection('budget_bills').find({}).toArray(function(err, docs) {
      if (err) return res.status(500).json({ error: err.message });
      res.json(docs);
    });
  });

  router.post('/bills', function(req, res) {
    var item = req.body;
    delete item._id;
    db().collection('budget_bills').insertOne(item, function(err, result) {
      if (err) return res.status(500).json({ error: err.message });
      item._id = result.insertedId;
      res.json(item);
    });
  });

  router.put('/bills/:id', function(req, res) {
    var item = req.body;
    delete item._id;
    db().collection('budget_bills').findOneAndUpdate(
      { _id: new ObjectID(req.params.id) },
      { $set: item },
      { returnOriginal: false },
      function(err, result) {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result.value);
      }
    );
  });

  router.delete('/bills/:id', function(req, res) {
    db().collection('budget_bills').deleteOne(
      { _id: new ObjectID(req.params.id) },
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ ok: true });
      }
    );
  });

  // ── SAVINGS ───────────────────────────────────────────────────────────────
  router.get('/savings', function(req, res) {
    db().collection('budget_savings').find({}).toArray(function(err, docs) {
      if (err) return res.status(500).json({ error: err.message });
      res.json(docs);
    });
  });

  router.post('/savings', function(req, res) {
    var item = req.body;
    delete item._id;
    db().collection('budget_savings').insertOne(item, function(err, result) {
      if (err) return res.status(500).json({ error: err.message });
      item._id = result.insertedId;
      res.json(item);
    });
  });

  router.put('/savings/:id', function(req, res) {
    var item = req.body;
    delete item._id;
    db().collection('budget_savings').findOneAndUpdate(
      { _id: new ObjectID(req.params.id) },
      { $set: item },
      { returnOriginal: false },
      function(err, result) {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result.value);
      }
    );
  });

  router.delete('/savings/:id', function(req, res) {
    db().collection('budget_savings').deleteOne(
      { _id: new ObjectID(req.params.id) },
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ ok: true });
      }
    );
  });

  // ── CALENDAR (projected daily balances) ──────────────────────────────────
  router.get('/calendar', function(req, res) {
    var year  = parseInt(req.query.year)  || new Date().getFullYear();
    var month = parseInt(req.query.month) || (new Date().getMonth() + 1); // 1-based

    var store = db();

    // Load all data in parallel using async-style callbacks
    var results = {};
    var pending = 4;
    var done = function(key, err, val) {
      if (err) return res.status(500).json({ error: err.message });
      results[key] = val;
      if (--pending === 0) buildCalendar();
    };

    store.collection('budget_settings').findOne({}, function(err, s) { done('settings', err, s || {}); });
    store.collection('budget_income').find({}).toArray(function(err, d) { done('income', err, d); });
    store.collection('budget_bills').find({}).toArray(function(err, d) { done('bills', err, d); });
    store.collection('budget_savings').find({}).toArray(function(err, d) { done('savings', err, d); });

    function buildCalendar() {
      var settings = results.settings;
      var income   = results.income;
      var bills    = results.bills;
      var savings  = results.savings;

      var startingBalance = parseFloat(settings.startingBalance) || 0;
      var daysInMonth = new Date(year, month, 0).getDate();

      // total monthly savings contributions (deducted on day 1)
      var totalSavings = savings.reduce(function(sum, s) {
        return sum + (parseFloat(s.monthlyContribution) || 0);
      }, 0);

      var days = [];
      var runningBalance = startingBalance;

      for (var day = 1; day <= daysInMonth; day++) {
        var events = [];

        // Income on this day
        income.forEach(function(inc) {
          var applies = false;
          if (inc.frequency === 'monthly' && parseInt(inc.dayOfMonth) === day) {
            applies = true;
          } else if (inc.frequency === 'biweekly') {
            // biweekly: check if this day matches a biweekly pattern from startDay
            var startDay = parseInt(inc.dayOfMonth) || 1;
            var diff = day - startDay;
            if (diff >= 0 && diff % 14 === 0) applies = true;
          } else if (inc.frequency === 'weekly') {
            var startDay2 = parseInt(inc.dayOfMonth) || 1;
            var diff2 = day - startDay2;
            if (diff2 >= 0 && diff2 % 7 === 0) applies = true;
          } else if (inc.frequency === 'once' && parseInt(inc.dayOfMonth) === day) {
            applies = true;
          }
          if (applies) {
            var amount = parseFloat(inc.amount) || 0;
            runningBalance += amount;
            events.push({ type: 'income', name: inc.name, amount: amount });
          }
        });

        // Savings contributions deducted on day 1
        if (day === 1 && totalSavings > 0) {
          runningBalance -= totalSavings;
          events.push({ type: 'savings', name: 'Savings Contributions', amount: -totalSavings });
        }

        // Bills due on this day
        bills.forEach(function(bill) {
          if (!bill.active && bill.active !== undefined) return;
          if (parseInt(bill.dueDay) === day) {
            var amount = parseFloat(bill.amount) || 0;
            runningBalance -= amount;
            events.push({ type: 'bill', name: bill.name, amount: -amount, category: bill.category });
          }
        });

        days.push({
          day: day,
          date: year + '-' + pad(month) + '-' + pad(day),
          balance: Math.round(runningBalance * 100) / 100,
          events: events
        });
      }

      res.json({
        year: year,
        month: month,
        startingBalance: startingBalance,
        days: days,
        savingsAccounts: savings
      });
    }
  });

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  return router;
}

module.exports = create;
