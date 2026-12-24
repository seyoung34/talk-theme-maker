import { test } from 'node:test';
import assert from 'node:assert/strict';
import { violations } from './check-manifest-policy.mjs';
test('rejects install permission and intents, cleartext, release debugging and storage', () => {
  for (const value of ['android.permission.REQUEST_INSTALL_PACKAGES', 'android.intent.action.INSTALL_PACKAGE', 'application/vnd.android.package-archive', 'android:usesCleartextTraffic="true"', "android:debuggable='true'", 'android.permission.WRITE_EXTERNAL_STORAGE']) assert.ok(violations(value).length, value);
});
test('allows secure manifests and debug-only tooling without weakening installation guard', () => {
  assert.deepEqual(violations('<application android:usesCleartextTraffic="false"/>'), []);
  assert.deepEqual(violations('android:debuggable="true"', { release: false }), []);
  assert.ok(violations('REQUEST_INSTALL_PACKAGES', { release: false }).length);
});
