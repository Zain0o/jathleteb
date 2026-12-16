let csrf: string | null = null;
let unauthorizedHandler: (() => void) | null = null;
// These routes use 401 for a wrong credential or link, not an ended session.
const credentialRoutes = new Set([
  "/auth/login",
  "/auth/register",
  "/auth/forgot",
  "/auth/verify",
  "/auth/reset",
  "/auth/mfa/setup",
  "/auth/mfa/confirm",
  "/auth/mfa/verify",
  "/auth/mfa/recovery-codes",
]);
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
export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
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
  if (!response.ok) {
    const message = data.error ?? "Please try again.";
    if (
      response.status === 401 &&
      unauthorizedHandler &&
      !credentialRoutes.has(path) &&
      !/password is incorrect/i.test(message)
    )
      unauthorizedHandler();
    throw new ApiError(message, response.status);
  }
  return data;
}
