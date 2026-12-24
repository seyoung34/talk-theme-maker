import { readFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function violations(xml, { release = true } = {}) {
  const text = xml.replace(/<!--[\s\S]*?-->/g, '');
  const allowedPermissions = new Set([
    'android.permission.INTERNET',
    'android.permission.ACCESS_NETWORK_STATE',
    // AndroidX adds this app-private signature permission to merged manifests.
    'shop.talktheme.app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION',
  ]);
  const permissionErrors = [...text.matchAll(/<uses-permission(?:-sdk-?\d+)?\b[^>]*>/g)].flatMap(([tag]) => {
    const name = tag.match(/\b(?:\w+:)?name\s*=\s*["']([^"']+)["']/)?.[1];
    return name && allowedPermissions.has(name) ? [] : [`Permission not allowed: ${name ?? '(missing name)'}`];
  });
  return [
    ...permissionErrors,
    /REQUEST_INSTALL_PACKAGES|android\.intent\.action\.INSTALL_PACKAGE|application\/vnd\.android\.package-archive/i.test(text) && 'APK installation forbidden',
    /(?:\w+:)?usesCleartextTraffic\s*=\s*["']true["']/i.test(text) && 'Cleartext forbidden',
    release && /(?:\w+:)?debuggable\s*=\s*["']true["']/i.test(text) && 'Debuggable release forbidden',
    /android\.permission\.(?:READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|MANAGE_EXTERNAL_STORAGE)/.test(text) && 'Storage permission forbidden',
  ].filter(Boolean);
}
function manifests(dir) {
  try { return readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? manifests(join(dir, e.name)) : e.name === 'AndroidManifest.xml' ? [join(dir, e.name)] : []); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const variant = process.argv.includes('--debug') ? 'debug' : 'release';
  const merged = manifests(join(root, 'android/app/build/intermediates')).filter(p => /merged_manifest|packaged_manifests/.test(p) && p.split(/[\\/]/).includes(variant));
  if (process.argv.includes('--require-merged') && !merged.length) throw new Error(`No ${variant} merged manifest found`);
  const files = [join(root, 'android/app/src/main/AndroidManifest.xml'), ...merged];
  for (const file of files) {
    const errors = violations(readFileSync(file, 'utf8'), { release: !merged.includes(file) || variant === 'release' });
    if (errors.length) throw new Error(`${file}: ${errors.join(', ')}`);
  }
  console.log(`Manifest policy passed (${files.length} files, ${variant})`);
}
