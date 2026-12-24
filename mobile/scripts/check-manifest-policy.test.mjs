import { test } from 'node:test';
import assert from 'node:assert/strict';
import { violations } from './check-manifest-policy.mjs';
test('only allows reviewed minimal permissions including the AndroidX signature permission', () => {
  for (const name of ['INTERNET', 'ACCESS_NETWORK_STATE']) assert.deepEqual(violations(`<uses-permission android:name="android.permission.${name}"/>`), []);
  assert.deepEqual(violations('<uses-permission android:name="shop.talktheme.app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"/>'), []);
  for (const name of ['READ_MEDIA_IMAGES', 'READ_MEDIA_VIDEO', 'QUERY_ALL_PACKAGES', 'CAMERA', 'ACCESS_FINE_LOCATION', 'NEW_UNKNOWN_PERMISSION']) {
    assert.ok(violations(`<uses-permission android:name="android.permission.${name}"/>`).length);
    assert.ok(violations(`<uses-permission-sdk-23 android:name='android.permission.${name}'/>`).length);
  }
  assert.ok(violations('<uses-permission android:name="other.app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"/>').length);
});
test('rejects install permission and intents, cleartext, release debugging and storage', () => {
  for (const value of ['android.permission.REQUEST_INSTALL_PACKAGES', 'android.intent.action.INSTALL_PACKAGE', 'application/vnd.android.package-archive', 'android:usesCleartextTraffic="true"', "android:debuggable='true'", 'android.permission.WRITE_EXTERNAL_STORAGE']) assert.ok(violations(value).length, value);
});
test('allows secure manifests and debug-only tooling without weakening installation guard', () => {
  assert.deepEqual(violations('<application android:usesCleartextTraffic="false"/>'), []);
  assert.deepEqual(violations('android:debuggable="true"', { release: false }), []);
  assert.ok(violations('REQUEST_INSTALL_PACKAGES', { release: false }).length);
});
