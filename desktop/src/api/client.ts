import { invoke } from '@tauri-apps/api/core';
import { z } from 'zod';
import { officeApiRequestSchema, type OfficeApiRequest } from '@/types/office-api';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

type RequestOptions = {
  method?: HttpMethod;
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
};

let baseUrlPromise: Promise<string> | null = null;

function hasTauriRuntime() {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function resolveBaseUrl(): Promise<string> {
  if (!baseUrlPromise) {
    if (import.meta.env.VITE_E2E === '1') {
      const baseUrl = import.meta.env.VITE_E2E_BASE_URL || window.location.origin;
      baseUrlPromise = Promise.resolve(baseUrl);
    } else if (hasTauriRuntime()) {
      baseUrlPromise = invoke<number>('get_sidecar_port').then((port) => `http://127.0.0.1:${port}`);
    } else {
      baseUrlPromise = Promise.resolve(window.location.origin);
    }
  }
  return baseUrlPromise;
}

async function parseJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return {};
  return JSON.parse(text) as unknown;
}

export async function apiRequest<T>(
  path: string,
  schema: z.ZodType<T>,
  options: RequestOptions = {},
): Promise<T> {
  const { method = 'GET', body, signal, timeoutMs = 15_000 } = options;

  if (import.meta.env.VITE_E2E !== '1' && hasTauriRuntime()) {
    const request: OfficeApiRequest = officeApiRequestSchema.parse({
      path,
      method,
      body,
      timeoutMs,
    });
    const value = await invoke<unknown>('api_request', {
      request: {
        ...request,
        timeout_ms: request.timeoutMs,
      },
    });
    return schema.parse(value);
  }

  const baseUrl = await resolveBaseUrl();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  if (signal) {
    signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const data = await parseJson(response);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    return schema.parse(data);
  } finally {
    clearTimeout(timeout);
  }
}

export const apiGet = <T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal) =>
  apiRequest(path, schema, { method: 'GET', signal });

export const apiPost = <T>(path: string, schema: z.ZodType<T>, body?: unknown, timeoutMs?: number) =>
  apiRequest(path, schema, { method: 'POST', body, timeoutMs });

export const apiPut = <T>(path: string, schema: z.ZodType<T>, body?: unknown) =>
  apiRequest(path, schema, { method: 'PUT', body });

export const apiDelete = <T>(path: string, schema: z.ZodType<T>) =>
  apiRequest(path, schema, { method: 'DELETE' });

export const sidecarBaseUrl = resolveBaseUrl;
