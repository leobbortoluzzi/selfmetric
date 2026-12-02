export const sessionExpiredEvent = "selfmetric:session-expired"

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = "ApiError"
    this.status = status
  }
}

export async function apiRequest<T>(
  path: string,
  options?: RequestInit,
  fallback = "Não foi possível completar a solicitação."
): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, { credentials: "include", ...options })
  } catch {
    options?.signal?.throwIfAborted()
    throw new ApiError(fallback, 0)
  }
  const body: unknown = await response.json().catch(() => null)
  options?.signal?.throwIfAborted()
  if (!response.ok) {
    const sessionRequired =
      body &&
      typeof body === "object" &&
      "code" in body &&
      body.code === "SESSION_REQUIRED"
    if (
      response.status === 401 &&
      path.startsWith("/api/") &&
      (sessionRequired || !path.startsWith("/api/auth/"))
    )
      globalThis.window?.dispatchEvent(new Event(sessionExpiredEvent))
    const message =
      body &&
      typeof body === "object" &&
      "error" in body &&
      typeof body.error === "string"
        ? body.error
        : fallback
    throw new ApiError(message, response.status)
  }
  if (body === null)
    throw new ApiError(
      "O servidor retornou uma resposta inválida. Tente novamente.",
      response.status
    )
  return body as T
}

export function jsonRequest(
  method: "POST" | "PUT" | "PATCH",
  body: unknown
): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }
}
