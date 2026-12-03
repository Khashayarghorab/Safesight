const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../public/safesight-analytics.js'), 'utf8');
function browser(host = 'app.safesight.ca', pathname = '/p/private-project/assistant', preferences = {}) {
  const listeners = {};
  const scripts = [];
  const window = { location: { hostname: host, pathname, origin: 'https://' + host },
    addEventListener: (name, fn) => { listeners[name] = fn; } };
  const document = { referrer: 'https://example.test/private?email=secret@example.test',
    head: { appendChild: (script) => scripts.push(script) }, createElement: () => ({}),
    addEventListener: (name, fn) => { listeners[name] = fn; } };
  vm.runInNewContext(source, { window, document, navigator: preferences, URL, Element: class Element {} });
  return { window, scripts, listeners, config: window.posthog?._i[0][1] };
}
test('anonymous settings disable replay, automatic collection, profiles and flags', () => {
  const { config, scripts } = browser();
  for (const key of ['autocapture', 'capture_pageview', 'capture_pageleave', 'capture_exceptions', 'capture_heatmaps', 'capture_performance']) assert.equal(config[key], false);
  assert.equal(config.disable_session_recording, true);
  assert.equal(config.person_profiles, 'never');
  assert.equal(config.cookieless_mode, 'always');
  assert.equal(config.advanced_disable_feature_flags, true);
  assert.equal(scripts[0].src, 'https://us-assets.i.posthog.com/static/array.js');
});
test('rebuilds app events without content, identifiers, raw URLs or SDK person properties', () => {
  const { config } = browser();
  const filtered = config.before_send({ event: 'report_submitted', properties: {
    email: 'secret@example.test', project_id: 'private-project', description: 'confidential hazard',
    transcript: 'confidential words', $current_url: 'https://app.safesight.ca/p/private-project/assistant?token=secret',
    $set: { name: 'Private Name' }, $initial_referrer: 'https://private.test/path?token=secret',
    distinct_id: '$posthog_cookieless', input_mode: 'voice', duration_ms: 1523.4
  } });
  const encoded = JSON.stringify(filtered);
  for (const forbidden of ['secret', 'private-project', 'confidential', 'Private Name', '$set', '$initial_referrer']) assert.ok(!encoded.includes(forbidden), forbidden);
  assert.equal(filtered.properties.page, '/p/:project/assistant');
  assert.equal(filtered.properties.duration_ms, 1523);
  assert.equal(filtered.properties.distinct_id, '$posthog_cookieless');
  assert.equal(filtered.properties.token, 'phc_rfkckTUCYKfyCj79cDn8oEZaK9tGKcWBf8eRK7yCeP7g');
  assert.equal(filtered.properties.$cookieless_mode, true);
  assert.equal(filtered.properties.$epp, false);
  const topLevel = config.before_send({ event: '$pageview', $set: { email: 'private@example.test' }, properties: {} });
  assert.ok(!JSON.stringify(topLevel).includes('private@example.test'));
});
test('only approved event names and error categories pass', () => {
  const { config } = browser();
  assert.equal(config.before_send({ event: '$autocapture', properties: {} }), null);
  assert.equal(config.before_send({ event: '$identify', properties: {} }), null);
  const error = config.before_send({ event: '$exception', properties: { error_code: 'private error message', $exception_list: [{ value: 'private error message' }] } });
  assert.equal(error.properties.error_code, 'unexpected_error');
  assert.ok(!JSON.stringify(error).includes('private error message'));
});
test('private route segments are never reported', () => {
  for (const route of ['/records/secret', '/checklists/secret', '/p/secret/setup/workflows/private-name', '/unknown/secret']) {
    const { config } = browser('app.safesight.ca', route);
    const event = config.before_send({ event: '$pageview', properties: {} });
    assert.ok(!JSON.stringify(event).includes('secret'));
    assert.ok(!JSON.stringify(event).includes('private-name'));
  }
});
test('website traffic sources contain only a hostname and never inquiry text', () => {
  const { config } = browser('safesight.ca', '/contact/');
  const event = config.before_send({ event: 'inquiry_prepared', properties: { message: 'private message' } });
  assert.equal(event.properties.$referring_domain, 'example.test');
  assert.ok(!JSON.stringify(event).includes('private'));
});
test('preview hosts and privacy signals prevent loading analytics', () => {
  for (const [host, prefs] of [['localhost', {}], ['preview.vercel.app', {}], ['safesight.ca', { doNotTrack: '1' }], ['app.safesight.ca', { globalPrivacyControl: true }]]) {
    const { scripts, window } = browser(host, '/', prefs);
    assert.equal(scripts.length, 0);
    assert.equal(window.posthog, undefined);
  }
});
