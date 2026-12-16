"use client";

import { useEffect, useState } from "react";
import type { PublicApiError } from "@/lib/github/api-error";

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly code?: PublicApiError["code"],
  ) {
    super(message);
  }
}

export function apiErrorMessage(error: PublicApiError) {
  const retry = error.retryAfterSeconds;
  return (
    error.message +
    (retry ? ` (약 ${Math.ceil(retry / 60)}분 후 다시 시도해주세요)` : "")
  );
}

export type ResourceSpec<T> = {
  timeoutMs: number;
  /** Shown when the request fails without a public API error. */
  fallback: string;
  /** Returns the value from a successful payload, or undefined if malformed. */
  select: (payload: unknown) => T | undefined;
};

/**
 * Fetches one of the app's JSON API routes. Error payloads, timeouts and
 * malformed responses all become an ApiRequestError with a user-facing message.
 */
export async function requestApi<T>(
  url: string,
  signal: AbortSignal,
  spec: ResourceSpec<T>,
): Promise<T> {
  const controller = new AbortController();
  const forward = () => controller.abort(signal.reason);
  signal.addEventListener("abort", forward, { once: true });
  const timer = setTimeout(() => controller.abort("timeout"), spec.timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
    });
    const payload: unknown = await response.json();
    if (payload && typeof payload === "object" && "error" in payload) {
      const error = payload.error as PublicApiError;
      throw new ApiRequestError(apiErrorMessage(error), error.code);
    }
    const value = response.ok ? spec.select(payload) : undefined;
    if (value === undefined) throw new ApiRequestError(spec.fallback);
    return value;
  } catch (error) {
    if (error instanceof ApiRequestError || signal.aborted) throw error;
    throw new ApiRequestError(spec.fallback);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", forward);
  }
}

type ResourceState<T> = {
  key: string | null;
  data: T | null;
  error: ApiRequestError | null;
};

/**
 * Loads `url` and reloads it whenever the URL or `attempt` changes. The last
 * successful value stays available while a newer request is in flight or after
 * it fails. `spec` must be a stable (module-level) object.
 */
export function useApiResource<T>(
  url: string,
  attempt: number,
  spec: ResourceSpec<T>,
) {
  const key = `${attempt}:${url}`;
  const [state, setState] = useState<ResourceState<T>>({
    key: null,
    data: null,
    error: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    requestApi(url, controller.signal, spec).then(
      (data) => setState({ key, data, error: null }),
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setState((previous) => ({
          key,
          data: previous.data,
          error:
            error instanceof ApiRequestError
              ? error
              : new ApiRequestError(spec.fallback),
        }));
      },
    );
    return () => controller.abort();
  }, [key, url, spec]);

  return {
    data: state.data,
    error: state.key === key ? state.error : null,
    loading: state.key !== key,
  };
}
