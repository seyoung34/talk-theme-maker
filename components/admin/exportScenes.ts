/** Export 프리뷰에서 넘겨 보는 화면. 상단 탭·폰 옆 화살표·키보드·스와이프가 같은 순서를 쓴다. */
export const exportScenes = { main: "친구", tabs: "채팅", chatroom: "채팅방", passcode: "잠금화면", more: "더보기" } as const;

export type ExportScene = keyof typeof exportScenes;

export function stepExportScene(scene: ExportScene, delta: number): ExportScene {
  const keys = Object.keys(exportScenes) as ExportScene[];
  return keys[(keys.indexOf(scene) + delta + keys.length) % keys.length];
}
