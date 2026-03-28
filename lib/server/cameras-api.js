/* ============================================================
   cameras-api.js – Server-side router for the Camera Dashboard
   Handles:
     GET  /cameras            → render cameraindex.html
     GET  /cameras/auth       → start Google OAuth2 flow
     GET  /cameras/auth/callback → OAuth2 redirect URI
     GET  /cameras/api/status → SDM configuration status
     GET  /cameras/api/devices → list Nest cameras
     POST /cameras/api/stream  → generate WebRTC stream (Nest SDM)
   ============================================================ */
'use strict';

var express  = require('express');
var https    = require('https');
var querystring = require('querystring');

var router = express.Router();

// ── Google SDM / OAuth2 config ─────────────────────────────
var OAUTH_BASE   = 'https://nestservices.google.com/partnerconnections';
var TOKEN_URL    = 'https://oauth2.googleapis.com/token';
var SDM_API_BASE = 'https://smartdevicemanagement.googleapis.com/v1';
var OAUTH_SCOPES = 'https://www.googleapis.com/auth/sdm.service';

// Runtime token storage (in-memory; survives process lifetime).
// For production, store tokens in a database.
var tokenStore = {
  accessToken:  null,
  refreshToken: null,
  expiresAt:    0   // epoch ms
};

// ── Helper: make an HTTPS request, return a Promise<Object> ──
function httpsRequest(method, urlStr, headers, body) {
  return new Promise(function(resolve, reject) {
    var url = new (require('url').URL)(urlStr);
    var opts = {
      hostname: url.hostname,
      path:     url.pathname + url.search,
      method:   method,
      headers:  headers || {}
    };

    var req = https.request(opts, function(res) {
      var chunks = [];
      res.on('data', function(d) { chunks.push(d); });
      res.on('end', function() {
        var raw = Buffer.concat(chunks).toString();
        try {
          resolve({ status: res.statusCode, body: JSON.parse(raw) });
        } catch (e) {
          resolve({ status: res.statusCode, body: raw });
        }
      });
    });

    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

// ── Helper: exchange auth code for tokens ─────────────────
function exchangeCode(code, clientId, clientSecret, redirectUri) {
  var payload = querystring.stringify({
    code:          code,
    client_id:     clientId,
    client_secret: clientSecret,
    redirect_uri:  redirectUri,
    grant_type:    'authorization_code'
  });
  return httpsRequest(
    'POST', TOKEN_URL,
    { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(payload) },
    payload
  );
}

// ── Helper: refresh access token ──────────────────────────
function refreshAccessToken(clientId, clientSecret, refreshToken) {
  var payload = querystring.stringify({
    client_id:     clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type:    'refresh_token'
  });
  return httpsRequest(
    'POST', TOKEN_URL,
    { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(payload) },
    payload
  );
}

// ── Helper: ensure access token is valid ──────────────────
function ensureToken(clientId, clientSecret) {
  if (!tokenStore.accessToken) {
    return Promise.reject(new Error('Not authenticated with Google. Please authorize first.'));
  }
  // Refresh if expiry within 60 s
  if (Date.now() >= tokenStore.expiresAt - 60000) {
    if (!tokenStore.refreshToken) {
      return Promise.reject(new Error('No refresh token. Please re-authorize.'));
    }
    return refreshAccessToken(clientId, clientSecret, tokenStore.refreshToken)
      .then(function(res) {
        if (res.status !== 200) throw new Error('Token refresh failed: ' + JSON.stringify(res.body));
        tokenStore.accessToken = res.body.access_token;
        tokenStore.expiresAt   = Date.now() + (res.body.expires_in || 3600) * 1000;
        return tokenStore.accessToken;
      });
  }
  return Promise.resolve(tokenStore.accessToken);
}

// ── Helper: call SDM API ───────────────────────────────────
function sdmRequest(method, path, accessToken, jsonBody) {
  var url = SDM_API_BASE + path;
  var headers = {
    'Authorization': 'Bearer ' + accessToken,
    'Content-Type':  'application/json'
  };
  var body = jsonBody ? JSON.stringify(jsonBody) : undefined;
  if (body) headers['Content-Length'] = Buffer.byteLength(body);
  return httpsRequest(method, url, headers, body);
}

// ── Read env vars ──────────────────────────────────────────
function getEnv() {
  return {
    clientId:     process.env.CAMERA_GOOGLE_CLIENT_ID,
    clientSecret: process.env.CAMERA_GOOGLE_CLIENT_SECRET,
    projectId:    process.env.CAMERA_GOOGLE_PROJECT_ID
  };
}

function isConfigured() {
  var e = getEnv();
  return !!(e.clientId && e.clientSecret && e.projectId);
}

function buildRedirectUri(req) {
  var proto = (req.headers['x-forwarded-proto'] || req.protocol || 'https');
  var host  = req.headers['x-forwarded-host'] || req.get('host');
  return proto + '://' + host + '/cameras/auth/callback';
}

// ── Routes ────────────────────────────────────────────────

// Status endpoint – used by cameras.js to know if SDM is configured
router.get('/api/status', function(req, res) {
  res.json({
    configured:    isConfigured(),
    authenticated: !!tokenStore.accessToken
  });
});

// Start Google OAuth2 authorization
router.get('/auth', function(req, res) {
  var env = getEnv();
  if (!isConfigured()) {
    return res.status(503).send(
      '<h2>Google SDM API not configured</h2>' +
      '<p>Set the environment variables <code>CAMERA_GOOGLE_CLIENT_ID</code>, ' +
      '<code>CAMERA_GOOGLE_CLIENT_SECRET</code>, and <code>CAMERA_GOOGLE_PROJECT_ID</code> ' +
      'on the server, then restart.</p>' +
      '<p><a href="/cameras">Back to Camera Dashboard</a></p>'
    );
  }

  var redirectUri = buildRedirectUri(req);
  var authUrl =
    OAUTH_BASE + '/' + env.projectId + '/auth' +
    '?redirect_uri='  + encodeURIComponent(redirectUri) +
    '&access_type=offline' +
    '&prompt=consent' +
    '&client_id='     + encodeURIComponent(env.clientId) +
    '&response_type=code' +
    '&scope='         + encodeURIComponent(OAUTH_SCOPES);

  res.redirect(authUrl);
});

// OAuth2 callback
router.get('/auth/callback', function(req, res) {
  var code  = req.query.code;
  var error = req.query.error;

  if (error) {
    return res.redirect('/cameras?auth=error&msg=' + encodeURIComponent(error));
  }
  if (!code) {
    return res.redirect('/cameras?auth=error&msg=no_code');
  }

  var env = getEnv();
  var redirectUri = buildRedirectUri(req);

  exchangeCode(code, env.clientId, env.clientSecret, redirectUri)
    .then(function(result) {
      if (result.status !== 200) {
        throw new Error('Token exchange failed (HTTP ' + result.status + '): ' + JSON.stringify(result.body));
      }
      tokenStore.accessToken  = result.body.access_token;
      tokenStore.refreshToken = result.body.refresh_token || tokenStore.refreshToken;
      tokenStore.expiresAt    = Date.now() + (result.body.expires_in || 3600) * 1000;
      res.redirect('/cameras?auth=success');
    })
    .catch(function(err) {
      console.error('[cameras-api] OAuth callback error:', err.message);
      res.redirect('/cameras?auth=error&msg=' + encodeURIComponent(err.message));
    });
});

// List Nest camera devices
router.get('/api/devices', function(req, res) {
  var env = getEnv();
  if (!isConfigured()) {
    return res.json({ error: 'SDM API not configured' });
  }

  ensureToken(env.clientId, env.clientSecret)
    .then(function(token) {
      return sdmRequest('GET', '/enterprises/' + env.projectId + '/devices', token);
    })
    .then(function(result) {
      if (result.status !== 200) {
        throw new Error('SDM API error (HTTP ' + result.status + '): ' + JSON.stringify(result.body));
      }
      res.json(result.body);
    })
    .catch(function(err) {
      console.error('[cameras-api] list devices error:', err.message);
      res.json({ error: err.message });
    });
});

// Generate WebRTC stream for a Nest device
router.post('/api/stream', function(req, res) {
  var deviceId = req.body && req.body.deviceId;
  var offerSdp = req.body && req.body.offerSdp;

  if (!deviceId) return res.status(400).json({ error: 'deviceId is required' });
  if (!offerSdp) return res.status(400).json({ error: 'offerSdp is required' });

  var env = getEnv();
  if (!isConfigured()) {
    return res.json({ error: 'SDM API not configured' });
  }

  ensureToken(env.clientId, env.clientSecret)
    .then(function(token) {
      var path = '/enterprises/' + env.projectId + '/devices/' + deviceId + ':executeCommand';
      var body = {
        command: 'sdm.devices.commands.CameraLiveStream.GenerateWebRtcStream',
        params: { offerSdp: offerSdp }
      };
      return sdmRequest('POST', path, token, body);
    })
    .then(function(result) {
      if (result.status !== 200) {
        throw new Error('SDM stream error (HTTP ' + result.status + '): ' + JSON.stringify(result.body));
      }
      res.json(result.body);
    })
    .catch(function(err) {
      console.error('[cameras-api] stream error:', err.message);
      res.json({ error: err.message });
    });
});

module.exports = router;
