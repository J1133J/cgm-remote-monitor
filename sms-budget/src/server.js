require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const express = require('express');
const bodyParser = require('body-parser');
const twilio = require('twilio');
const { handleCommand } = require('./sms');

const app = express();
app.use(bodyParser.urlencoded({ extended: false }));

const PORT = process.env.PORT || 3000;
const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN;

// ─── Webhook: incoming SMS from Twilio ────────────────────────────────────────
app.post('/sms', (req, res) => {
  // Validate the request came from Twilio (skip in dev mode)
  if (TWILIO_AUTH_TOKEN && process.env.NODE_ENV !== 'development') {
    const signature = req.headers['x-twilio-signature'];
    const url = process.env.WEBHOOK_URL || `http://localhost:${PORT}/sms`;
    const valid = twilio.validateRequest(TWILIO_AUTH_TOKEN, signature, url, req.body);
    if (!valid) {
      return res.status(403).send('Forbidden');
    }
  }

  const incoming = req.body.Body || '';
  console.log(`[SMS] From: ${req.body.From} | Message: ${incoming}`);

  const reply = handleCommand(incoming);
  console.log(`[SMS] Reply: ${reply}`);

  const twiml = new twilio.twiml.MessagingResponse();
  twiml.message(reply);

  res.type('text/xml').send(twiml.toString());
});

// ─── Health check ─────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => res.json({ status: 'ok' }));

// ─── Start ────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`SMS Budget App listening on port ${PORT}`);
  console.log(`Twilio webhook URL: POST http://<your-host>:${PORT}/sms`);
});
