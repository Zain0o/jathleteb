let csrf: string | null = null;
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
export function setCsrf(value: string | null) {
  csrf = value;
}
export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
  options?: { keepalive?: boolean },
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      keepalive: options?.keepalive,
      headers: {
        ...(body instanceof FormData
          ? {}
          : body !== undefined
            ? { "Content-Type": "application/json" }
            : {}),
        ...(csrf ? { "X-CSRF-Token": csrf } : {}),
      },
      body:
        body instanceof FormData
          ? body
          : body === undefined
            ? undefined
            : JSON.stringify(body),
    });
  } catch {
    throw new Error(
      "The learning service is unavailable. Please try again shortly.",
    );
  }
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw new Error(
      "The course service is not connected to this preview yet. You can explore the sample workspace.",
    );
  const data = await response.json();
  if (!response.ok)
    throw new ApiError(data.error ?? "Please try again.", response.status);
  return data;
}
