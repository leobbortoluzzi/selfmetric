import type { Context, Hono } from "hono"

export type Level = "campaign" | "adset" | "ad"

declare global {
  interface Env {
    WORKSPACE_SETUP_KEY?: string
  }
}

export type WorkerBindings = { Bindings: Env }
export type WorkerContext = Context<WorkerBindings>
export type WorkerApp = Hono<WorkerBindings>
