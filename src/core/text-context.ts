const CONTEXT_LENGTH = 64;

export function prefixContext(text: string, end = text.length): string {
  return text.slice(Math.max(0, end - CONTEXT_LENGTH), end).replace(/^[\uDC00-\uDFFF]/, "");
}

export function suffixContext(text: string, start = 0): string {
  return text.slice(start, start + CONTEXT_LENGTH).replace(/[\uD800-\uDBFF]$/, "");
}
