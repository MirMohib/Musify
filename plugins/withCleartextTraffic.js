const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Enables cleartext HTTP traffic on Android 9+ so live HTTP internet radio streams
 * and local LAN Custom Audio Server URLs can play without network-security blocks.
 */
module.exports = function withCleartextTraffic(config) {
  return withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    if (app) {
      app.$['android:usesCleartextTraffic'] = 'true';
    }
    return mod;
  });
};
