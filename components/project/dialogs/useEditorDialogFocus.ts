import { useRef } from "react";

export function useEditorDialogFocus() {
  const trigger = useRef<HTMLElement | null>(null);

  function onOpenAutoFocus() {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }

  function onCloseAutoFocus(event: Event) {
    const saved = trigger.current;
    // Collapsing the sheet can replace the rail trigger with the top bar trigger.
    const target = saved?.isConnected && saved !== document.body && !saved.closest('[aria-hidden="true"], [inert]')
      ? saved
      : document.querySelector<HTMLElement>('[data-editor-menu-trigger]:not([tabindex="-1"])');
    if (!target) return;
    event.preventDefault();
    target.focus({ preventScroll: true });
  }

  return { onOpenAutoFocus, onCloseAutoFocus };
}
