// Blob includes File. Identity, rather than names or sizes, determines byte ownership.
const files = new WeakMap<Blob, { url: string; refs: number; revoke: () => void }>();
const urls = new Map<string, { source: Blob; entry: { url: string; refs: number; revoke: () => void } }>();

/** Acquire once per consumer; pair every acquisition with releaseSharedImageUrl. */
export function acquireSharedImageUrl(source: Blob): string {
  const cached = files.get(source);
  if (cached) {
    cached.refs++;
    return cached.url;
  }
  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return "";
  const url = URL.createObjectURL(source);
  const revoke = URL.revokeObjectURL?.bind(URL);
  const entry = { url, refs: 1, revoke: () => revoke?.(url) };
  files.set(source, entry);
  urls.set(url, { source, entry });
  return url;
}

/** Borrowed remote/data URLs are never revoked. */
export function releaseSharedImageUrl(url: string): void {
  const cached = urls.get(url);
  if (!cached || --cached.entry.refs > 0) return;
  urls.delete(url);
  files.delete(cached.source);
  cached.entry.revoke();
}

const images = new Map<string, Promise<HTMLImageElement>>();

/** Share concurrent pixel reads; retain no remote images after loading settles. */
export function loadSharedImage(src: string): Promise<HTMLImageElement> {
  const cached = images.get(src);
  if (cached) return cached;
  const pending = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Image load failed."));
    image.src = src;
  });
  images.set(src, pending);
  void pending.then(() => images.delete(src), () => images.delete(src));
  return pending;
}
