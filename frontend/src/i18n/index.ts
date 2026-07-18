import en from "@/i18n/locales/en.json";

type DeepRecord = { [key: string]: string | DeepRecord };

// Dynamically loaded locale map
const LOCALE_MAP: Record<string, () => Promise<DeepRecord | { default: DeepRecord }>> = {
  en: () => Promise.resolve(en) as Promise<DeepRecord>,
  tr: () => import("@/i18n/locales/tr.json"),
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

export function t(path: string, params?: Record<string, string | number>): string {
  const keys = path.split(".");
  let result: string | DeepRecord = currentLocale;

  for (const key of keys) {
    if (typeof result === "object" && result !== null && key in result) {
      result = (result as DeepRecord)[key];
    } else {
      return path;
    }
  }

  if (typeof result !== "string") return path;

  if (params) {
    return Object.entries(params).reduce((str, [key, val]) => str.replace(`{${key}}`, String(val)), result);
  }

  return result;
}
