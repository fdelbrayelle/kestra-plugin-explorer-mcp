const BASE_URL = "https://api.kestra.io";

export class KestraApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "KestraApiError";
  }
}

export async function kestraFetch<T>(
  path: string,
  params?: Record<string, string | undefined>
): Promise<T> {
  const url = new URL(path, BASE_URL);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined) url.searchParams.set(k, v);
    }
  }
  const res = await fetch(url.toString(), {
    signal: AbortSignal.timeout(15_000),
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new KestraApiError(res.status, `Kestra API ${res.status}: ${res.statusText}`);
  }
  return res.json() as Promise<T>;
}

export async function kestraFetchText(path: string): Promise<string> {
  const url = new URL(path, BASE_URL);
  const res = await fetch(url.toString(), {
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new KestraApiError(res.status, `Kestra API ${res.status}: ${res.statusText}`);
  }
  return res.text();
}
