import type { SelectionPreview } from "../core/pdf-types";

export function currentTextSelection(preview: SelectionPreview): boolean {
  const selection = getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return false;
  const current = selection.getRangeAt(0), captured = preview.range;
  if (!captured || selection.toString().trim() !== preview.target.exact) return false;
  const start = captured.startContainer;
  const layer = (start instanceof Element ? start : start.parentElement)?.closest(".textLayer");
  if (!layer?.isConnected || !layer.contains(captured.endContainer) ||
    !layer.contains(current.startContainer) || !layer.contains(current.endContainer)) return false;
  if (current.startContainer === start && current.startOffset === captured.startOffset &&
    current.endContainer === captured.endContainer && current.endOffset === captured.endOffset) return true;

  // Chrome may canonicalize an element boundary into a text-node boundary.
  // Compare their offsets within the same rendered PDF text layer.
  const before = current.cloneRange();
  const offset = (node: Node, index: number) => {
    before.selectNodeContents(layer);
    before.setEnd(node, index);
    return before.toString().length;
  };
  try {
    return offset(start, captured.startOffset) === offset(current.startContainer, current.startOffset) &&
      offset(captured.endContainer, captured.endOffset) === offset(current.endContainer, current.endOffset);
  } catch { return false; }
}
