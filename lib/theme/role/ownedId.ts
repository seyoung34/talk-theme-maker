/**
 * 후보·업로드 ID의 "소유자 접두" 규칙을 한 곳에 모은다.
 *
 * 편집기가 만드는 후보 ID는 `<소유자>:<종류>[:<값>]` 모양이다(`<slotId>:base`, `<slotId>:upload:<ts>`,
 * `<slotId>:edited:<ts>`, `<slotId>:bubble-copy:<ts>` …). 소유자는 슬롯 뷰 초안에서는 슬롯 ID이고,
 * `RoleDraft`에서는 role 키다(`projection.ts`가 `lift`/`project` 때 소유자를 바꿔 끼운다).
 * 어느 쪽이든 "이 ID가 이 소유자의 것인가"를 문자열 접두로 판정하는 코드가 여기 한 곳에 있다.
 *
 * 이 모듈은 순수 문자열 함수만 담는다(빌더 import 그래프에 들어가도 안전하도록 의존성이 없다).
 */

const separator = ":";

type OwnerRef = string | { readonly id: string };

function ownerKey(owner: OwnerRef) {
  return typeof owner === "string" ? owner : owner.id;
}

/** `<owner>:<part>[:<part>…]`. 후보·업로드 ID를 만드는 유일한 방법으로 쓴다. */
export function ownedId(owner: OwnerRef, ...parts: Array<string | number>) {
  return [ownerKey(owner), ...parts].join(separator);
}

/** 템플릿 기본 후보(`<owner>:base`). */
export function baseCandidateId(owner: OwnerRef) {
  return ownedId(owner, "base");
}

/** `candidateId`가 `owner`가 만든(또는 owner를 위한) ID인가. 값이 없는 접두 자체(`<owner>:`만)도 소유로 본다. */
export function isOwnCandidate(owner: OwnerRef, candidateId: string) {
  return candidateId.startsWith(`${ownerKey(owner)}${separator}`);
}

/** `<owner>:` 접두를 떼어 낸 나머지. owner의 ID가 아니면 `undefined`. */
export function ownedIdRest(owner: OwnerRef, candidateId: string): string | undefined {
  return isOwnCandidate(owner, candidateId) ? candidateId.slice(ownerKey(owner).length + separator.length) : undefined;
}

/** 소유자 접두를 `from`에서 `to`로 바꾼다. `from`의 ID가 아니면 `undefined`(호출자가 원래 값을 그대로 쓴다). */
export function rebaseOwnedId(candidateId: string, from: OwnerRef, to: OwnerRef): string | undefined {
  const rest = ownedIdRest(from, candidateId);
  return rest === undefined ? undefined : `${ownerKey(to)}${separator}${rest}`;
}

/** ID의 첫 `:` 앞 토큰(소유자 후보). 접두가 없으면 `undefined`. */
export function ownerTokenOf(candidateId: string): { owner: string; rest: string } | undefined {
  const index = candidateId.indexOf(separator);
  if (index <= 0) return undefined;
  return { owner: candidateId.slice(0, index), rest: candidateId.slice(index + separator.length) };
}
