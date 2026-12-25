import type { AppChannel } from "@/lib/runtime/appChannel";

/**
 * 편집 데이터 보관 범위의 단일 출처.
 *
 * 프로젝트 원본은 계정이 아니라 현재 브라우저 IndexedDB에 남는다. 단 AI 생성 요청은 예외로
 * 사진·문장과 결과가 서버·외부 AI 모델 제공자에게 전달·보관된다(`aiTransfer`). 화면마다 문장을 새로
 * 쓰면 "로그인하면 다른 기기에서도 이어서 편집"처럼 실제보다 넓은 약속을 하게 되므로,
 * 길이만 달리한 이 문구를 재사용한다.
 *
 * 앱도 같은 저장소를 쓰지만 사용자에게는 브라우저가 보이지 않는다. 앱 문구만 따로 두고 웹 문구는 바꾸지 않는다.
 */
const webNotice = {
  browserShort: "이 브라우저에만 저장돼요",
  browserDetailed: "편집본은 이 브라우저에만 저장돼요. 다른 기기와 동기화되지 않아요.",
  accountSplit: "계정에는 크레딧·파일·AI 기록, 편집본은 이 브라우저에 저장돼요.",
  exportTemporary: "다운로드를 시작하면 필요한 이미지와 설정이 서버로 일시 전송돼요.",
  aiTransfer: "AI 생성을 요청하면 입력한 사진과 문장이 TalkTheme 서버와 외부 AI 모델 제공자로 전송되고 생성 결과와 함께 서버에 보관됩니다.",
  browserRisk: "브라우저 데이터 삭제, 시크릿 모드 종료 또는 기기 변경 시 로컬 프로젝트를 복구할 수 없을 수 있습니다.",
  signOut: "편집본은 이 브라우저에 그대로 남아요.",
  aiSplit: "AI 원본은 계정에, 직접 편집은 이 브라우저에 저장돼요",
  savedTemplateWhere: "이 브라우저에 저장했습니다.",
  templateSaveFailed: "내 템플릿 저장 중 오류가 발생했습니다. 브라우저 저장소 권한을 확인하세요.",
  templateMissing: "삭제됐거나 이 브라우저에 없는 템플릿입니다. 다른 템플릿을 고르거나 기본 템플릿으로 시작할 수 있습니다.",
  autosaveQuota: "브라우저 저장 공간이 부족해 자동 저장하지 못했습니다. 큰 이미지를 줄이거나 지금 내보내 주세요.",
  autosaveFailed: "자동 저장에 실패했습니다. 브라우저 저장소 권한을 확인해 주세요.",
  aiApplySaveFailed: "AI 적용 내용을 자동 저장하지 못했습니다. 저장 공간과 브라우저 권한을 확인해 주세요.",
  deletionScope: "계정 정보·업로드 이미지·브라우저 프로젝트·테마 파일 기록과 남은 크레딧은 모두 삭제되며 복구할 수 없습니다.",
};

export type PersistenceNotice = typeof webNotice;

const appNotice: PersistenceNotice = {
  browserShort: "이 휴대폰의 앱에 저장돼요",
  browserDetailed: "편집본은 이 휴대폰의 앱에 저장돼요. 앱을 삭제하면 함께 사라져요.",
  accountSplit: "계정에는 크레딧·저장한 테마·AI 기록, 편집본은 이 휴대폰의 앱에 저장돼요.",
  exportTemporary: "저장을 시작하면 필요한 이미지와 설정이 서버로 일시 전송돼요.",
  aiTransfer: webNotice.aiTransfer,
  browserRisk: "앱을 삭제하거나 앱 데이터를 지우거나 휴대폰을 바꾸면 편집본을 복구할 수 없어요.",
  signOut: "편집본은 이 휴대폰의 앱에 그대로 남아요.",
  aiSplit: "AI 원본은 계정에, 직접 편집은 이 휴대폰의 앱에 저장돼요",
  savedTemplateWhere: "이 휴대폰의 앱에 저장했습니다.",
  templateSaveFailed: "내 템플릿 저장 중 오류가 발생했습니다. 휴대폰 저장 공간을 확인해 주세요.",
  templateMissing: "삭제됐거나 이 휴대폰의 앱에 없는 템플릿입니다. 다른 템플릿을 고르거나 기본 템플릿으로 시작할 수 있습니다.",
  autosaveQuota: "휴대폰 저장 공간이 부족해 자동 저장하지 못했습니다. 큰 이미지를 줄이거나 지금 계정에 저장해 주세요.",
  autosaveFailed: "자동 저장에 실패했습니다. 휴대폰 저장 공간을 확인해 주세요.",
  aiApplySaveFailed: "AI 적용 내용을 자동 저장하지 못했습니다. 휴대폰 저장 공간을 확인해 주세요.",
  deletionScope: "계정 정보·업로드 이미지·앱에 저장된 프로젝트·테마 기록과 남은 크레딧은 모두 삭제되며 복구할 수 없습니다.",
};

export function getPersistenceNotice(channel: AppChannel): PersistenceNotice {
  return channel === "android-play" ? appNotice : webNotice;
}
