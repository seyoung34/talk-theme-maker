// globals.css의 `button { font: inherit }`가 레이어 밖에 있어, 버튼 글자 크기·굵기에는 `!`가 필요하다.
// input·textarea·select도 같은 규칙에 걸리므로 글자 스타일을 바꿀 때 `!`를 붙인다.
// `rounded-lg`·`rounded-xl`은 이 프로젝트에서 16·24px이라 44px 버튼이 알약처럼 보인다. `/guide`와 같은 8px을 쓴다.
export const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tt-focus-ring";
const button = `inline-flex min-h-11 items-center justify-center rounded-[8px] text-sm! font-semibold! leading-5! disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;
export const primaryButton = `tt-press ${button} border border-tt-ink bg-tt-ink px-4 text-tt-on-ink`;
export const secondaryButton = `${button} border border-tt-line bg-tt-surface px-4 text-tt-ink-soft transition-colors hover:border-tt-line-strong hover:text-tt-ink`;
export const quietButton = `${button} px-3 text-tt-ink-muted transition-colors hover:text-tt-ink`;
export const textLink = `font-medium! text-tt-ink underline decoration-tt-line-strong underline-offset-4 hover:decoration-current ${focusRing}`;
