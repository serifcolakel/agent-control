import { Platform } from "react-native";
import type { MMKV } from "react-native-mmkv";

let mmkv: MMKV | null = null;
let mmkvLoaded = false;

function getMmkv() {
  if (!mmkvLoaded) {
    mmkvLoaded = true;
    try {
      const { MMKV } = require("react-native-mmkv");
      mmkv = new MMKV({ id: "agent-control-storage" });
    } catch {
      mmkv = null;
    }
  }
  return mmkv;
}

export function saveItem(key: string, value: string): void {
  if (Platform.OS === "web") {
    try {
      localStorage.setItem(key, value);
    } catch {}
  } else {
    const store = getMmkv();
    if (store) {
      store.set(key, value);
    }
  }
}

export function getItem(key: string): string | null {
  if (Platform.OS === "web") {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  } else {
    const store = getMmkv();
    if (store) {
      return store.getString(key) ?? null;
    }
    return null;
  }
}

export function deleteItem(key: string): void {
  if (Platform.OS === "web") {
    try {
      localStorage.removeItem(key);
    } catch {}
  } else {
    const store = getMmkv();
    if (store) {
      (store as MMKV & { delete: (key: string) => void }).delete(key);
    }
  }
}

export function clearAll(): void {
  if (Platform.OS === "web") {
    try {
      localStorage.clear();
    } catch {}
  } else {
    const store = getMmkv();
    if (store) {
      store.clearAll();
    }
  }
}

export function getAllKeys(): string[] {
  if (Platform.OS === "web") {
    try {
      return Object.keys(localStorage);
    } catch {
      return [];
    }
  } else {
    const store = getMmkv();
    if (store) {
      return store.getAllKeys();
    }
    return [];
  }
}
