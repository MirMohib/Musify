(() => {
  'use strict';

  const ONLINE_WINDOW_MS = 3 * 60 * 1000; // Heartbeat is every 90s -> Online within 3 mins
  const ACTIVE_24H_MS = 24 * 60 * 60 * 1000;
  const AUTO_REFRESH_MS = 15 * 1000;

  const bootScreen = document.getElementById('boot-screen');
  const loginView = document.getElementById('login-view');
  const dashboardView = document.getElementById('dashboard-view');

  const loginForm = document.getElementById('login-form');
  const emailInput = document.getElementById('admin-email');
  const passwordInput = document.getElementById('admin-password');
  const togglePasswordBtn = document.getElementById('toggle-password-btn');
  const loginSubmitBtn = document.getElementById('login-submit-btn');
  const loginErrorBox = document.getElementById('login-error');

  const lastUpdatedText = document.getElementById('last-updated-text');
  const autoRefreshCheckbox = document.getElementById('auto-refresh-checkbox');
  const refreshBtn = document.getElementById('refresh-btn');
  const exportCsvBtn = document.getElementById('export-csv-btn');
  const logoutBtn = document.getElementById('logout-btn');

  const schemaWarningBox = document.getElementById('schema-warning');
  const schemaWarningText = document.getElementById('schema-warning-text');
  const dashboardErrorBox = document.getElementById('dashboard-error');

  const kpiTotal = document.getElementById('kpi-total');
  const kpiLaunches = document.getElementById('kpi-launches');
  const kpiOnline = document.getElementById('kpi-online');
  const kpiPlaying = document.getElementById('kpi-playing');
  const kpi24h = document.getElementById('kpi-24h');
  const kpiAuthenticated = document.getElementById('kpi-authenticated');
  const kpiPlatforms = document.getElementById('kpi-platforms');

  const filterButtons = Array.from(document.querySelectorAll('.tab-chip'));
  const searchInput = document.getElementById('device-search');
  const tableCountLabel = document.getElementById('table-count-label');
  const devicesTbody = document.getElementById('devices-tbody');
  const devicesTable = document.getElementById('devices-table');
  const emptyState = document.getElementById('empty-state');

  const confirmDialog = document.getElementById('confirm-remove-dialog');
  const confirmDesc = document.getElementById('confirm-remove-desc');
  const cancelRemoveBtn = document.getElementById('cancel-remove-btn');
  const confirmRemoveBtn = document.getElementById('confirm-remove-btn');

  let allDevices = [];
  let activeFilter = 'all';
  let searchQuery = '';
  let refreshTimer = null;
  let pendingDeleteDevice = null;

  function isDeviceOnline(device) {
    const seenMs = Date.parse(device.last_seen_at || '');
    if (!Number.isFinite(seenMs)) return false;
    return Date.now() - seenMs <= ONLINE_WINDOW_MS;
  }

  function isDeviceActive24h(device) {
    const seenMs = Date.parse(device.last_seen_at || '');
    if (!Number.isFinite(seenMs)) return false;
    return Date.now() - seenMs <= ACTIVE_24H_MS;
  }

  function formatRelativeTime(isoString) {
    const ms = Date.parse(isoString || '');
    if (!Number.isFinite(ms)) return 'Unknown';
    const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diffSec < 30) return 'Just now';
    if (diffSec < 60) return `${diffSec}s ago`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDays = Math.floor(diffHr / 24);
    if (diffDays < 30) return `${diffDays}d ago`;
    return new Date(ms).toLocaleDateString();
  }

  function formatShortDate(isoString) {
    const ms = Date.parse(isoString || '');
    if (!Number.isFinite(ms)) return '—';
    return new Date(ms).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function platformBadgeMeta(rawPlatform) {
    const p = String(rawPlatform || 'unknown').toLowerCase();
    if (p === 'android') return { code: 'AND', label: 'Android', cls: 'platform-android' };
    if (p === 'ios') return { code: 'iOS', label: 'iOS', cls: 'platform-ios' };
    if (p === 'windows') return { code: 'WIN', label: 'Windows', cls: 'platform-windows' };
    if (p === 'macos') return { code: 'MAC', label: 'macOS', cls: 'platform-macos' };
    if (p === 'linux') return { code: 'LNX', label: 'Linux', cls: '' };
    if (p === 'web') return { code: 'WEB', label: 'Web', cls: '' };
    return { code: 'DEV', label: rawPlatform || 'Unknown', cls: '' };
  }

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function showView(viewName) {
    bootScreen.hidden = viewName !== 'boot';
    loginView.hidden = viewName !== 'login';
    dashboardView.hidden = viewName !== 'dashboard';

    if (viewName === 'dashboard') {
      syncAutoRefreshTimer();
    } else {
      stopAutoRefreshTimer();
    }
  }

  function stopAutoRefreshTimer() {
    if (refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = null;
    }
  }

  function syncAutoRefreshTimer() {
    stopAutoRefreshTimer();
    if (autoRefreshCheckbox.checked && !dashboardView.hidden) {
      refreshTimer = setInterval(() => {
        if (document.visibilityState === 'visible') {
          fetchFleetDevices({ silent: true });
        }
      }, AUTO_REFRESH_MS);
    }
  }

  function updateKpis(devices) {
    const total = devices.length;
    let onlineCount = 0;
    let playingCount = 0;
    let active24hCount = 0;
    let signedInCount = 0;
    let totalLaunches = 0;
    const platformCounts = {};

    for (const d of devices) {
      const online = isDeviceOnline(d);
      if (online) {
        onlineCount += 1;
        if (d.is_playing && d.now_playing) playingCount += 1;
      }
      if (isDeviceActive24h(d)) active24hCount += 1;
      if (d.user_email) signedInCount += 1;
      totalLaunches += Number(d.launch_count || 1);

      const pMeta = platformBadgeMeta(d.platform);
      platformCounts[pMeta.label] = (platformCounts[pMeta.label] || 0) + 1;
    }

    kpiTotal.textContent = String(total);
    kpiLaunches.textContent = `${totalLaunches.toLocaleString()} total app sessions`;
    kpiOnline.textContent = String(onlineCount);
    kpiPlaying.textContent = `${playingCount} currently streaming audio`;
    kpi24h.textContent = String(active24hCount);
    kpiAuthenticated.textContent = `${signedInCount} signed-in accounts`;

    kpiPlatforms.replaceChildren();
    const entries = Object.entries(platformCounts).sort((a, b) => b[1] - a[1]);
    if (entries.length === 0) {
      kpiPlatforms.appendChild(createEl('span', 'mini-pill', 'No devices yet'));
    } else {
      for (const [label, count] of entries) {
        kpiPlatforms.appendChild(createEl('span', 'mini-pill', `${label}: ${count}`));
      }
    }
  }

  function getFilteredDevices() {
    const q = searchQuery.trim().toLowerCase();
    return allDevices.filter((d) => {
      const plat = String(d.platform || '').toLowerCase();
      if (activeFilter === 'online' && !isDeviceOnline(d)) return false;
      if (
        activeFilter !== 'all' &&
        activeFilter !== 'online' &&
        plat !== activeFilter
      ) {
        return false;
      }

      if (!q) return true;
      const haystack = [
        d.device_name,
        d.device_model,
        d.brand,
        d.platform,
        d.os_name,
        d.os_version,
        d.device_type,
        d.user_name,
        d.user_email,
        d.app_version,
        d.ota_update_id,
        d.ota_channel,
        d.now_playing,
        d.device_id,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });
  }

  function renderTable() {
    const filtered = getFilteredDevices();
    tableCountLabel.textContent = `Registered Devices (${filtered.length} of ${allDevices.length})`;

    devicesTbody.replaceChildren();

    if (filtered.length === 0) {
      devicesTable.hidden = allDevices.length === 0;
      emptyState.hidden = false;
      return;
    }

    devicesTable.hidden = false;
    emptyState.hidden = true;

    const fragment = document.createDocumentFragment();

    for (const d of filtered) {
      const tr = document.createElement('tr');
      const online = isDeviceOnline(d);
      const pMeta = platformBadgeMeta(d.platform);

      // Column 1: Sticky Row Header (Device & Model)
      const th = document.createElement('th');
      th.scope = 'row';
      const devWrap = createEl('div', 'device-cell');
      const badge = createEl('div', `platform-badge ${pMeta.cls}`.trim(), pMeta.code);
      const devText = document.createElement('div');
      devText.appendChild(createEl('span', 'cell-primary', d.device_name || 'Unknown Device'));
      const modelParts = [d.brand, d.device_model]
        .filter((v) => v && v !== d.device_name)
        .join(' • ');
      devText.appendChild(
        createEl('span', 'cell-secondary', modelParts || pMeta.label)
      );
      const shortId = String(d.device_id || '').slice(0, 16);
      const idSpan = createEl('span', 'cell-mono', shortId ? `ID: ${shortId}…` : '');
      idSpan.title = String(d.device_id || '');
      devText.appendChild(idSpan);
      devWrap.append(badge, devText);
      th.appendChild(devWrap);

      // Column 2: Live Status + Now Playing
      const tdStatus = document.createElement('td');
      const statusWrap = document.createElement('div');
      const statusPill = createEl(
        'span',
        `status-badge ${online ? 'status-online' : 'status-offline'}`,
        online
          ? d.is_playing && d.now_playing
            ? 'LIVE • Playing'
            : 'ONLINE'
          : `Offline (${formatRelativeTime(d.last_seen_at)})`
      );
      statusWrap.appendChild(statusPill);
      if (d.now_playing && (online || d.is_playing)) {
        const songEl = createEl('span', 'playing-track', `♫ ${d.now_playing}`);
        songEl.title = String(d.now_playing);
        statusWrap.appendChild(songEl);
      }
      tdStatus.appendChild(statusWrap);

      // Column 3: OS & Form Factor
      const tdOs = document.createElement('td');
      const osWrap = document.createElement('div');
      const osTitle = [d.os_name || pMeta.label, d.os_version].filter(Boolean).join(' ');
      osWrap.appendChild(createEl('span', 'cell-primary', osTitle || pMeta.label));
      osWrap.appendChild(
        createEl('span', 'cell-secondary', `${d.device_type || 'Device'} • ${pMeta.label}`)
      );
      tdOs.appendChild(osWrap);

      // Column 4: User Account
      const tdUser = document.createElement('td');
      const userWrap = document.createElement('div');
      userWrap.appendChild(
        createEl('span', 'cell-primary', d.user_name || (d.user_email ? 'Listener' : 'Guest'))
      );
      userWrap.appendChild(
        createEl('span', 'cell-secondary', d.user_email || 'Guest (Not signed in)')
      );
      tdUser.appendChild(userWrap);

      // Column 5: App & OTA Build
      const tdVersion = document.createElement('td');
      const verWrap = document.createElement('div');
      verWrap.appendChild(
        createEl('span', 'cell-primary', `v${d.app_version || '1.0.0'}`)
      );
      const otaText = d.ota_update_id
        ? d.ota_update_id === 'embedded'
          ? 'Embedded Binary'
          : `OTA ${String(d.ota_update_id).slice(0, 8)}`
        : 'Embedded Binary';
      verWrap.appendChild(createEl('span', 'ota-tag', otaText));
      tdVersion.appendChild(verWrap);

      // Column 6: Last Active / First Seen / Launches
      const tdActivity = document.createElement('td');
      const actWrap = document.createElement('div');
      actWrap.appendChild(
        createEl('span', 'cell-primary', formatRelativeTime(d.last_seen_at))
      );
      actWrap.appendChild(
        createEl(
          'span',
          'cell-secondary',
          `Installed ${formatShortDate(d.first_seen_at)} • ${Number(d.launch_count || 1)} opens`
        )
      );
      tdActivity.appendChild(actWrap);

      // Column 7: Manage
      const tdManage = document.createElement('td');
      const removeBtn = createEl('button', 'remove-row-btn', 'Remove');
      removeBtn.type = 'button';
      removeBtn.addEventListener('click', () => {
        openRemoveDialog(d);
      });
      tdManage.appendChild(removeBtn);

      tr.append(th, tdStatus, tdOs, tdUser, tdVersion, tdActivity, tdManage);
      fragment.appendChild(tr);
    }

    devicesTbody.appendChild(fragment);
  }

  async function fetchFleetDevices(options = {}) {
    if (!options.silent) {
      refreshBtn.disabled = true;
      refreshBtn.textContent = 'Syncing…';
    }

    try {
      const res = await fetch('/api/devices', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });

      if (res.status === 401) {
        showView('login');
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Failed to load devices (${res.status})`);
      }

      dashboardErrorBox.hidden = true;
      if (data.schemaMissing) {
        schemaWarningBox.hidden = false;
        if (data.setupHint) {
          schemaWarningText.textContent = ` ${data.setupHint}`;
        }
      } else {
        schemaWarningBox.hidden = true;
      }

      allDevices = Array.isArray(data.devices) ? data.devices : [];
      updateKpis(allDevices);
      renderTable();

      const nowStr = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      lastUpdatedText.textContent = `Last synced at ${nowStr}`;
    } catch (err) {
      dashboardErrorBox.textContent =
        err instanceof Error ? err.message : 'Unable to reach fleet telemetry endpoint.';
      dashboardErrorBox.hidden = false;
    } finally {
      refreshBtn.disabled = false;
      refreshBtn.textContent = 'Refresh';
    }
  }

  function openRemoveDialog(device) {
    pendingDeleteDevice = device;
    confirmDesc.textContent = `Remove "${device.device_name || device.device_id}" (${
      device.user_email || 'Guest'
    }) from your fleet history? If Musify is opened again on that device, it will re-register automatically.`;
    if (typeof confirmDialog.showModal === 'function') {
      confirmDialog.showModal();
    }
  }

  cancelRemoveBtn.addEventListener('click', () => {
    pendingDeleteDevice = null;
    confirmDialog.close();
  });

  confirmRemoveBtn.addEventListener('click', async () => {
    if (!pendingDeleteDevice) return;
    const targetId = pendingDeleteDevice.device_id;
    confirmRemoveBtn.disabled = true;
    confirmRemoveBtn.textContent = 'Removing…';

    try {
      const res = await fetch('/api/devices', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: targetId }),
      });

      if (res.ok) {
        allDevices = allDevices.filter((d) => d.device_id !== targetId);
        updateKpis(allDevices);
        renderTable();
        confirmDialog.close();
      } else {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload?.error || 'Failed to remove device');
      }
    } catch (err) {
      dashboardErrorBox.textContent =
        err instanceof Error ? err.message : 'Failed to remove device.';
      dashboardErrorBox.hidden = false;
      confirmDialog.close();
    } finally {
      pendingDeleteDevice = null;
      confirmRemoveBtn.disabled = false;
      confirmRemoveBtn.textContent = 'Remove Device';
    }
  });

  function exportCsv() {
    const rows = getFilteredDevices();
    const headers = [
      'Device ID',
      'Platform',
      'Device Name',
      'Brand',
      'Model',
      'OS',
      'OS Version',
      'Form Factor',
      'Status',
      'User Name',
      'User Email',
      'App Version',
      'OTA Update ID',
      'Now Playing',
      'Sessions',
      'First Seen',
      'Last Active',
    ];

    const escapeCsv = (val) => {
      const str = String(val ?? '');
      if (/[",\n\r]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const lines = [headers.join(',')];
    for (const d of rows) {
      lines.push(
        [
          d.device_id,
          d.platform,
          d.device_name,
          d.brand,
          d.device_model,
          d.os_name,
          d.os_version,
          d.device_type,
          isDeviceOnline(d) ? 'Online' : 'Offline',
          d.user_name,
          d.user_email || 'Guest',
          d.app_version,
          d.ota_update_id || 'embedded',
          d.now_playing || '',
          d.launch_count || 1,
          d.first_seen_at,
          d.last_seen_at,
        ]
          .map(escapeCsv)
          .join(',')
      );
    }

    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `musify-devices-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  // Password Show/Hide Toggle
  togglePasswordBtn.addEventListener('click', () => {
    const showing = passwordInput.type === 'text';
    passwordInput.type = showing ? 'password' : 'text';
    togglePasswordBtn.textContent = showing ? 'Show' : 'Hide';
    togglePasswordBtn.setAttribute('aria-pressed', String(!showing));
  });

  // Hardcoded Super Admin Sign-In Handler
  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    loginErrorBox.hidden = true;
    loginSubmitBtn.disabled = true;
    loginSubmitBtn.textContent = 'Signing in…';

    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: emailInput.value.trim(),
          password: passwordInput.value,
        }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.authenticated) {
        throw new Error(payload?.error || 'Invalid Super Admin credentials.');
      }

      passwordInput.value = '';
      showView('dashboard');
      await fetchFleetDevices();
    } catch (err) {
      loginErrorBox.textContent =
        err instanceof Error ? err.message : 'Sign-in failed. Please try again.';
      loginErrorBox.hidden = false;
    } finally {
      loginSubmitBtn.disabled = false;
      loginSubmitBtn.textContent = 'Sign In';
    }
  });

  // Logout
  logoutBtn.addEventListener('click', async () => {
    try {
      await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {
      // Ignore network error on logout
    }
    allDevices = [];
    showView('login');
  });

  // Filters & Search
  for (const btn of filterButtons) {
    btn.addEventListener('click', () => {
      for (const b of filterButtons) b.classList.remove('active');
      btn.classList.add('active');
      activeFilter = btn.dataset.filter || 'all';
      renderTable();
    });
  }

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value || '';
    renderTable();
  });

  autoRefreshCheckbox.addEventListener('change', syncAutoRefreshTimer);
  refreshBtn.addEventListener('click', () => fetchFleetDevices());
  exportCsvBtn.addEventListener('click', exportCsv);

  // Initial Session Check
  (async () => {
    try {
      const res = await fetch('/api/login', {
        method: 'GET',
        credentials: 'same-origin',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.authenticated) {
        showView('dashboard');
        await fetchFleetDevices();
        return;
      }
    } catch {
      // Fall back to login view
    }
    showView('login');
  })();
})();
