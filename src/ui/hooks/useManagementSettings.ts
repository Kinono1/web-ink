import { useMemo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { request, releaseChromeListener } from "../../core/client";
import { DEFAULT_SETTINGS, type Settings } from "../../core/model";
import {
  readSelectionToolbarEnabled,
  SELECTION_TOOLBAR_KEY,
  writeSelectionToolbarEnabled,
} from "../../core/selection-toolbar";
import { applyPageTheme } from "../../core/theme";
import { COPY } from "../management/copy";
import type { NoticeMessage } from "../management/types";

export function useManagementSettings(setError: (message: string) => void) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const settingsRef = useRef(settings);
  const settingsQueue = useRef<Promise<void>>(Promise.resolve());
  const settingsVersion = useRef(0);
  const pendingSettings = useRef(0);
  const confirmed = useRef(settings);
  const [selectionToolbarEnabled, setSelectionToolbarEnabled] = useState(false);
  const [selectionToolbarSaving, setSelectionToolbarSaving] = useState(false);
  const selectionToolbarVersion = useRef(0);
  settingsRef.current = settings;
  const receiveSettings = useCallback((next: Settings) => {
    if (pendingSettings.current) return;
    confirmed.current = next;
    settingsRef.current = next;
    setSettings(next);
  }, []);
  useEffect(() => {
    let active = true;
    const initialVersion = selectionToolbarVersion.current;
    const changed = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (!active || areaName !== "local" || !Object.hasOwn(changes, SELECTION_TOOLBAR_KEY))
        return;
      selectionToolbarVersion.current++;
      const change = changes[SELECTION_TOOLBAR_KEY];
      setSelectionToolbarEnabled(change?.newValue === true);
    };
    try {
      chrome.storage.onChanged?.addListener(changed);
    } catch { /* A revoked context cannot subscribe. */ }
    void readSelectionToolbarEnabled().then((value) => {
      if (active && selectionToolbarVersion.current === initialVersion)
        setSelectionToolbarEnabled(value);
    });
    return () => {
      active = false;
      try {
        releaseChromeListener(() => chrome.storage.onChanged?.removeListener(changed));
      } catch { /* The context may be gone. */ }
    };
  }, []);
  useLayoutEffect(() => {
    applyPageTheme(settings.theme);
    document.documentElement.lang = settings.language;
  }, [settings.theme, settings.language]);
  useEffect(() => {
    const listener = (message: NoticeMessage) => {
      if (message.type !== "settings.changed" || pendingSettings.current) return;
      const version = settingsVersion.current;
      void request<Settings>({ type: "settings.get" })
        .then((next) => {
          if (version === settingsVersion.current) receiveSettings(next);
        })
        .catch(() => undefined);
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => {
      releaseChromeListener(() => chrome.runtime.onMessage.removeListener(listener));
    };
  }, [receiveSettings]);
  return useMemo(() => {
    const saveSettings = (patch: Partial<Settings>, sitePause?: { origin: string; paused: boolean }) => {
      const next = { ...settingsRef.current, ...patch };
      const version = ++settingsVersion.current;
      settingsRef.current = next;
      pendingSettings.current++;
      setSettings(next);
      settingsQueue.current = settingsQueue.current
        .catch(() => undefined)
        .then(async () => {
          try {
            const saved = await request<Settings>({
              type: "settings.put",
              settings: next,
              ...(sitePause ? { sitePause } : { fields: Object.keys(patch) as (keyof Settings)[] }),
            });
            confirmed.current = saved;
            if (version === settingsVersion.current) {
              settingsRef.current = saved;
              setSettings(saved);
            }
          } catch (cause) {
            if (version === settingsVersion.current) {
              const current = await request<Settings>({ type: "settings.get" }).catch(() => confirmed.current);
              if (version !== settingsVersion.current) return;
              confirmed.current = current;
              settingsRef.current = current;
              setSettings(current);
              setError(cause instanceof Error ? cause.message : String(cause));
            }
          } finally {
            pendingSettings.current--;
          }
        });
    };
    const toggleSelectionToolbar = async () => {
      if (selectionToolbarSaving) return;
      const next = !selectionToolbarEnabled;
      const version = ++selectionToolbarVersion.current;
      setSelectionToolbarSaving(true);
      try {
        await writeSelectionToolbarEnabled(next);
        if (version === selectionToolbarVersion.current)
          setSelectionToolbarEnabled(next);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        setSelectionToolbarSaving(false);
      }
    };
    const setOriginPaused = (origin: string | undefined, paused: boolean) => {
      if (!origin) return;
      const origins = new Set(settingsRef.current.disabledOrigins);
      if (paused) origins.add(origin);
      else origins.delete(origin);
      saveSettings({ disabledOrigins: [...origins] }, { origin, paused });
    };
    return {
      settings,
      language: settings.language,
      t: COPY[settings.language],
      receiveSettings,
      saveSettings,
      setOriginPaused,
      selectionToolbarEnabled,
      selectionToolbarSaving,
      toggleSelectionToolbar,
    };
  }, [settings, selectionToolbarEnabled, selectionToolbarSaving, receiveSettings, setError]);
}
