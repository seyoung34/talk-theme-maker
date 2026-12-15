"use client";
import type { ThemeAssetSlot } from "@/lib/theme/templates";
import { useEffect,useState,type HTMLAttributes } from "react";

export function useImageDropAndPaste({ slot, onFiles, enabled }: {
  slot?: ThemeAssetSlot;
  onFiles: (slot: ThemeAssetSlot, files: FileList | readonly File[]) => void;
  enabled: boolean;
}) {
  const [dragActive, setDragActive] = useState(false);
  const [pasteFeedback, setPasteFeedback] = useState(false);
  useEffect(() => {
    if (!enabled || !slot || slot.kind === "color") return;

    const handlePaste = (event: ClipboardEvent) => {
      const clipboardFiles = Array.from(event.clipboardData?.files ?? []);
      const itemFiles = Array.from(event.clipboardData?.items ?? []).flatMap((item) => {
        const file = item.kind === "file" ? item.getAsFile() : null;
        return file ? [file] : [];
      });
      const pastedFile = [...clipboardFiles, ...itemFiles].find((file) => ["image/png", "image/jpeg", "image/webp"].includes(file.type));
      if (!pastedFile) return;

      event.preventDefault();
      onFiles(slot, [pastedFile]);
      setPasteFeedback(true);
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [onFiles, slot, enabled]);

  useEffect(() => {
    if (!pasteFeedback) return;
    const timer = window.setTimeout(() => setPasteFeedback(false), 2200);
    return () => window.clearTimeout(timer);
  }, [pasteFeedback]);


  const dropZoneProps: HTMLAttributes<HTMLElement> = {
    onDragEnter(event) { if (!enabled) return; event.preventDefault(); setDragActive(true); },
    onDragOver(event) { if (!enabled) return; event.preventDefault(); setDragActive(true); },
    onDragLeave(event) {
      event.preventDefault();
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false);
    },
    onDrop(event) {
      if (!enabled || !slot || slot.kind === "color") return;
      event.preventDefault();
      event.stopPropagation();
      setDragActive(false);
      onFiles(slot, event.dataTransfer.files);
    },
  };
  return { dragActive, pasteFeedback, dropZoneProps };
}

export function useSlotEditorViewport(density: "desktop" | "compact") {
  const [desktop, setDesktop] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = () => setDesktop(query.matches);
    query.addEventListener("change", update);
    update();
    return () => query.removeEventListener("change", update);
  }, []);
  return density === "desktop" ? desktop : !desktop;
}
