export const dockTabs = ["friends", "chats", "now", "shopping", "more"] as const;
export function selectDockRoles(available: ReadonlySet<string>) {
  return dockTabs.flatMap(name => {
    const base = `tab_icon_${name}`;
    return available.has(base + "_focused") ? [base + "_focused"] : available.has(base) ? [base] : [];
  });
}
export function androidSplashLayout(landscape: boolean, count: number) {
  const width = landscape ? 2560 : 1440;
  const height = landscape ? 1440 : 2560;
  const dockWidth = landscape ? 1440 : 1200;
  const size = landscape ? 144 : 160;
  const y = height - (landscape ? 240 : 320);
  return { width, height, pad: { x: (width - dockWidth) / 2, y: y - 48, width: dockWidth, height: size + 96 },
    icons: Array.from({ length: count }, (_, i) => ({ x: (width - dockWidth) / 2 + dockWidth * (i + .5) / count - size / 2, y, width: size, height: size })) };
}
