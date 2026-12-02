/** Reuse an existing reader without replacing its document or unsaved notes. */
export async function openPdfTab(url: string): Promise<number> {
  const target = new URL(url);
  const normalizeSource = (raw: string | null) => {
    if (!raw) return null;
    const source = new URL(raw); source.hash = ""; return source.href;
  };
  const requestedSource = normalizeSource(target.searchParams.get("source"));
  const requestedDocument = target.searchParams.get("document");
  // Extension contexts expose our own reader URLs without broad tabs access.
  const contexts = await chrome.runtime.getContexts({ contextTypes: ["TAB"] });
  const tabs = contexts.map(context => ({ id: context.tabId, windowId: context.windowId, url: context.documentUrl }));
  const existing = tabs.find((tab) => {
    if (!tab.url || tab.id < 0) return false;
    const candidate = new URL(tab.url);
    const annotation = target.searchParams.get("annotation");
    if (annotation && candidate.searchParams.get("annotation") !== annotation) return false;
    if (candidate.protocol !== target.protocol || candidate.host !== target.host || candidate.pathname !== target.pathname) return false;
    // An empty local picker has no document to preserve and cannot offer URL input.
    const emptyLocalPicker = candidate.searchParams.get("open") === "local" &&
      !candidate.searchParams.has("source") && !candidate.searchParams.has("document");
    if (!requestedSource && !requestedDocument && target.searchParams.get("open") !== "local" && emptyLocalPicker) return false;
    // A generic PDF entry brings back a reader; choosing a specific record or
    // source must never silently open a different document.
    return (!requestedSource && !requestedDocument) ||
      ((!requestedSource || normalizeSource(candidate.searchParams.get("source")) === requestedSource) && (!requestedDocument || candidate.searchParams.get("document") === requestedDocument));
  });
  if (existing?.id !== undefined) {
    await chrome.tabs.update(existing.id, { active: true });
    if (existing.windowId !== undefined) await chrome.windows.update(existing.windowId, { focused: true });
    return existing.id;
  }
  const tab = await chrome.tabs.create({ url });
  if (tab.id === undefined) throw Error("The PDF tab could not be identified.");
  return tab.id;
}
