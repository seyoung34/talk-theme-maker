import { guideContent } from "./content";

export const articles = [
  {
    slug: "iphone-ktheme", platform: "ios",
    title: "아이폰에서 카톡 테마 적용하기",
    description: "Safari에서 받은 .ktheme 파일을 찾아 카카오톡으로 보내세요. 파일이 열리지 않거나 공유 목록에 카카오톡이 없을 때도 순서대로 확인해 보세요.",
    issues: [
      { id: "file", title: ".ktheme 파일이 열리지 않아요", check: "파일 앱에서 이름을 길게 눌러 정보를 확인해요.", index: 1 },
      { id: "share", title: "공유 목록에 카카오톡이 없어요", check: "웹페이지 대신 파일 앱에서 테마 파일을 선택하고 공유를 다시 눌러요.", index: 0 },
    ],
  },
  {
    slug: "galaxy-apk", platform: "android",
    title: "갤럭시에서 카톡 테마 설치하고 적용하기",
    description: "내 파일 앱의 다운로드 폴더에서 파일 이름을 확인하세요. APK는 테마 앱 설치 파일이고 ZIP은 압축을 풀어 안에 있는 APK를 찾아야 해요.",
    issues: [
      { id: "security", title: "보안 경고로 설치가 차단됐어요", check: "파일 이름과 출처가 맞는지 확인해요. 보호 기능은 그대로 두세요.", index: 2 },
      { id: "missing", title: "테마 목록에 보이지 않아요", check: "설치한 테마 앱을 열어 적용 버튼을 눌러요. 카카오톡을 다시 열고 설정 → 테마에서 확인해요.", index: 3 },
    ],
  },
] as const;

export function getArticle(slug: string) {
  const article = articles.find(item => item.slug === slug);
  if (!article) return;
  const guide = guideContent[article.platform];
  return {
    ...article, reviewed: "2026-12-28", steps: guide.fileSteps.slice(1),
    issues: article.issues.map(issue => {
      const step = guide.sections[0].steps?.[issue.index];
      return { ...issue, body: step?.body, officialHelp: step?.officialHelp };
    }),
  };
}
