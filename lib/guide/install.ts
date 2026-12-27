export const androidInstallNotice = "ZIP은 먼저 압축을 풀어요. 파일 이름과 출처를 확인해요. 보안 경고로 차단되면 설치를 멈추고 공식 안내를 확인해요.";

export function installGuideHref(platform: "android" | "ios") {
  return `/guide?platform=${platform}#step-8`;
}

export const shareHelp = "/guide/iphone-ktheme#share";
export const securityHelp = "/guide/galaxy-apk#security";
