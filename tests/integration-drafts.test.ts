import { describe, expect, it } from "vitest"
import {
  metaDraftSnapshot,
  pixelDraftSnapshot,
} from "../src/lib/integration-drafts"

describe("integration form changes", () => {
  const pixel = {
    name: "Loja",
    events: ["Purchase", "PageView"],
    adsets: [
      { account_id: "act_2", adset_id: "30", pixel_id: "1" },
      { account_id: "act_1", adset_id: "40", pixel_id: "1" },
    ],
  }

  it("treats reselected events and ad sets as the original pixel", () => {
    const restored = {
      ...pixel,
      events: ["PageView", "Purchase"],
      adsets: [
        pixel.adsets[1],
        { account_id: "act_2", adset_id: "30", adset_name: "Oferta" },
      ],
    }
    expect(pixelDraftSnapshot(restored)).toBe(pixelDraftSnapshot(pixel))
    expect(pixel.events[0]).toBe("Purchase")
    expect(pixel.adsets[0].account_id).toBe("act_2")
  })

  it("detects changes to the pixel, its events and account bindings", () => {
    const original = pixelDraftSnapshot(pixel)
    for (const change of [
      { name: "Curso" },
      { events: ["Purchase"] },
      {
        adsets: [{ ...pixel.adsets[0], account_id: "act_3" }, pixel.adsets[1]],
      },
    ]) {
      expect(pixelDraftSnapshot({ ...pixel, ...change })).not.toBe(original)
    }
  })

  it("ignores only the order of selected Meta accounts", () => {
    const form = { name: "Loja", accountIds: ["act_2", "act_1"] }
    const original = metaDraftSnapshot(form)
    expect(metaDraftSnapshot({ ...form, accountIds: ["act_1", "act_2"] })).toBe(
      original
    )
    expect(metaDraftSnapshot({ ...form, accountIds: ["act_1"] })).not.toBe(
      original
    )
    expect(metaDraftSnapshot({ ...form, name: "Curso" })).not.toBe(original)
  })
})
