(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  // Dark-surface steps from the dashboard palette (series blue + reserved status colors).
  const COLORS = {
    series: '#338ced',
    surface: '#0f0f12',
    grid: '#232329',
    axis: '#6e6e77',
    good: '#0aac23',
    warning: '#fbb315',
    critical: '#dc3c3d',
  };

  const state = {
    panel: 'devices',
    days: { analytics: 30, insights: 7, health: 7 },
    loaded: {},
    config: null,
    lastProbe: null,
  };

  const navTabs = Array.from(document.querySelectorAll('.nav-tab'));
  const panelEls = {
    devices: document.getElementById('panel-devices'),
    analytics: document.getElementById('panel-analytics'),
    insights: document.getElementById('panel-insights'),
    health: document.getElementById('panel-health'),
    control: document.getElementById('panel-control'),
  };
  const refreshBtn = document.getElementById('refresh-btn');
  const tooltip = document.getElementById('chart-tooltip');

  // ------------------------------------------------------------------ helpers

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svg(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, String(v));
    return node;
  }

  const fmtNum = (n) => Number(n || 0).toLocaleString();
  const fmtPct = (num, den) => (den > 0 ? `${Math.round((num / den) * 100)}%` : '—');

  function fmtDay(iso) {
    const d = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return String(iso || '');
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  }

  function relTime(iso) {
    const ms = Date.parse(iso || '');
    if (!Number.isFinite(ms)) return '—';
    const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (s < 60) return 'just now';
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const days = Math.floor(h / 24);
    return days < 30 ? `${days}d ago` : new Date(ms).toLocaleDateString();
  }

  const PLATFORM_LABELS = {
    android: 'Android',
    ios: 'iOS',
    windows: 'Windows',
    macos: 'macOS',
    linux: 'Linux',
    web: 'Web',
  };
  const SOURCE_LABELS = {
    custom: 'Musify API',
    audius: 'Audius',
    hearthis: 'HearThis',
    archive: 'Internet Archive',
    jamendo: 'Jamendo',
  };

  async function api(path, options = {}) {
    const res = await fetch(path, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
      ...options,
    });
    if (res.status === 401) {
      window.location.reload();
      throw new Error('Signed out.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  function panelStatus(name, message) {
    const box = panelEls[name] && panelEls[name].querySelector('.panel-status');
    if (!box) return;
    box.textContent = message || '';
    box.hidden = !message;
  }

  function schemaCheck(name, data) {
    if (data && data.schemaMissing) {
      panelStatus(
        name,
        data.setupHint || 'Run supabase/dashboard_features.sql once in the Supabase SQL Editor.'
      );
      return true;
    }
    return false;
  }

  function emptyNote(container, text) {
    container.replaceChildren(el('p', 'muted', text));
  }

  // ------------------------------------------------------------------ tooltip

  function showTip(lines, clientX, clientY) {
    tooltip.replaceChildren(...lines.map((line, i) => el(i === 0 ? 'strong' : 'span', null, line)));
    tooltip.hidden = false;
    const pad = 14;
    const rect = tooltip.getBoundingClientRect();
    let left = clientX + pad;
    let top = clientY - rect.height - pad;
    if (left + rect.width > window.innerWidth - 8) left = clientX - rect.width - pad;
    if (top < 8) top = clientY + pad;
    tooltip.style.left = `${Math.round(left)}px`;
    tooltip.style.top = `${Math.round(top)}px`;
  }

  function hideTip() {
    tooltip.hidden = true;
  }

  // ------------------------------------------------------------------ charts

  /** Rounds the y-axis top up so the 4 gridlines land on round numbers. */
  function niceMax(value) {
    if (value <= 4) return 4;
    const raw = value / 4;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw) || raw;
    return Math.max(4, step >= 1 ? Math.ceil(step) * 4 : step * 4);
  }

  function dataTable(points, valueLabel) {
    const details = el('details', 'chart-data');
    details.appendChild(el('summary', null, 'Show data'));
    const table = el('table', 'mini-table');
    const head = el('tr');
    head.append(el('th', null, 'Day'), el('th', null, valueLabel));
    table.appendChild(head);
    for (const p of points) {
      const tr = el('tr');
      tr.append(el('td', null, fmtDay(p.day)), el('td', null, fmtNum(p.value)));
      table.appendChild(tr);
    }
    details.appendChild(table);
    return details;
  }

  function buildFrame(container, points) {
    const width = Math.max(320, container.clientWidth || 520);
    const height = 220;
    const m = { l: 40, r: 12, t: 12, b: 28 };
    const innerW = width - m.l - m.r;
    const innerH = height - m.t - m.b;
    const maxVal = niceMax(Math.max(0, ...points.map((p) => p.value)));
    const root = svg('svg', {
      viewBox: `0 0 ${width} ${height}`,
      width: '100%',
      height,
      role: 'img',
    });

    for (let i = 0; i <= 4; i += 1) {
      const v = (maxVal / 4) * i;
      const y = m.t + innerH - (v / maxVal) * innerH;
      root.appendChild(svg('line', { x1: m.l, x2: width - m.r, y1: y, y2: y, stroke: COLORS.grid, 'stroke-width': 1 }));
      const label = svg('text', { x: m.l - 8, y: y + 4, 'text-anchor': 'end', class: 'axis-label' });
      label.textContent = fmtNum(Math.round(v));
      root.appendChild(label);
    }

    const n = points.length;
    const tickIdx = n <= 1 ? [0] : [0, Math.floor((n - 1) / 2), n - 1];
    return { root, width, height, m, innerW, innerH, maxVal, n, tickIdx };
  }

  function drawXTicks(frame, points, xOf) {
    for (const i of new Set(frame.tickIdx)) {
      if (!points[i]) continue;
      const t = svg('text', {
        x: xOf(i),
        y: frame.height - 8,
        'text-anchor': i === 0 ? 'start' : i === frame.n - 1 ? 'end' : 'middle',
        class: 'axis-label',
      });
      t.textContent = fmtDay(points[i].day);
      frame.root.appendChild(t);
    }
  }

  function lineChart(container, points, unit) {
    container.replaceChildren();
    if (points.length === 0 || points.every((p) => !p.value)) {
      emptyNote(container, 'No data yet. It fills in as devices open the updated app.');
      return;
    }
    const f = buildFrame(container, points);
    const xOf = (i) => f.m.l + (f.n <= 1 ? f.innerW / 2 : (i / (f.n - 1)) * f.innerW);
    const yOf = (v) => f.m.t + f.innerH - (v / f.maxVal) * f.innerH;

    const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.value).toFixed(1)}`).join(' ');
    f.root.appendChild(svg('path', { d, fill: 'none', stroke: COLORS.series, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    drawXTicks(f, points, xOf);

    const cross = svg('line', { y1: f.m.t, y2: f.m.t + f.innerH, stroke: COLORS.axis, 'stroke-width': 1, visibility: 'hidden' });
    const dot = svg('circle', { r: 5, fill: COLORS.series, stroke: COLORS.surface, 'stroke-width': 2, visibility: 'hidden' });
    const hit = svg('rect', { x: f.m.l, y: f.m.t, width: f.innerW, height: f.innerH, fill: 'transparent' });
    f.root.append(cross, dot, hit);

    hit.addEventListener('mousemove', (ev) => {
      const box = f.root.getBoundingClientRect();
      const scale = f.width / box.width;
      const x = (ev.clientX - box.left) * scale;
      const idx = Math.max(0, Math.min(f.n - 1, Math.round(((x - f.m.l) / f.innerW) * (f.n - 1))));
      const p = points[idx];
      cross.setAttribute('x1', xOf(idx));
      cross.setAttribute('x2', xOf(idx));
      cross.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', xOf(idx));
      dot.setAttribute('cy', yOf(p.value));
      dot.setAttribute('visibility', 'visible');
      showTip([fmtDay(p.day), `${fmtNum(p.value)} ${unit}`], ev.clientX, ev.clientY);
    });
    hit.addEventListener('mouseleave', () => {
      cross.setAttribute('visibility', 'hidden');
      dot.setAttribute('visibility', 'hidden');
      hideTip();
    });

    const latest = points[points.length - 1];
    f.root.setAttribute('aria-label', `${unit} per day. Latest ${fmtDay(latest.day)}: ${latest.value}.`);
    container.append(f.root, dataTable(points, unit));
  }

  function barChart(container, points, unit) {
    container.replaceChildren();
    if (points.length === 0 || points.every((p) => !p.value)) {
      emptyNote(container, 'No new installs in this period.');
      return;
    }
    const f = buildFrame(container, points);
    const slot = f.innerW / f.n;
    const gap = 2;
    const barW = Math.max(2, slot - gap);
    const xOf = (i) => f.m.l + i * slot + slot / 2;
    const baseY = f.m.t + f.innerH;

    points.forEach((p, i) => {
      const h = (p.value / f.maxVal) * f.innerH;
      const x = f.m.l + i * slot + gap / 2;
      if (h > 0) {
        const r = Math.min(4, barW / 2, h);
        const top = baseY - h;
        f.root.appendChild(svg('path', {
          d: `M${x},${baseY} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${baseY} Z`,
          fill: COLORS.series,
        }));
      }
      const hit = svg('rect', { x: f.m.l + i * slot, y: f.m.t, width: slot, height: f.innerH, fill: 'transparent' });
      hit.addEventListener('mousemove', (ev) => showTip([fmtDay(p.day), `${fmtNum(p.value)} ${unit}`], ev.clientX, ev.clientY));
      hit.addEventListener('mouseleave', hideTip);
      f.root.appendChild(hit);
    });
    drawXTicks(f, points, xOf);
    const total = points.reduce((s, p) => s + p.value, 0);
    f.root.setAttribute('aria-label', `${fmtNum(total)} ${unit} in this period.`);
    container.append(f.root, dataTable(points, unit));
  }

  /** Horizontal magnitude bars (HTML). rows: {label, value, sub, badge} */
  function barList(container, rows, emptyText) {
    container.replaceChildren();
    if (rows.length === 0) {
      emptyNote(container, emptyText);
      return;
    }
    const total = rows.reduce((s, r) => s + r.value, 0);
    const max = Math.max(...rows.map((r) => r.value), 1);
    for (const r of rows) {
      const row = el('div', 'bar-row');
      row.title = `${r.label}: ${fmtNum(r.value)} (${fmtPct(r.value, total)})`;
      const labelWrap = el('div', 'bar-label');
      labelWrap.appendChild(el('span', 'bar-name', r.label));
      if (r.badge) labelWrap.appendChild(el('span', 'badge-new', r.badge));
      if (r.sub) labelWrap.appendChild(el('span', 'bar-sub', r.sub));
      const track = el('div', 'bar-track');
      const fill = el('div', 'bar-fill');
      fill.style.width = `${Math.max(1.5, (r.value / max) * 100)}%`;
      track.appendChild(fill);
      const value = el('span', 'bar-value', `${fmtNum(r.value)} · ${fmtPct(r.value, total)}`);
      row.append(labelWrap, track, value);
      container.appendChild(row);
    }
  }

  /**
   * Ranked table. columns: [{label, render(row) -> string|Node, className, bar: key}]
   */
  function rankTable(container, columns, rows, emptyText) {
    container.replaceChildren();
    if (rows.length === 0) {
      emptyNote(container, emptyText);
      return;
    }
    const barCol = columns.find((c) => c.bar);
    const max = barCol ? Math.max(...rows.map((r) => Number(r[barCol.bar]) || 0), 1) : 1;
    const wrap = el('div', 'rank-wrap');
    const table = el('table', 'rank');
    const thead = el('thead');
    const htr = el('tr');
    htr.appendChild(el('th', 'num-col', '#'));
    for (const c of columns) htr.appendChild(el('th', c.className || null, c.label));
    thead.appendChild(htr);
    const tbody = el('tbody');
    rows.forEach((r, i) => {
      const tr = el('tr');
      tr.appendChild(el('td', 'num-col muted', i + 1));
      for (const c of columns) {
        const td = el('td', c.className || null);
        const content = c.render(r);
        if (content instanceof Node) td.appendChild(content);
        else td.textContent = content;
        if (c.bar) {
          const track = el('div', 'inline-bar');
          const fill = el('div', 'inline-bar-fill');
          fill.style.width = `${Math.max(2, ((Number(r[c.bar]) || 0) / max) * 100)}%`;
          track.appendChild(fill);
          td.appendChild(track);
        }
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    });
    table.append(thead, tbody);
    wrap.appendChild(table);
    container.appendChild(wrap);
  }

  function twoLine(primary, secondary) {
    const box = el('div');
    box.appendChild(el('span', 'cell-primary', primary));
    if (secondary) box.appendChild(el('span', 'cell-secondary', secondary));
    return box;
  }

  function statusPill(level, label) {
    const icons = { good: '✓', warning: '!', critical: '✕', none: '–' };
    const pill = el('span', `health-pill health-${level}`);
    pill.append(el('span', 'health-icon', icons[level] || '–'), el('span', null, label));
    return pill;
  }

  function setKpi(panel, key, value) {
    const node = panelEls[panel].querySelector(`[data-kpi="${key}"]`);
    if (node) node.textContent = value;
  }

  // ------------------------------------------------------------------ analytics

  async function loadAnalytics() {
    panelStatus('analytics', '');
    const data = await api(`/api/analytics?days=${state.days.analytics}`);
    if (schemaCheck('analytics', data)) return;
    const a = data.analytics || {};
    setKpi('analytics', 'dau', fmtNum(a.dau));
    setKpi('analytics', 'wau', fmtNum(a.wau));
    setKpi('analytics', 'mau', fmtNum(a.mau));
    const ret = a.retention || {};
    if (ret.cohort > 0) {
      setKpi('analytics', 'd1', fmtPct(ret.day1, ret.cohort));
      setKpi('analytics', 'd7', fmtPct(ret.day7, ret.cohort));
      setKpi('analytics', 'cohort', `of ${fmtNum(ret.cohort)} new devices`);
    } else {
      setKpi('analytics', 'd1', '—');
      setKpi('analytics', 'd7', '—');
      setKpi('analytics', 'cohort', 'needs 7+ days of data');
    }

    const daily = Array.isArray(a.daily) ? a.daily : [];
    lineChart(document.getElementById('chart-active'), daily.map((d) => ({ day: d.day, value: d.active })), 'active devices');
    barChart(document.getElementById('chart-installs'), daily.map((d) => ({ day: d.day, value: d.newInstalls })), 'new installs');

    barList(
      document.getElementById('list-platforms'),
      (a.platforms || []).map((p) => ({ label: PLATFORM_LABELS[p.platform] || p.platform, value: p.devices })),
      'No active devices in the last 30 days.'
    );

    const ota = Array.isArray(a.ota) ? a.ota : [];
    const realUpdates = ota.filter((o) => o.updateId !== 'base' && o.updateId !== 'embedded' && o.firstSeen);
    const newest = realUpdates.reduce((best, o) => (!best || o.firstSeen > best.firstSeen ? o : best), null);
    barList(
      document.getElementById('list-ota'),
      ota.map((o) => ({
        label:
          o.updateId === 'base' || o.updateId === 'embedded'
            ? 'Original build (no OTA yet)'
            : `Update ${String(o.updateId).slice(0, 8)}`,
        value: o.devices,
        badge: newest && o.updateId === newest.updateId ? 'Newest' : '',
        sub: o.firstSeen ? `first seen ${fmtDay(o.firstSeen)}` : '',
      })),
      'No devices reported in the last 7 days.'
    );
  }

  // ------------------------------------------------------------------ insights

  async function loadInsights() {
    panelStatus('insights', '');
    const data = await api(`/api/insights?days=${state.days.insights}`);
    if (schemaCheck('insights', data)) return;
    const s = data.insights || {};
    setKpi('insights', 'plays', fmtNum(s.totalPlays));
    setKpi('insights', 'searches', fmtNum(s.totalSearches));
    setKpi('insights', 'missing', fmtNum((s.missingSearches || []).reduce((n, m) => n + m.zeroResults, 0)));

    rankTable(
      document.getElementById('table-tracks'),
      [
        { label: 'Song', render: (r) => twoLine(r.title || 'Untitled', r.artist || '') },
        { label: 'Source', render: (r) => SOURCE_LABELS[r.source] || r.source || '—', className: 'hide-sm' },
        { label: 'Plays', render: (r) => fmtNum(r.plays), bar: 'plays', className: 'metric-col' },
      ],
      s.topTracks || [],
      'No plays recorded yet.'
    );
    rankTable(
      document.getElementById('table-artists'),
      [
        { label: 'Artist', render: (r) => r.artist },
        { label: 'Songs', render: (r) => fmtNum(r.tracks), className: 'hide-sm' },
        { label: 'Plays', render: (r) => fmtNum(r.plays), bar: 'plays', className: 'metric-col' },
      ],
      s.topArtists || [],
      'No plays recorded yet.'
    );
    rankTable(
      document.getElementById('table-searches'),
      [
        { label: 'Search', render: (r) => r.query },
        { label: 'Times', render: (r) => fmtNum(r.searches), bar: 'searches', className: 'metric-col' },
      ],
      s.topSearches || [],
      'No searches recorded yet.'
    );
    rankTable(
      document.getElementById('table-missing'),
      [
        { label: 'Search', render: (r) => r.query },
        { label: 'Not found', render: (r) => `${fmtNum(r.zeroResults)} of ${fmtNum(r.searches)}`, bar: 'zeroResults', className: 'metric-col' },
      ],
      s.missingSearches || [],
      'Every search found something. Nice.'
    );
  }

  // ------------------------------------------------------------------ health

  function renderProbe(container, probe) {
    container.replaceChildren();
    if (!probe) return;
    const head = el('div', 'probe-head');
    head.append(
      statusPill(probe.ok ? 'good' : 'critical', probe.ok ? 'Working' : 'Problem found'),
      el('span', 'cell-mono', probe.url),
      el('span', 'muted', `checked ${relTime(probe.checkedAt)}`)
    );
    container.appendChild(head);
    const list = el('div', 'probe-checks');
    for (const c of probe.checks || []) {
      const row = el('div', 'probe-row');
      const detail = c.error
        ? c.error
        : [c.status ? `HTTP ${c.status}` : '', c.items !== undefined ? `${c.items} item(s)` : '', c.contentType || '']
            .filter(Boolean)
            .join(' · ');
      row.append(
        el('span', 'probe-name', c.name),
        statusPill(c.ok ? 'good' : 'critical', c.ok ? 'OK' : 'Failed'),
        el('span', 'probe-ms', c.ms !== null && c.ms !== undefined ? `${fmtNum(c.ms)} ms` : '—'),
        el('span', 'muted', detail)
      );
      list.appendChild(row);
    }
    container.appendChild(list);
  }

  function successLevel(ok, fail) {
    const total = ok + fail;
    if (total === 0) return { level: 'none', label: 'No data' };
    const rate = ok / total;
    if (rate >= 0.95) return { level: 'good', label: `${Math.round(rate * 100)}% · Healthy` };
    if (rate >= 0.8) return { level: 'warning', label: `${Math.round(rate * 100)}% · Degraded` };
    return { level: 'critical', label: `${Math.round(rate * 100)}% · Failing` };
  }

  function renderErrors(errors, resolvedCount) {
    const list = document.getElementById('errors-list');
    document.getElementById('errors-note').textContent =
      `${errors.length} open${resolvedCount ? ` · ${resolvedCount} resolved` : ''}`;
    list.replaceChildren();
    if (errors.length === 0) {
      emptyNote(list, 'No open crash reports.');
      return;
    }
    for (const e of errors) {
      const item = el('details', 'error-item');
      const summary = el('summary');
      summary.appendChild(el('span', 'error-message', e.message));
      const meta = [
        e.kind,
        PLATFORM_LABELS[e.platform] || e.platform,
        e.app_version ? `v${e.app_version}` : '',
        e.ota_update_id ? `OTA ${String(e.ota_update_id).slice(0, 8)}` : '',
        `${fmtNum(e.occurrences)}×`,
        `last ${relTime(e.last_seen_at)}`,
      ].filter(Boolean).join(' · ');
      summary.appendChild(el('span', 'error-meta', meta));
      item.appendChild(summary);
      if (e.stack) item.appendChild(el('pre', 'error-stack', e.stack));
      const actions = el('div', 'error-actions');
      const resolveBtn = el('button', 'secondary-btn', 'Mark resolved');
      resolveBtn.type = 'button';
      resolveBtn.addEventListener('click', () => errorAction('PATCH', { fingerprint: e.fingerprint, resolved: true }));
      const deleteBtn = el('button', 'remove-row-btn', 'Delete');
      deleteBtn.type = 'button';
      deleteBtn.addEventListener('click', () => errorAction('DELETE', { fingerprint: e.fingerprint }));
      actions.append(resolveBtn, deleteBtn);
      item.appendChild(actions);
      list.appendChild(item);
    }
  }

  async function errorAction(method, body) {
    try {
      await api('/api/errors', { method, body: JSON.stringify(body) });
      await loadHealth(false);
    } catch (err) {
      panelStatus('health', err.message);
    }
  }

  async function loadHealth(withProbe) {
    panelStatus('health', '');
    const data = await api(`/api/health?days=${state.days.health}${withProbe ? '&probe=1' : ''}`);
    if (data.probe) {
      state.lastProbe = data.probe;
      renderProbe(document.getElementById('probe-result'), data.probe);
    }
    if (schemaCheck('health', data) || !data.health) return;
    const h = data.health;
    rankTable(
      document.getElementById('table-sources'),
      [
        { label: 'Source', render: (r) => SOURCE_LABELS[r.source] || r.source },
        {
          label: 'Playback success',
          render: (r) => {
            const s = successLevel(r.streamOk, r.streamFail);
            return statusPill(s.level, s.label);
          },
        },
        { label: 'Played', render: (r) => fmtNum(r.streamOk), className: 'metric-col' },
        { label: 'Failed', render: (r) => fmtNum(r.streamFail), className: 'metric-col' },
        { label: 'Search errors', render: (r) => `${fmtNum(r.searchFail)} of ${fmtNum(r.searchOk + r.searchFail)}`, className: 'metric-col hide-sm' },
      ],
      h.sources || [],
      'No playback data yet.'
    );
    renderErrors(h.errors || [], h.resolvedErrors || 0);
  }

  // ------------------------------------------------------------------ control

  const form = document.getElementById('config-form');
  const field = (name) => form.elements.namedItem(name);
  const SOURCE_KEYS = ['custom', 'audius', 'hearthis', 'archive', 'jamendo'];

  function fillForm(cfg) {
    const a = cfg.announcement || {};
    field('announcementEnabled').checked = Boolean(a.enabled);
    field('announcementTitle').value = a.title || '';
    field('announcementLevel').value = a.level || 'info';
    field('announcementMessage').value = a.message || '';
    field('announcementLinkUrl').value = a.linkUrl || '';
    field('announcementLinkLabel').value = a.linkLabel && a.linkLabel !== 'Open' ? a.linkLabel : '';
    field('maintenanceEnabled').checked = Boolean(cfg.maintenance && cfg.maintenance.enabled);
    field('maintenanceMessage').value = (cfg.maintenance && cfg.maintenance.message) || '';
    field('musicApiUrl').value = cfg.musicApiUrl || '';
    const disabled = new Set(cfg.disabledSources || []);
    for (const key of SOURCE_KEYS) field(`source-${key}`).checked = !disabled.has(key);
    field('downloadsEnabled').checked = cfg.downloadsEnabled !== false;
    const f = cfg.featured || {};
    field('featuredEnabled').checked = Boolean(f.enabled);
    field('featuredTitle').value = f.title && f.title !== 'Featured' ? f.title : '';
    field('featuredQuery').value = f.query || '';
    field('featuredSource').value = f.source || 'all';
    field('forceUpdate').checked = Boolean(cfg.forceUpdate);
  }

  function readForm() {
    const prev = (state.config && state.config.announcement) || {};
    const title = field('announcementTitle').value.trim();
    const message = field('announcementMessage').value.trim();
    const contentChanged = title !== (prev.title || '') || message !== (prev.message || '');
    return {
      announcement: {
        enabled: field('announcementEnabled').checked,
        id: contentChanged || !prev.id ? `a${Date.now()}` : prev.id,
        title,
        message,
        level: field('announcementLevel').value,
        linkUrl: field('announcementLinkUrl').value.trim() || null,
        linkLabel: field('announcementLinkLabel').value.trim() || 'Open',
      },
      maintenance: {
        enabled: field('maintenanceEnabled').checked,
        message: field('maintenanceMessage').value.trim(),
      },
      musicApiUrl: field('musicApiUrl').value.trim(),
      disabledSources: SOURCE_KEYS.filter((k) => !field(`source-${k}`).checked),
      downloadsEnabled: field('downloadsEnabled').checked,
      featured: {
        enabled: field('featuredEnabled').checked,
        title: field('featuredTitle').value.trim() || 'Featured',
        query: field('featuredQuery').value.trim(),
        source: field('featuredSource').value,
      },
      forceUpdate: field('forceUpdate').checked,
    };
  }

  function setConfigUpdated(iso) {
    document.getElementById('config-updated').textContent = iso ? `Last published ${relTime(iso)}` : 'Not published yet';
  }

  function flash(id, message) {
    const ok = document.getElementById('config-saved');
    const bad = document.getElementById('config-error');
    ok.hidden = true;
    bad.hidden = true;
    if (!message) return;
    const box = document.getElementById(id);
    box.textContent = message;
    box.hidden = false;
  }

  async function loadControl() {
    panelStatus('control', '');
    flash(null);
    const data = await api('/api/config');
    if (schemaCheck('control', data)) return;
    state.config = data.config;
    fillForm(data.config);
    setConfigUpdated(data.updatedAt);
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const saveBtn = document.getElementById('save-config-btn');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Publishing…';
    flash(null);
    try {
      const data = await api('/api/config', { method: 'PUT', body: JSON.stringify({ config: readForm() }) });
      state.config = data.config;
      fillForm(data.config);
      setConfigUpdated(data.updatedAt);
      flash('config-saved', 'Published. Apps pick this up on next launch or when reopened (within ~5 minutes).');
    } catch (err) {
      flash('config-error', err.message);
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save & publish';
    }
  });

  document.getElementById('reset-config-btn').addEventListener('click', () => {
    if (state.config) fillForm(state.config);
    flash(null);
  });

  document.getElementById('test-api-btn').addEventListener('click', async () => {
    const btn = document.getElementById('test-api-btn');
    const out = document.getElementById('test-api-result');
    const url = field('musicApiUrl').value.trim();
    btn.disabled = true;
    btn.textContent = 'Testing…';
    try {
      const data = await api(`/api/health?probe=only&url=${encodeURIComponent(url)}`);
      renderProbe(out, data.probe);
    } catch (err) {
      out.replaceChildren(el('p', 'muted', err.message));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Test';
    }
  });

  // ------------------------------------------------------------------ navigation

  const loaders = {
    analytics: () => loadAnalytics(),
    insights: () => loadInsights(),
    health: () => loadHealth(!state.lastProbe),
    control: () => loadControl(),
  };

  async function loadPanel(name) {
    const loader = loaders[name];
    if (!loader) return;
    try {
      await loader();
      state.loaded[name] = true;
    } catch (err) {
      panelStatus(name, err instanceof Error ? err.message : 'Failed to load.');
    }
  }

  function showPanel(name) {
    state.panel = name;
    hideTip();
    for (const [key, node] of Object.entries(panelEls)) {
      if (node) node.hidden = key !== name;
    }
    for (const tab of navTabs) {
      const active = tab.dataset.panel === name;
      tab.classList.toggle('active', active);
      if (active) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
    for (const node of document.querySelectorAll('[data-devices-only]')) {
      node.hidden = name !== 'devices';
    }
    if (!state.loaded[name]) loadPanel(name);
  }

  for (const tab of navTabs) {
    tab.addEventListener('click', () => showPanel(tab.dataset.panel));
  }

  for (const group of document.querySelectorAll('[data-range-for]')) {
    const panel = group.dataset.rangeFor;
    for (const chip of group.querySelectorAll('[data-days]')) {
      chip.addEventListener('click', () => {
        for (const c of group.querySelectorAll('[data-days]')) c.classList.remove('active');
        chip.classList.add('active');
        state.days[panel] = Number(chip.dataset.days);
        loadPanel(panel);
      });
    }
  }

  document.getElementById('run-probe-btn').addEventListener('click', async () => {
    const btn = document.getElementById('run-probe-btn');
    btn.disabled = true;
    btn.textContent = 'Checking…';
    try {
      await loadHealth(true);
    } catch (err) {
      panelStatus('health', err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Run check';
    }
  });

  document.getElementById('clear-resolved-btn').addEventListener('click', () =>
    errorAction('DELETE', { scope: 'resolved' })
  );

  // The shared Refresh button reloads whichever panel is open (Devices is handled by app.js).
  refreshBtn.addEventListener('click', () => {
    if (state.panel !== 'devices') loadPanel(state.panel);
  });

  document.getElementById('logout-btn').addEventListener('click', () => {
    state.loaded = {};
    state.config = null;
    state.lastProbe = null;
    showPanel('devices');
  });

  // Redraw charts on resize (they size to their card).
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (state.panel === 'analytics' && state.loaded.analytics) loadPanel('analytics');
    }, 250);
  });
})();
