import { DEFAULT_SETTINGS, type Settings } from "../../core/model";
import { ValidationError, validateSettings } from "../../core/validation";
import { hasOnly, record } from "./validation";

const SETTINGS_KEY = "settings";
const EDITABLE_FIELDS = ["language", "defaultColor", "theme", "reduceMotion", "reduceTransparency"];
let pendingWrite: Promise<unknown> = Promise.resolve();

export async function readSettings(): Promise<Settings> {
  const result = (await chrome.storage.local.get(SETTINGS_KEY)) as Record<string, unknown>;
  if (result[SETTINGS_KEY] === undefined) return structuredClone(DEFAULT_SETTINGS);
  try {
    return validateSettings(result[SETTINGS_KEY]);
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function writeSettings(requested: unknown, fields?: unknown, sitePause?: unknown): Promise<Settings> {
  const task = pendingWrite.then(async () => {
    const settings = validateSettings(requested);
    let next = settings;
    if (sitePause !== undefined) {
      const site = record(sitePause);
      if (fields !== undefined || !site || !hasOnly(site, ["origin", "paused"]) || typeof site.paused !== "boolean")
        throw new ValidationError("Invalid site preference");
      const [origin] = validateSettings({ ...settings, disabledOrigins: [site.origin] }).disabledOrigins;
      const current = await readSettings();
      const origins = new Set(current.disabledOrigins);
      if (site.paused) origins.add(origin!);
      else origins.delete(origin!);
      next = validateSettings({ ...current, disabledOrigins: [...origins] });
    } else if (fields !== undefined) {
      if (!Array.isArray(fields) || !fields.length || fields.some(field => !EDITABLE_FIELDS.includes(field)))
        throw new ValidationError("Invalid settings fields");
      const patch = Object.fromEntries(fields.map((field: keyof Settings) => [field, settings[field]]));
      next = validateSettings({ ...(await readSettings()), ...patch });
    }
    await chrome.storage.local.set({ [SETTINGS_KEY]: next });
    return next;
  });
  pendingWrite = task.catch(() => undefined);
  return task;
}
