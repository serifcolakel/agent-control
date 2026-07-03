import en from "@/i18n/locales/en.json";

type DeepRecord = { [key: string]: string | DeepRecord };
type Locale = typeof en;

let currentLocale: Locale = en;

export function setLocale(locale: Locale): void {
  currentLocale = locale;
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
    return Object.entries(params).reduce(
      (str, [key, val]) => str.replace(`{${key}}`, String(val)),
      result,
    );
  }

  return result;
}
