import { beforeEach, describe, expect, it, vi } from "vitest"
import { ApiError, apiRequest, jsonRequest } from "../src/lib/api-client"
import { mapApiSale } from "../src/lib/sale-mapper"
import type { ApiSale } from "../src/lib/api-types"

beforeEach(() => vi.restoreAllMocks())

describe("API client", () => {
  it("retains HTTP status and the server message", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "Sua sessão expirou." }), {
        status: 401,
      })
    )
    await expect(apiRequest("/api/sales")).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
      message: "Sua sessão expirou.",
    })
  })
  it("handles non-JSON failures and invalid successful responses", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("Unavailable", { status: 503 }))
      .mockResolvedValueOnce(new Response("Invalid JSON"))
    await expect(
      apiRequest("/api/sales", undefined, "Tente novamente.")
    ).rejects.toMatchObject({ status: 503, message: "Tente novamente." })
    await expect(apiRequest("/api/sales")).rejects.toBeInstanceOf(ApiError)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
  it("does not publish a response when its request is cancelled during decoding", async () => {
    const controller = new AbortController()
    const response = new Response()
    vi.spyOn(response, "json").mockImplementation(async () => {
      controller.abort()
      return { sales: [] }
    })
    vi.spyOn(globalThis, "fetch").mockResolvedValue(response)
    await expect(
      apiRequest("/api/sales", { signal: controller.signal })
    ).rejects.toMatchObject({ name: "AbortError" })
  })
  it("serializes mutation bodies without losing false or zero", () => {
    expect(
      JSON.parse(String(jsonRequest("PUT", { enabled: false, amount: 0 }).body))
    ).toEqual({ enabled: false, amount: 0 })
  })
})

const sale: ApiSale = {
  external_id: "order-1",
  provider: "cakto",
  status: "refused",
  currency: "BRL",
  amount_minor: 0,
  amount_brl: 0,
  occurred_at: "2026-09-30T12:00:00Z",
  product_name: "Curso",
}

describe("sale presentation mapping", () => {
  it("preserves zero values and declined orders", () => {
    expect(mapApiSale(sale)).toMatchObject({
      id: "order-1",
      gateway: "Cakto",
      status: "Recusada",
      amount: 0,
      matched: false,
    })
  })
  it("keeps foreign revenue pending until conversion and uses gross currency independently", () => {
    const result = mapApiSale({
      ...sale,
      currency: "USD",
      amount_minor: 2500,
      amount_brl: null,
      gross_minor: 3000,
      gross_currency: "EUR",
      campaign_id: "12345",
      status: "approved",
      is_recurring: 1,
    })
    expect(result.amount).toBe(0)
    expect(result.amountLabel).toContain("aguardando PTAX")
    expect(result.grossLabel).toContain("€")
    expect(result).toMatchObject({
      status: "Aprovada",
      matched: true,
      recurring: true,
    })
  })
})
