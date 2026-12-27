export const androidInstallNotice = "ZIP은 먼저 압축을 풀어요. 갤럭시 테마는 APK 파일이라 설치할 때 보안 경고가 뜰 수 있어요. 파일 이름과 출처를 확인하고 TalkTheme에서 방금 만든 테마가 맞으면 설치를 진행해요.";

export function installGuideHref(platform: "android" | "ios") {
  return `/guide?platform=${platform}#step-8`;
}

export const shareHelp = "/guide/iphone-ktheme#share";
export const securityHelp = "/guide/galaxy-apk#security";
