import { useEffect, useState } from "react"
import { apiRequest } from "@/lib/api-client"

type QueryResult<T> =
  | { status: "ready"; data: T; updatedAt: string }
  | { status: "error"; error: string }

export function useReportQuery<T, Response>(
  path: string | null,
  revision: number,
  fallback: string,
  transform: (response: Response) => T,
  delayMs = 0
) {
  const [resolved, setResolved] = useState<{
    path: string
    revision: number
    result: QueryResult<T>
  } | null>(null)

  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    const requestPath = path

    async function load() {
      try {
        const response = await apiRequest<Response>(
          requestPath,
          { signal: controller.signal },
          fallback
        )
        const data = transform(response)
        setResolved({
          path: requestPath,
          revision,
          result: {
            status: "ready",
            data,
            updatedAt: new Date().toISOString(),
          },
        })
      } catch (error) {
        if (controller.signal.aborted) return
        setResolved({
          path: requestPath,
          revision,
          result: {
            status: "error",
            error: error instanceof Error ? error.message : fallback,
          },
        })
      }
    }

    let timer: number | undefined
    if (delayMs > 0) timer = window.setTimeout(() => void load(), delayMs)
    else void load()
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [path, revision, fallback, transform, delayMs])

  if (!path) return { status: "idle" } as const
  if (resolved?.path !== path || resolved.revision !== revision)
    return { status: "loading" } as const
  return resolved.result
}
