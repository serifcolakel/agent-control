import en from "@/i18n/locales/en.json";
import tr from "@/i18n/locales/tr.json";

type DeepValue = string | number | boolean | DeepValue[] | { [key: string]: DeepValue };
type DeepRecord = { [key: string]: DeepValue };

// Dynamically loaded locale map
const LOCALE_MAP: Record<string, () => Promise<DeepRecord | { default: DeepRecord }>> = {
  en: () => Promise.resolve(en as DeepRecord),
  tr: () => Promise.resolve(tr as DeepRecord),
};

let currentLocale: DeepRecord = en;
let currentLocaleName = "en";

export async function setLocale(name: string): Promise<void> {
  if (name === currentLocaleName) return;

  const loader = LOCALE_MAP[name];
  if (!loader) {
    console.warn(`[i18n] unknown locale "${name}", falling back to en`);
    currentLocale = en;
    currentLocaleName = "en";
    return;
  }

  try {
    const mod = await loader();
    currentLocale = (mod.default ?? mod) as DeepRecord;
    currentLocaleName = name;
  } catch (e) {
    console.error(`[i18n] failed to load "${name}":`, e);
    currentLocale = en;
    currentLocaleName = "en";
  }
}

export function getLocale(): string {
  return currentLocaleName;
}

function lookup(locale: DeepRecord, keys: string[]): string | undefined {
  let result: DeepValue = locale;
  for (const key of keys) {
    if (typeof result === "object" && result !== null && !Array.isArray(result) && key in result) {
      result = result[key];
    } else {
      return undefined;
    }
  }
  return typeof result === "string" ? result : undefined;
}

function humanize(path: string): string {
  const last = path.split(".").pop() || path;
  return last
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function t(path: string, params?: Record<string, string | number>): string {
  const keys = path.split(".");
  const result = lookup(currentLocale, keys) ?? lookup(en, keys) ?? humanize(path);

  if (params) {
    return Object.entries(params).reduce((str, [key, val]) => str.replace(`{${key}}`, String(val)), result);
  }

  return result;
}
