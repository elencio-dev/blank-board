import { useEffect, useRef, useState } from 'react';

const hasFiles = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types ?? []).includes('Files');
const isImage = (f: File) => f.type.startsWith('image/');
const inField = (target: EventTarget | null) => target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || (target instanceof HTMLElement && target.isContentEditable);

/**
 * Lets a picture be dropped anywhere on the app, or pasted from the clipboard. `onPlainPaste` runs for a
 * paste with no image in it (so Ctrl+V still pastes copied elements). Returns whether a file is being dragged over.
 */
export function useImageDrop({ enabled, images = true, onImage, onNotImage, onPlainPaste }: { enabled: boolean; /** False: pictures are ignored (dropping is left to the browser) and a paste is always a plain one. */ images?: boolean; onImage: (file: File) => void; onNotImage: () => void; onPlainPaste: (text: string) => void }): boolean {
  const [dragging, setDragging] = useState(false);
  // The handlers read the latest callbacks without re-subscribing on every render.
  const latest = useRef({ onImage, onNotImage, onPlainPaste });
  latest.current = { onImage, onNotImage, onPlainPaste };

  useEffect(() => {
    if (!enabled) {
      setDragging(false);
      return;
    }
    let depth = 0; // dragenter/dragleave also fire for every child element
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault(); // without this the browser would open the file instead
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const image = Array.from(e.dataTransfer!.files).find(isImage);
      if (image) latest.current.onImage(image);
      else latest.current.onNotImage();
    };
    const paste = (e: ClipboardEvent) => {
      if (inField(e.target)) return;
      const image = images ? Array.from(e.clipboardData?.files ?? []).find(isImage) : undefined;
      e.preventDefault();
      if (image) latest.current.onImage(image);
      else latest.current.onPlainPaste(e.clipboardData?.getData?.('text/plain') ?? '');
    };
    if (images) {
      window.addEventListener('dragenter', enter);
      window.addEventListener('dragleave', leave);
      window.addEventListener('dragover', over);
      window.addEventListener('drop', drop);
    }
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
      window.removeEventListener('paste', paste);
    };
  }, [enabled, images]);

  return dragging;
}
