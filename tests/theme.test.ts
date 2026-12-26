import { describe, expect, it } from "vitest"
import shell from "../index.html?raw"
import mark from "../public/selfmetric.svg?raw"
import styles0 from "../src/styles/foundation.css?raw"
import styles1 from "../src/styles/dashboard-base.css?raw"
import styles2 from "../src/styles/controls.css?raw"
import styles3 from "../src/styles/theme.css?raw"
import styles4 from "../src/styles/dashboard-theme.css?raw"
import styles5 from "../src/styles/reports.css?raw"
import styles6 from "../src/styles/tracking.css?raw"
import webhooksCss from "../src/styles/webhooks.css?raw"
import operationsCss from "../src/styles/operations.css?raw"
import designSystemCss from "../src/styles/design-system.css?raw"

const themeCss = [
  styles0,
  styles1,
  styles2,
  styles3,
  styles4,
  styles5,
  styles6,
  webhooksCss,
  operationsCss,
  designSystemCss,
].join("\n")

type Color = number[]

function contrast(foreground: Color, background: Color) {
  function luminance(color: Color) {
    return color.reduce((sum, channel, index) => {
      const value = channel / 255
      const linear =
        value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
      return sum + linear * [0.2126, 0.7152, 0.0722][index]
    }, 0)
  }
  const left = luminance(foreground)
  const right = luminance(background)
  return (Math.max(left, right) + 0.05) / (Math.min(left, right) + 0.05)
}

function declarations(selector: string) {
  const block = themeCss.match(
    new RegExp(`${selector.replace(".", "\\.")}\\s*\\{([^}]+)`)
  )?.[1]
  if (!block) throw new Error(`Missing theme: ${selector}`)
  return Object.fromEntries(
    Array.from(block.matchAll(/--([\w-]+):\s*([^;]+);/g), ([, name, value]) => [
      name,
      value,
    ])
  )
}

function palette(selector: string) {
  const values = { ...declarations(":root"), ...declarations(selector) }
  function resolve(name: string): Color {
    const value = values[name]
      ?.replace(/\s+/g, " ")
      .replace(/\(\s+/g, "(")
      .replace(/\s+\)/g, ")")
      .trim()
    if (/^#[\da-f]{6}$/i.test(value)) {
      return [1, 3, 5].map((offset) =>
        parseInt(value.slice(offset, offset + 2), 16)
      )
    }
    const alias = value?.match(/^var\(--([\w-]+)\)$/)
    if (alias) return resolve(alias[1])
    const mix = value?.match(
      /^color-mix\(in srgb, var\(--([\w-]+)\) (\d+)%, var\(--([\w-]+)\)\)$/
    )
    if (mix) {
      const weight = Number(mix[2]) / 100
      const background = resolve(mix[3])
      return resolve(mix[1]).map(
        (channel, index) => channel * weight + background[index] * (1 - weight)
      )
    }
    throw new Error(`Unsupported theme color: ${name}=${value}`)
  }
  return resolve
}

describe.each([":root"])("%s theme contrast", (selector) => {
  const color = palette(selector)

  it("keeps body and secondary text readable on every main surface", () => {
    for (const background of ["background", "card", "muted", "sidebar"]) {
      for (const foreground of [
        "foreground",
        "muted-foreground",
        "primary-text",
      ]) {
        expect(
          contrast(color(foreground), color(background)),
          `${foreground} on ${background}`
        ).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it("keeps component foregrounds readable", () => {
    for (const surface of [
      "primary-action",
      "secondary",
      "accent",
      "popover",
      "card",
    ]) {
      expect(
        contrast(
          color(
            `${surface === "primary-action" ? "primary" : surface}-foreground`
          ),
          color(surface)
        )
      ).toBeGreaterThanOrEqual(4.5)
    }
  })

  it("keeps icons and focus outlines visible", () => {
    for (const surface of ["background", "card", "muted"]) {
      expect(
        contrast(color("foreground"), color(surface))
      ).toBeGreaterThanOrEqual(3)
      expect(contrast(color("ring"), color(surface))).toBeGreaterThanOrEqual(3)
    }
  })

  it("keeps rendered chart strokes visible", () => {
    for (const series of ["chart-revenue-stroke", "chart-spend-stroke"]) {
      expect(contrast(color(series), color("card"))).toBeGreaterThanOrEqual(3)
    }
    expect(
      contrast(color("chart-revenue-stroke"), color("chart-spend-stroke"))
    ).toBeGreaterThanOrEqual(3)
  })

  it("keeps status labels and the highlighted profit readable", () => {
    for (const tone of ["positive", "warning", "negative"]) {
      expect(
        contrast(color(`${tone}-ink`), color(`${tone}-surface`))
      ).toBeGreaterThanOrEqual(4.5)
    }
    for (const tone of ["key-result-ink", "key-result-muted"]) {
      expect(
        contrast(color(tone), color("key-result-surface"))
      ).toBeGreaterThanOrEqual(4.5)
    }
    expect(
      contrast(color("destructive-foreground"), color("destructive"))
    ).toBeGreaterThanOrEqual(4.5)
    expect(
      contrast(color("warning-ink"), color("surface"))
    ).toBeGreaterThanOrEqual(4.5)
  })

  it("keeps hover actions and active navigation readable", () => {
    expect(
      contrast(color("primary-foreground"), color("primary-hover"))
    ).toBeGreaterThanOrEqual(4.5)
    expect(
      contrast(color("sidebar-primary-foreground"), color("sidebar-primary"))
    ).toBeGreaterThanOrEqual(4.5)
    expect(
      contrast(color("sidebar-accent-foreground"), color("sidebar-accent"))
    ).toBeGreaterThanOrEqual(4.5)
    expect(
      contrast(color("primary-text"), color("selection-surface"))
    ).toBeGreaterThanOrEqual(4.5)
  })

  it("keeps error text readable on cards and tinted alerts", () => {
    const tinted = color("destructive").map(
      (channel, index) => channel * 0.2 + color("card")[index] * 0.8
    )
    expect(
      contrast(color("destructive-text"), color("card"))
    ).toBeGreaterThanOrEqual(4.5)
    expect(contrast(color("destructive-text"), tinted)).toBeGreaterThanOrEqual(
      4.5
    )
  })
})

describe("semantic theme colors", () => {
  it("resolves semantic roles to the current design palette", () => {
    const color = palette(":root")
    expect(color("background")).toEqual([248, 248, 248])
    expect(color("card")).toEqual([255, 255, 255])
    expect(color("primary-action")).toEqual([0, 0, 0])
    expect(color("sidebar-primary")).toEqual(color("primary-action"))
    expect(color("sidebar-accent-foreground")).toEqual(color("primary-text"))
    expect(color("sidebar-accent")).toEqual(color("selection-surface"))
    expect(color("key-result-surface")).not.toEqual(color("primary-action"))
  })

  it("keeps the palette, browser chrome and brand mark monochrome", () => {
    const sources = [themeCss, shell, mark].join("\n")
    for (const [hex, value] of sources.matchAll(/#([\da-f]{3,8})\b/gi)) {
      const digits = value.length <= 4 ? 1 : 2
      const channel = value.slice(0, digits)
      expect(value.slice(0, 3 * digits), hex).toBe(channel.repeat(3))
    }
    for (const [rgb, channels] of sources.matchAll(/\brgba?\(([^)]+)\)/gi)) {
      const [red, green, blue] = channels.trim().split(/[\s,]+/)
      expect([green, blue], rgb).toEqual([red, red])
    }
    expect(sources).not.toMatch(/\b(?:hsla?|hwb|(?:ok)?l(?:ab|ch)|color)\(/i)
    expect(shell).toContain(
      `name="theme-color" content="${declarations(":root")["color-canvas"]}"`
    )
    expect(mark).toContain(`fill="${declarations(":root")["color-black"]}"`)
  })

  it("uses tokens instead of fixed colors in element rules", () => {
    const elementRules = themeCss.replace(/--[\w-]+:[^;]+;/g, "")
    expect(elementRules).not.toMatch(/#[\da-f]{3,8}\b/i)
    expect(elementRules).not.toMatch(/(?:rgb|hsl)a?\(/)
    expect(elementRules).not.toMatch(
      /(?:color|background|fill|stroke):\s*(?:white|black)\b/
    )
    expect(elementRules).not.toMatch(/color:\s*var\(--muted\)/)
  })

  it("uses the palette instead of element-specific dark overrides", () => {
    expect(themeCss).not.toMatch(/\.dark\s+\.[\w-]/)
    expect(themeCss).toContain("background: var(--sidebar-accent)")
    expect(themeCss).toContain("background: var(--overlay)")
  })

  it("keeps the native control reset from overriding UI component colors", () => {
    expect(themeCss).toContain("button:not([data-slot])")
    expect(themeCss).not.toContain('button:not([data-slot="button"])')
  })

  it("matches each chart fill to its series", () => {
    expect(themeCss).toMatch(
      /\.chart-area-revenue\s*\{\s*fill: var\(--chart-1\)/
    )
    expect(themeCss).toMatch(/\.chart-area-spend\s*\{\s*fill: var\(--chart-2\)/)
    expect(themeCss).toContain("stroke-dasharray: 6 4")
  })

  it("uses the documented light color scheme", () => {
    expect(themeCss.split(":root {")[1].split("}")[0]).toContain(
      "color-scheme: light"
    )
    expect(themeCss).not.toMatch(/\.dark\s*\{/)
  })
})
