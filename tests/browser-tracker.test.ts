import { afterEach, describe, expect, it, vi } from "vitest"
import tracker from "../public/t.js?raw"
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
async function install({
  forwarded = "",
  previous = "",
  existingSdk = false,
}: { forwarded?: string; previous?: string; existingSdk?: boolean } = {}) {
  let paused = false
  const local = new Map<string, string>(),
    session = new Map<string, string>(),
    scripts: { src?: string }[] = [],
    bodies: Record<string, unknown>[] = [],
    calls: unknown[][] = []
  if (previous) {
    local.set("_sm_vid", previous)
    local.set(
      "_sm_attr",
      JSON.stringify({ utm_source: "old-source", ts: Date.now() })
    )
  }
  const storage = (values: Map<string, string>) => ({
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  })
  const window: Record<string, unknown> = {}
  if (existingSdk) window.fbq = (...args: unknown[]) => calls.push(args)
  const document = {
    currentScript: { src: "https://app.example/t.js" },
    cookie: "",
    referrer: "https://ref.example/",
    documentElement: {},
    head: { appendChild: (script: { src?: string }) => scripts.push(script) },
    createElement: () => ({}),
    querySelectorAll: () => [],
    addEventListener: () => {},
  }
  vi.stubGlobal("window", window)
  vi.stubGlobal("document", document)
  vi.stubGlobal(
    "location",
    new URL(
      "https://landing.example/a?utm_source=new-source" +
        (forwarded ? "&rt_vid=" + forwarded : "")
    )
  )
  vi.stubGlobal("localStorage", storage(local))
  vi.stubGlobal("sessionStorage", storage(session))
  vi.stubGlobal(
    "MutationObserver",
    class {
      observe() {}
    }
  )
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input, init) => {
      if (String(input).includes("/config"))
        return Response.json({
          pixels: paused
            ? []
            : [String(input).includes("%2Fb") ? "987654321" : "123456789"],
          pixelEvents: ["PageView", "InitiateCheckout"],
          checkoutDomains: ["pay.example"],
          windowDays: 30,
          model: "first",
          rules: {},
        })
      bodies.push(JSON.parse(init.body))
      return Response.json({ received: true })
    })
  )
  new Function(tracker)()
  await vi.waitFor(() => expect(bodies.length).toBe(1))
  return {
    window,
    local,
    session,
    scripts,
    bodies,
    calls,
    pause: () => {
      paused = true
    },
  }
}
describe("installed browser tracker", () => {
  it("resolves the new page's pixel and stops browser sends when paused", async () => {
    const result = await install({ existingSdk: true })
    const api = result.window.Selfmetric as { track: (type: string) => void }
    vi.stubGlobal(
      "location",
      new URL("https://landing.example/b?utm_source=other-source")
    )
    api.track("page_view")
    await vi.waitFor(() => expect(result.bodies.length).toBe(2))
    expect(result.calls.at(-1)?.slice(0, 3)).toEqual([
      "trackSingle",
      "987654321",
      "PageView",
    ])
    expect(result.bodies[1]).toMatchObject({
      url: "https://landing.example/b",
      incoming: { utm_source: "other-source" },
    })
    const before = result.calls.length
    result.pause()
    api.track("initiate_checkout")
    await vi.waitFor(() => expect(result.bodies.length).toBe(3))
    expect(result.calls.length).toBe(before)
  })
  it("loads the Meta SDK once and shares browser/server event IDs", async () => {
    const result = await install()
    expect(result.scripts).toEqual([
      expect.objectContaining({
        src: "https://connect.facebook.net/en_US/fbevents.js",
      }),
    ])
    const fbq = result.window.fbq as unknown as { queue: unknown[][] }
    expect(Array.from(fbq.queue[0])).toEqual(["init", "123456789"])
    expect(Array.from(fbq.queue[1])).toEqual([
      "trackSingle",
      "123456789",
      "PageView",
      {},
      { eventID: result.bodies[0].eventId },
    ])
    expect(result.bodies[0]).toMatchObject({
      incoming: { utm_source: "new-source" },
      referrer: "https://ref.example/",
    })
  })
  it("reuses a loaded SDK and honors the forwarded visitor rather than stale destination identity", async () => {
    const result = await install({
      forwarded: "forwarded-visitor",
      previous: "old-visitor",
      existingSdk: true,
    })
    expect(result.scripts).toHaveLength(0)
    expect(result.bodies[0]).toMatchObject({
      visitorId: "forwarded-visitor",
      utms: { utm_source: "new-source" },
    })
    const api = result.window.Selfmetric as {
      decorate: (url: string) => string
    }
    const checkout = new URL(api.decorate("https://pay.example/checkout"))
    expect(checkout.searchParams.get("rt_vid")).toBe("forwarded-visitor")
    expect(checkout.searchParams.get("utm_source")).toBe("new-source")
  })
  it("starts a fresh session after 30 minutes without changing the visitor", async () => {
    const result = await install({ existingSdk: true })
    const api = result.window.Selfmetric as { track: (type: string) => void }
    result.session.set("_sm_activity", String(Date.now() - 31 * 60000))
    api.track("initiate_checkout")
    await vi.waitFor(() => expect(result.bodies.length).toBe(2))
    expect(result.bodies[1].sessionId).not.toBe(result.bodies[0].sessionId)
    expect(result.bodies[1].visitorId).toBe(result.bodies[0].visitorId)
    expect(result.calls[2]).toEqual([
      "trackSingle",
      "123456789",
      "InitiateCheckout",
      {},
      { eventID: result.bodies[1].eventId },
    ])
  })
})
