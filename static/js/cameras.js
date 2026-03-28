/* ============================================================
   cameras.js – Multi-camera dashboard
   Supports: MJPEG, HLS (.m3u8), iframe embeds, Nest SDM WebRTC
   Settings persisted in localStorage.
   ============================================================ */
'use strict';

var CameraApp = (function () {

  // ── Constants ────────────────────────────────────────────────
  var TOTAL_CAMERAS = 5;
  var STORAGE_KEY   = 'nightscout_cameras_config';
  var SDM_STATUS_URL = '/cameras/api/status';

  // ── State ────────────────────────────────────────────────────
  var currentTab   = 1;          // which camera is shown in settings
  var configs      = {};         // { 1: {name, type, url, deviceId}, … }
  var activeStreams = {};         // { camId: { type, handle } }
  var nestDevices  = [];         // devices fetched from SDM API
  var reconnectTimers = {};      // auto-reconnect timers per camera
  var fullscreenCam = null;      // camera id currently fullscreened

  // ── Init ─────────────────────────────────────────────────────
  function init() {
    loadConfigs();
    for (var i = 1; i <= TOTAL_CAMERAS; i++) {
      if (configs[i] && configs[i].type) {
        startStream(i);
      }
    }
    checkSDMServerStatus();
  }

  // ── Config persistence ───────────────────────────────────────
  function loadConfigs() {
    try {
      var stored = localStorage.getItem(STORAGE_KEY);
      configs = stored ? JSON.parse(stored) : {};
    } catch (e) {
      configs = {};
    }
    for (var i = 1; i <= TOTAL_CAMERAS; i++) {
      if (!configs[i]) configs[i] = {};
      // Update label in UI
      var labelEl = document.getElementById('label-' + i);
      if (labelEl && configs[i].name) {
        labelEl.textContent = configs[i].name;
      }
    }
  }

  function saveConfigs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(configs));
    } catch (e) {
      console.warn('cameras.js: could not save config', e);
    }
  }

  // ── Stream lifecycle ─────────────────────────────────────────
  function startStream(camId) {
    var cfg = configs[camId];
    if (!cfg || !cfg.type) return;

    stopStream(camId);
    clearReconnect(camId);

    var viewport = document.getElementById('viewport-' + camId);
    if (!viewport) return;

    hidePlaceholder(camId);
    setStatus(camId, 'connecting', 'Connecting…');
    showLoading(viewport);

    switch (cfg.type) {
      case 'mjpeg':   startMJPEG(camId, cfg, viewport);   break;
      case 'hls':     startHLS(camId, cfg, viewport);     break;
      case 'iframe':  startIframe(camId, cfg, viewport);  break;
      case 'nestsdm': startNestSDM(camId, cfg, viewport); break;
      default:
        setStatus(camId, 'error', 'Unknown stream type');
    }
  }

  function stopStream(camId) {
    var s = activeStreams[camId];
    if (!s) return;

    if (s.type === 'hls' && s.hls) {
      s.hls.destroy();
    }
    if (s.type === 'nestsdm' && s.pc) {
      s.pc.close();
    }

    // Remove all media elements from viewport
    var viewport = document.getElementById('viewport-' + camId);
    if (viewport) {
      var els = viewport.querySelectorAll('video, img.mjpeg-stream, iframe');
      els.forEach(function(el) { el.remove(); });
    }

    delete activeStreams[camId];
  }

  // ── MJPEG stream ─────────────────────────────────────────────
  function startMJPEG(camId, cfg, viewport) {
    var img = document.createElement('img');
    img.className = 'mjpeg-stream';
    img.alt = 'Camera ' + camId;

    var cacheBust = '?_t=' + Date.now();
    img.src = cfg.url + (cfg.url.indexOf('?') >= 0 ? '&' : '?') + '_t=' + Date.now();

    img.onload = function() {
      hideLoading(viewport);
      setStatus(camId, 'connected', 'Live');
    };

    img.onerror = function() {
      hideLoading(viewport);
      setStatus(camId, 'error', 'Stream error – retrying…');
      scheduleReconnect(camId, 5000);
    };

    viewport.appendChild(img);
    activeStreams[camId] = { type: 'mjpeg', img: img };
  }

  // ── HLS stream ───────────────────────────────────────────────
  function startHLS(camId, cfg, viewport) {
    var video = document.createElement('video');
    video.autoplay = true;
    video.muted    = true;
    video.playsInline = true;
    video.controls = false;

    viewport.appendChild(video);
    activeStreams[camId] = { type: 'hls', video: video };

    // Native HLS (Safari / iOS)
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = cfg.url;
      video.addEventListener('loadedmetadata', function() {
        hideLoading(viewport);
        setStatus(camId, 'connected', 'Live');
        video.play().catch(function() {});
      });
      video.addEventListener('error', function() {
        hideLoading(viewport);
        setStatus(camId, 'error', 'HLS error – retrying…');
        scheduleReconnect(camId, 5000);
      });
      return;
    }

    // HLS.js (Chrome, Firefox, Edge, Android)
    if (typeof Hls === 'undefined') {
      setStatus(camId, 'error', 'HLS.js not loaded');
      hideLoading(viewport);
      return;
    }

    if (!Hls.isSupported()) {
      setStatus(camId, 'error', 'HLS not supported in this browser');
      hideLoading(viewport);
      return;
    }

    var hls = new Hls({
      lowLatencyMode: true,
      liveSyncDurationCount: 2,
      maxBufferLength: 10,
      enableWorker: true
    });

    activeStreams[camId].hls = hls;

    hls.loadSource(cfg.url);
    hls.attachMedia(video);

    hls.on(Hls.Events.MANIFEST_PARSED, function() {
      hideLoading(viewport);
      setStatus(camId, 'connected', 'Live');
      video.play().catch(function() {});
    });

    hls.on(Hls.Events.ERROR, function(event, data) {
      if (data.fatal) {
        hideLoading(viewport);
        setStatus(camId, 'error', 'HLS error – retrying…');
        hls.destroy();
        delete activeStreams[camId];
        scheduleReconnect(camId, 5000);
      }
    });
  }

  // ── Iframe stream ────────────────────────────────────────────
  function startIframe(camId, cfg, viewport) {
    var iframe = document.createElement('iframe');
    iframe.src = cfg.url;
    iframe.allow = 'autoplay; camera; microphone';
    iframe.allowFullscreen = true;
    iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-presentation');

    iframe.onload = function() {
      hideLoading(viewport);
      setStatus(camId, 'connected', 'Loaded');
    };
    iframe.onerror = function() {
      hideLoading(viewport);
      setStatus(camId, 'error', 'Failed to load');
    };

    viewport.appendChild(iframe);
    activeStreams[camId] = { type: 'iframe', iframe: iframe };
  }

  // ── Nest SDM WebRTC ──────────────────────────────────────────
  function startNestSDM(camId, cfg, viewport) {
    if (!cfg.deviceId) {
      setStatus(camId, 'error', 'No device selected');
      hideLoading(viewport);
      return;
    }

    var video = document.createElement('video');
    video.autoplay    = true;
    video.muted       = true;
    video.playsInline = true;
    viewport.appendChild(video);

    var pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });

    activeStreams[camId] = { type: 'nestsdm', pc: pc, video: video };

    pc.ontrack = function(event) {
      if (event.streams && event.streams[0]) {
        video.srcObject = event.streams[0];
        video.play().catch(function() {});
        hideLoading(viewport);
        setStatus(camId, 'connected', 'Live (WebRTC)');
      }
    };

    pc.oniceconnectionstatechange = function() {
      if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected') {
        setStatus(camId, 'error', 'WebRTC disconnected – retrying…');
        pc.close();
        delete activeStreams[camId];
        scheduleReconnect(camId, 8000);
      }
    };

    // Add receiver tracks so the offer includes video/audio
    pc.addTransceiver('video', { direction: 'recvonly' });
    pc.addTransceiver('audio', { direction: 'recvonly' });

    pc.createOffer()
      .then(function(offer) {
        return pc.setLocalDescription(offer).then(function() { return offer; });
      })
      .then(function(offer) {
        return fetch('/cameras/api/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceId: cfg.deviceId,
            offerSdp: offer.sdp
          })
        });
      })
      .then(function(res) {
        if (!res.ok) throw new Error('Server error ' + res.status);
        return res.json();
      })
      .then(function(data) {
        if (data.error) throw new Error(data.error);
        var answerSdp = data.results && data.results.answerSdp;
        if (!answerSdp) throw new Error('No answerSdp in response');
        return pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
      })
      .catch(function(err) {
        console.error('Nest SDM WebRTC error:', err);
        hideLoading(viewport);
        setStatus(camId, 'error', 'WebRTC: ' + err.message);
        scheduleReconnect(camId, 10000);
      });
  }

  // ── Auto-reconnect ───────────────────────────────────────────
  function scheduleReconnect(camId, delayMs) {
    clearReconnect(camId);
    reconnectTimers[camId] = setTimeout(function() {
      startStream(camId);
    }, delayMs);
  }

  function clearReconnect(camId) {
    if (reconnectTimers[camId]) {
      clearTimeout(reconnectTimers[camId]);
      delete reconnectTimers[camId];
    }
  }

  // ── UI helpers ───────────────────────────────────────────────
  function setStatus(camId, state, text) {
    var dot = document.getElementById('dot-' + camId);
    var txt = document.getElementById('status-text-' + camId);
    if (dot) {
      dot.className = 'cam-status-dot ' + state;
      dot.title = text;
    }
    if (txt) txt.textContent = text;
  }

  function hidePlaceholder(camId) {
    var ph = document.getElementById('placeholder-' + camId);
    if (ph) ph.style.display = 'none';
  }

  function showPlaceholder(camId) {
    var ph = document.getElementById('placeholder-' + camId);
    if (ph) ph.style.display = '';
  }

  function showLoading(viewport) {
    if (viewport.querySelector('.cam-loading')) return;
    var div = document.createElement('div');
    div.className = 'cam-loading';
    div.innerHTML = '<div class="cam-spinner"></div>';
    viewport.appendChild(div);
  }

  function hideLoading(viewport) {
    var loading = viewport && viewport.querySelector('.cam-loading');
    if (loading) loading.remove();
  }

  // ── Settings panel ───────────────────────────────────────────
  function openSettings(camId) {
    document.getElementById('settings-overlay').classList.remove('hidden');
    document.getElementById('settings-panel').classList.remove('hidden');
    var tab = camId || currentTab;
    showCamTab(tab, document.querySelector('.cam-tab[data-tab="' + tab + '"]'));
  }

  function closeSettings() {
    document.getElementById('settings-overlay').classList.add('hidden');
    document.getElementById('settings-panel').classList.add('hidden');
  }

  function showCamTab(camId, btn) {
    currentTab = camId;

    // Update tab active state
    document.querySelectorAll('.cam-tab').forEach(function(t) {
      t.classList.remove('active');
    });
    if (btn) btn.classList.add('active');

    // Populate form with saved config
    var cfg = configs[camId] || {};
    document.getElementById('cfg-name').value = cfg.name || '';
    document.getElementById('cfg-type').value = cfg.type || '';
    document.getElementById('cfg-url').value  = cfg.url  || '';

    onStreamTypeChange();

    // Pre-select nest device if saved
    if (cfg.deviceId) {
      var sel = document.getElementById('cfg-nest-device');
      if (sel) sel.value = cfg.deviceId;
    }
  }

  function onStreamTypeChange() {
    var type = document.getElementById('cfg-type').value;
    var urlGroup    = document.getElementById('cfg-url-group');
    var nestGroup   = document.getElementById('cfg-nestsdm-group');
    var hint        = document.getElementById('cfg-url-hint');

    urlGroup.classList.add('hidden');
    nestGroup.classList.add('hidden');

    if (type === 'mjpeg') {
      urlGroup.classList.remove('hidden');
      if (hint) hint.textContent = 'Direct MJPEG URL, e.g. http://192.168.1.100/video.cgi';
    } else if (type === 'hls') {
      urlGroup.classList.remove('hidden');
      if (hint) hint.textContent = 'HLS playlist URL ending in .m3u8';
    } else if (type === 'iframe') {
      urlGroup.classList.remove('hidden');
      if (hint) hint.textContent = 'Web page URL to embed (e.g. your camera\'s viewer page)';
    } else if (type === 'nestsdm') {
      nestGroup.classList.remove('hidden');
      loadNestDevicesIntoSelect();
    }
  }

  function saveCamera() {
    var id   = currentTab;
    var name = document.getElementById('cfg-name').value.trim();
    var type = document.getElementById('cfg-type').value;
    var url  = document.getElementById('cfg-url').value.trim();

    if (!type) {
      alert('Please select a stream type.');
      return;
    }

    if ((type === 'mjpeg' || type === 'hls' || type === 'iframe') && !url) {
      alert('Please enter a stream URL.');
      return;
    }

    var deviceId = '';
    if (type === 'nestsdm') {
      deviceId = document.getElementById('cfg-nest-device').value;
      if (!deviceId) {
        alert('Please select a Nest device.');
        return;
      }
    }

    configs[id] = { name: name || defaultCameraName(id), type: type, url: url, deviceId: deviceId };
    saveConfigs();

    // Update tile label
    var labelEl = document.getElementById('label-' + id);
    if (labelEl) labelEl.textContent = configs[id].name;

    closeSettings();
    startStream(id);
  }

  function clearCamera() {
    var id = currentTab;
    if (!confirm('Clear camera ' + id + ' configuration?')) return;

    stopStream(id);
    clearReconnect(id);
    configs[id] = {};
    saveConfigs();

    setStatus(id, 'disconnected', 'Not configured');
    showPlaceholder(id);

    var labelEl = document.getElementById('label-' + id);
    if (labelEl) labelEl.textContent = defaultCameraName(id);

    closeSettings();
  }

  function defaultCameraName(id) {
    return id <= 3 ? 'Google Camera ' + id : 'Nest Camera ' + (id - 3);
  }

  // ── Refresh all streams ──────────────────────────────────────
  function refreshAll() {
    for (var i = 1; i <= TOTAL_CAMERAS; i++) {
      if (configs[i] && configs[i].type) {
        startStream(i);
      }
    }
  }

  // ── Single-camera fullscreen ─────────────────────────────────
  function toggleFullscreen(camId) {
    if (fullscreenCam) {
      closeFullscreen();
    } else {
      openFullscreen(camId);
    }
  }

  function openFullscreen(camId) {
    var cfg = configs[camId] || {};
    var overlay = document.getElementById('fullscreen-overlay');
    var content = document.getElementById('fullscreen-content');
    var label   = document.getElementById('fullscreen-label');

    overlay.classList.remove('hidden');
    fullscreenCam = camId;

    if (label) label.textContent = cfg.name || defaultCameraName(camId);
    if (!content) return;

    // Clone / create a fresh media element for the fullscreen view
    if (cfg.type === 'iframe') {
      var iframe = document.createElement('iframe');
      iframe.src = cfg.url;
      iframe.allow = 'autoplay; camera';
      iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-presentation');
      content.appendChild(iframe);
    } else if (cfg.type === 'mjpeg') {
      var img = document.createElement('img');
      img.src = cfg.url + (cfg.url.indexOf('?') >= 0 ? '&' : '?') + '_t=' + Date.now();
      img.style.maxWidth = '100%';
      img.style.maxHeight = '100%';
      content.appendChild(img);
    } else {
      // For video streams, move the existing <video> element into the overlay
      var viewport = document.getElementById('viewport-' + camId);
      var video = viewport && viewport.querySelector('video');
      if (video) {
        content._movedVideo = video;
        content._movedVideoParent = viewport;
        content.appendChild(video);
      } else {
        var placeholder = document.createElement('div');
        placeholder.style.color = '#fff';
        placeholder.textContent = 'Stream not active';
        content.appendChild(placeholder);
      }
    }
  }

  function closeFullscreen() {
    var overlay = document.getElementById('fullscreen-overlay');
    var content = document.getElementById('fullscreen-content');

    overlay.classList.add('hidden');

    if (content) {
      // Return moved video to its original viewport
      if (content._movedVideo && content._movedVideoParent) {
        content._movedVideoParent.appendChild(content._movedVideo);
        delete content._movedVideo;
        delete content._movedVideoParent;
      }
      // Remove cloned elements
      while (content.firstChild) { content.removeChild(content.firstChild); }
    }

    fullscreenCam = null;
  }

  // ── Page fullscreen (browser API) ───────────────────────────
  function togglePageFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
    } else {
      document.exitFullscreen && document.exitFullscreen();
    }
  }

  // ── Google Nest SDM API integration ─────────────────────────
  function authorizeNest() {
    // Server initiates OAuth2 flow; opens in same tab (redirect back to /cameras)
    window.location.href = '/cameras/auth';
  }

  function refreshNestDevices() {
    var statusEl = document.getElementById('nest-auth-status');
    showStatus(statusEl, 'info', 'Loading devices…');

    fetch('/cameras/api/devices')
      .then(function(res) { return res.json(); })
      .then(function(data) {
        if (data.error) throw new Error(data.error);
        nestDevices = (data.devices || []).filter(function(d) {
          return d.type && d.type.indexOf('CAMERA') >= 0;
        });
        loadNestDevicesIntoSelect();
        showStatus(statusEl, 'success', 'Found ' + nestDevices.length + ' camera(s)');
      })
      .catch(function(err) {
        showStatus(statusEl, 'error', 'Error: ' + err.message);
      });
  }

  function loadNestDevicesIntoSelect() {
    var sel = document.getElementById('cfg-nest-device');
    if (!sel) return;

    sel.innerHTML = '';

    if (nestDevices.length === 0) {
      var opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '– Authorize Google first –';
      sel.appendChild(opt);
      return;
    }

    nestDevices.forEach(function(device) {
      var opt = document.createElement('option');
      var nameParts = (device.name || '').split('/');
      opt.value = nameParts[nameParts.length - 1]; // device ID is last segment
      var displayName = (device.traits &&
        device.traits['sdm.devices.traits.Info'] &&
        device.traits['sdm.devices.traits.Info'].customName) ||
        opt.value;
      opt.textContent = displayName;
      sel.appendChild(opt);
    });

    // Re-select if saved
    var savedDeviceId = (configs[currentTab] || {}).deviceId;
    if (savedDeviceId) sel.value = savedDeviceId;
  }

  function checkSDMServerStatus() {
    var statusEl = document.getElementById('sdm-server-status');
    if (!statusEl) return;

    fetch(SDM_STATUS_URL)
      .then(function(res) { return res.json(); })
      .then(function(data) {
        if (data.configured) {
          showStatus(statusEl, 'success', 'SDM API configured' + (data.authenticated ? ' & authorized' : ' – sign in needed'));
          if (data.authenticated) {
            refreshNestDevices();
          }
        } else {
          showStatus(statusEl, 'info', 'SDM API not configured (set env vars to enable)');
        }
      })
      .catch(function() {
        // SDM API endpoint not available – that is fine
      });
  }

  // Check if we just returned from Google OAuth
  function checkOAuthReturn() {
    if (window.location.search.indexOf('auth=success') >= 0) {
      var statusEl = document.getElementById('nest-auth-status');
      showStatus(statusEl, 'success', 'Google authorization successful!');
      refreshNestDevices();
      // Clean up URL
      window.history.replaceState({}, '', '/cameras');
    }
  }

  // ── Utility ──────────────────────────────────────────────────
  function showStatus(el, type, msg) {
    if (!el) return;
    el.className = 'status-msg ' + type;
    el.textContent = msg;
  }

  // ── Keyboard shortcuts ───────────────────────────────────────
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
      if (fullscreenCam) { closeFullscreen(); return; }
      closeSettings();
    }
    if (e.key === 'F' || e.key === 'f') {
      togglePageFullscreen();
    }
  });

  // ── Expose public API ────────────────────────────────────────
  return {
    init:                init,
    openSettings:        openSettings,
    closeSettings:       closeSettings,
    showCamTab:          showCamTab,
    onStreamTypeChange:  onStreamTypeChange,
    saveCamera:          saveCamera,
    clearCamera:         clearCamera,
    refreshAll:          refreshAll,
    toggleFullscreen:    toggleFullscreen,
    closeFullscreen:     closeFullscreen,
    togglePageFullscreen: togglePageFullscreen,
    authorizeNest:       authorizeNest,
    refreshNestDevices:  refreshNestDevices
  };

})();

// Bootstrap on DOM ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function() {
    CameraApp.init();
    // check for OAuth return after init
    if (typeof CameraApp._checkOAuthReturn === 'function') {
      CameraApp._checkOAuthReturn();
    }
  });
} else {
  CameraApp.init();
}

// Check OAuth return (needs to run after init – expose via IIFE workaround)
(function checkOAuthReturn() {
  if (window.location.search.indexOf('auth=success') >= 0) {
    var statusEl = document.getElementById('nest-auth-status');
    if (statusEl) {
      statusEl.className = 'status-msg success';
      statusEl.textContent = 'Google authorization successful!';
    }
    window.history.replaceState({}, '', '/cameras');
  }
})();
