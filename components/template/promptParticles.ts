export type ParticleSource = { image?: HTMLImageElement | null; rect: Pick<DOMRect, "left" | "top" | "width" | "height"> };
const palettes: Record<string, string[]> = {
  handdrawn: ["#b58a62", "#735342", "#e4bf89", "#d99883"],
  paper: ["#dc9d87", "#b6c997", "#e6be71", "#a4bdca"],
  pixel: ["#aa8ccc", "#779ca6", "#e3b875", "#c58c99"],
};

export function createPromptParticles(source: ParticleSource, id: string, random = Math.random) {
  let pixels: Uint8ClampedArray | undefined;
  try {
    if (source.image?.complete && source.image.naturalWidth) {
      const sample = document.createElement("canvas");
      sample.width = sample.height = 64;
      const context = sample.getContext("2d");
      context?.drawImage(source.image, 0, 0, 64, 64);
      pixels = context?.getImageData(0, 0, 64, 64).data;
    }
  } catch { /* Unloaded, cross-origin and non-browser canvases use the palette. */ }
  const palette = palettes[id] ?? palettes.handdrawn;
  const candidates = Array.from({ length: 400 }, (_, i) => {
    const u = (i % 20 + .5) / 20, v = (Math.floor(i / 20) + .5) / 20;
    const offset = (Math.floor(v * 64) * 64 + Math.floor(u * 64)) * 4;
    const rgb = pixels?.slice(offset, offset + 3);
    return { u, v, color: rgb && pixels![offset + 3] > 128 ? `rgb(${rgb.join(",")})` : palette[i % palette.length],
      weight: rgb && Math.min(...rgb) > 230 ? .22 : 1 };
  });
  const pool = candidates.filter(p => random() < p.weight);
  return Array.from({ length: 160 }, (_, i) => {
    const p = pool[Math.floor(random() * pool.length)] ?? candidates[i];
    return { ...p, x: source.rect.left + p.u * source.rect.width, y: source.rect.top + p.v * source.rect.height,
      radius: 1 + random(), target: random(), drift: (random() - .5) * 42,
      delay: p.v * 85 + random() * 15, duration: 200 + random() * 130 };
  });
}

/** Owns its canvas and frame independently from the overlapping text stream. */
export function startPromptParticles(source: ParticleSource, id: string, target: () => DOMRect | undefined) {
  const particles = createPromptParticles(source, id);
  const canvas = document.createElement("canvas");
  canvas.className = "tt-prompt-particles";
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);
  let context: CanvasRenderingContext2D | null = null;
  try { context = canvas.getContext("2d"); } catch { /* jsdom */ }
  let frame = 0;
  const started = performance.now(), scrollY = window.scrollY, scrollX = window.scrollX;
  const stop = () => { cancelAnimationFrame(frame); canvas.remove(); };
  const draw = (now: number) => {
    const elapsed = now - started, rect = target();
    if (!rect || elapsed >= 440) { stop(); return; }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
    context?.scale(dpr, dpr);
    for (const p of particles) {
      const t = Math.max(0, Math.min(1, (elapsed - p.delay) / p.duration));
      if (elapsed < p.delay || t >= 1 || !context) continue;
      const ease = t * t * t, wave = Math.sin(t * Math.PI);
      const x = p.x + scrollX - window.scrollX, y = p.y + scrollY - window.scrollY;
      context.fillStyle = p.color;
      context.globalAlpha = Math.min(1, t * 10) * Math.min(1, (1 - t) * 8);
      context.beginPath();
      context.arc(x + (rect.left + rect.width * (.12 + p.target * .38) - x) * ease + wave * p.drift,
        y + (rect.top + rect.height * .5 - y) * ease - wave * (18 + p.v * 22), p.radius, 0, Math.PI * 2);
      context.fill();
    }
    frame = requestAnimationFrame(draw);
  };
  frame = requestAnimationFrame(draw);
  return stop;
}
