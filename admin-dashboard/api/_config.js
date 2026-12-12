/**
 * Server-side validation for the remote app config (mirrors src/store/useRemoteConfigStore.ts
 * in the app, which validates again on the device).
 */

const TOGGLEABLE_SOURCES = ['custom', 'audius', 'hearthis', 'archive', 'jamendo'];
const FEATURED_SOURCES = ['all', 'custom', 'audius', 'hearthis', 'archive', 'jamendo'];
const LEVELS = ['info', 'success', 'warning'];

function text(raw, max, multiline = false) {
  if (typeof raw !== 'string') return '';
  const re = multiline ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g;
  return raw.replace(re, '').trim().slice(0, max);
}

function httpsUrl(raw, { stripPath = false } = {}) {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:' || u.username || u.password || !u.hostname) return null;
    if (stripPath) {
      if (u.search || u.hash) return null;
      return `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
    }
    return u.toString();
  } catch {
    return null;
  }
}

function obj(raw) {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

/** Returns { config } or { error }. */
function validateAppConfig(raw) {
  const input = obj(raw);
  const ann = obj(input.announcement);
  const maint = obj(input.maintenance);
  const feat = obj(input.featured);

  const musicApiUrl = httpsUrl(input.musicApiUrl, { stripPath: true });
  if (musicApiUrl === null) {
    return { error: 'Music API URL must be a plain https:// address (no query string).' };
  }
  const linkUrl = httpsUrl(ann.linkUrl);
  if (linkUrl === null) {
    return { error: 'Announcement link must be an https:// address.' };
  }

  const featuredQuery = text(feat.query, 100);
  if (feat.enabled === true && !featuredQuery) {
    return { error: 'Featured shelf needs a search query.' };
  }
  const annTitle = text(ann.title, 80);
  const annMessage = text(ann.message, 400, true);
  if (ann.enabled === true && !annTitle && !annMessage) {
    return { error: 'Announcement needs a title or a message.' };
  }

  return {
    config: {
      announcement: {
        enabled: ann.enabled === true,
        id: text(ann.id, 64) || `a${Date.now()}`,
        title: annTitle,
        message: annMessage,
        level: LEVELS.includes(ann.level) ? ann.level : 'info',
        linkUrl: linkUrl || null,
        linkLabel: text(ann.linkLabel, 24) || 'Open',
      },
      maintenance: {
        enabled: maint.enabled === true,
        message: text(maint.message, 300, true),
      },
      musicApiUrl: musicApiUrl || '',
      disabledSources: Array.isArray(input.disabledSources)
        ? Array.from(new Set(input.disabledSources.filter((s) => TOGGLEABLE_SOURCES.includes(s))))
        : [],
      downloadsEnabled: input.downloadsEnabled !== false,
      featured: {
        enabled: feat.enabled === true,
        title: text(feat.title, 60) || 'Featured',
        query: featuredQuery,
        source: FEATURED_SOURCES.includes(feat.source) ? feat.source : 'all',
      },
      forceUpdate: input.forceUpdate === true,
    },
  };
}

module.exports = { validateAppConfig, httpsUrl, TOGGLEABLE_SOURCES, FEATURED_SOURCES };
