/* Selfmetric tracking. Configure allowed landing and checkout domains in the dashboard. */
;(function () {
  "use strict"
  if (window.__selfmetricTracker) return
  window.__selfmetricTracker = true
  var tag = document.currentScript
  if (!tag) return
  var endpoint = new URL(tag.src, location.href).origin
  var keys = [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
    "src",
    "fbclid",
    "gclid",
    "ttclid",
  ]
  var config,
    attr,
    visitor,
    session,
    incoming = {}
  function uuid() {
    return crypto.randomUUID()
  }
  function cookie(name) {
    var match = document.cookie
      .split(";")
      .map(function (s) {
        return s.trim()
      })
      .find(function (s) {
        return s.indexOf(name + "=") === 0
      })
    try {
      return match ? decodeURIComponent(match.slice(name.length + 1)) : null
    } catch (_) {
      return null
    }
  }
  function read(key) {
    try {
      return localStorage.getItem(key) || cookie(key)
    } catch (_) {
      return cookie(key)
    }
  }
  function write(key, value, days) {
    try {
      localStorage.setItem(key, value)
    } catch (_) {
      /* cookie fallback */
    }
    var suffix =
      ";path=/;SameSite=Lax;max-age=" +
      days * 86400 +
      (location.protocol === "https:" ? ";Secure" : "")
    var parts = location.hostname.split(".")
    var root = parts
      .slice(
        /^(com|net|org|gov|edu|co)\.[a-z]{2}$/i.test(parts.slice(-2).join("."))
          ? -3
          : -2
      )
      .join(".")
    if (parts.length > 1)
      document.cookie =
        key + "=" + encodeURIComponent(value) + suffix + ";domain=." + root
    document.cookie = key + "=" + encodeURIComponent(value) + suffix
  }
  function decorate(href) {
    if (
      !config ||
      !attr ||
      !href ||
      /^(#|mailto:|tel:|javascript:)/i.test(href)
    )
      return href
    var u
    try {
      u = new URL(href, location.href)
    } catch (_) {
      return href
    }
    if (
      !["https:", "http:"].includes(u.protocol) ||
      (u.origin !== location.origin && !config.checkoutDomains.includes(u.host))
    )
      return href
    keys.forEach(function (key) {
      if (attr[key] && !u.searchParams.has(key))
        u.searchParams.set(key, attr[key])
    })
    u.searchParams.set("rt_vid", visitor)
    return u.toString()
  }
  function decorateAll(root) {
    if (root.nodeType !== 1 && root !== document) return
    var links = Array.from(root.querySelectorAll("a[href]"))
    if (root.matches && root.matches("a[href]")) links.push(root)
    links.forEach(function (a) {
      var href = a.getAttribute("href"),
        next = decorate(href)
      if (next !== href) a.setAttribute("href", next)
    })
  }
  var metaNames = {
    page_view: "PageView",
    view_content: "ViewContent",
    initiate_checkout: "InitiateCheckout",
    lead: "Lead",
    add_to_cart: "AddToCart",
  }
  var initialized = {},
    firstEvent = true
  function installPixels(current) {
    if (current.pixels.length) {
      if (!window.fbq) {
        var fbq = function () {
          fbq.callMethod
            ? fbq.callMethod.apply(fbq, arguments)
            : fbq.queue.push(arguments)
        }
        fbq.queue = []
        fbq.loaded = true
        fbq.version = "2.0"
        window.fbq = fbq
        if (!window._fbq) window._fbq = fbq
        var sdk = document.createElement("script")
        sdk.async = true
        sdk.src = "https://connect.facebook.net/en_US/fbevents.js"
        document.head.appendChild(sdk)
      }
      current.pixels.forEach(function (pixel) {
        if (!initialized[pixel]) {
          window.fbq("init", pixel)
          initialized[pixel] = true
        }
      })
    }
  }
  function send(type) {
    if (!metaNames[type] || !attr) return
    try {
      var lastActivity = Number(sessionStorage.getItem("_sm_activity"))
      if (!lastActivity || Date.now() - lastActivity > 1800000) session = uuid()
      sessionStorage.setItem("_sm_sid", session)
      sessionStorage.setItem("_sm_activity", String(Date.now()))
    } catch (_) {
      /* Storage unavailable. */
    }
    var received = {},
      currentQuery = new URL(location.href).searchParams
    keys.forEach(function (key) {
      var value = currentQuery.get(key)
      if (value) received[key] = value.slice(0, 500)
    })
    var id = uuid()
    var body = {
      eventId: id,
      occurredAt: new Date().toISOString(),
      visitorId: visitor,
      sessionId: session,
      type: type,
      url: location.origin + location.pathname,
      utms: attr,
      incoming: received,
      referrer: document.referrer,
      fbp: cookie("_fbp"),
      fbc: cookie("_fbc"),
    }
    // Re-check the destination after installation: a pause or page change must not
    // continue sending events to the previously configured browser pixel.
    var active = firstEvent
      ? Promise.resolve(config)
      : fetch(
          endpoint +
            "/api/collector/config?url=" +
            encodeURIComponent(body.url),
          { credentials: "omit" }
        ).then(function (r) {
          if (!r.ok) throw new Error()
          return r.json()
        })
    firstEvent = false
    active
      .then(function (current) {
        config = current
        installPixels(current)
        if (
          typeof window.fbq === "function" &&
          current.pixelEvents.includes(metaNames[type])
        )
          current.pixels.forEach(function (pixel) {
            window.fbq(
              "trackSingle",
              pixel,
              metaNames[type],
              {},
              { eventID: id }
            )
          })
        return fetch(endpoint + "/api/collector/collect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          mode: "cors",
          credentials: "omit",
          keepalive: true,
        })
      })
      .catch(function () {})
  }

  function matches(el, rule) {
    if (!rule || !rule.value || !el || !el.matches) return false
    if (rule.type === "text")
      return (el.value || el.textContent || "")
        .toLowerCase()
        .includes(rule.value.toLowerCase())
    if (rule.type === "url")
      return (el.getAttribute("href") || "").includes(rule.value)
    try {
      return el.matches(rule.value)
    } catch (_) {
      return false
    }
  }
  fetch(
    endpoint +
      "/api/collector/config?url=" +
      encodeURIComponent(location.origin + location.pathname),
    { credentials: "omit" }
  )
    .then(function (r) {
      if (!r.ok) throw new Error()
      return r.json()
    })
    .then(function (c) {
      config = c
      var forwarded = new URL(location.href).searchParams.get("rt_vid")
      var previousVisitor = read("_sm_vid")
      visitor =
        (/^[\w-]{8,100}$/.test(forwarded || "") ? forwarded : null) ||
        previousVisitor ||
        uuid()
      write("_sm_vid", visitor, 365)
      try {
        session =
          forwarded && previousVisitor && forwarded !== previousVisitor
            ? uuid()
            : sessionStorage.getItem("_sm_sid") || uuid()
        sessionStorage.setItem("_sm_sid", session)
      } catch (_) {
        session = uuid()
      }
      var stored
      try {
        stored = JSON.parse(read("_sm_attr") || "null")
      } catch (_) {
        stored = null
      }
      if (forwarded && previousVisitor && forwarded !== previousVisitor)
        stored = null
      if (
        stored &&
        (!Number.isFinite(stored.ts) ||
          stored.ts > Date.now() ||
          Date.now() - stored.ts > c.windowDays * 86400000)
      )
        stored = null
      var query = new URL(location.href).searchParams
      keys.forEach(function (key) {
        var v = query.get(key)
        if (v) incoming[key] = v.slice(0, 500)
      })
      if (Object.keys(incoming).length && (c.model === "last" || !stored))
        attr = Object.assign({}, incoming, { ts: Date.now() })
      else attr = stored || { ts: Date.now() }
      write("_sm_attr", JSON.stringify(attr), c.windowDays)
      if (attr.fbclid && !(cookie("_fbc") || "").endsWith("." + attr.fbclid))
        write("_fbc", "fb.1." + attr.ts + "." + attr.fbclid, 90)
      installPixels(config)
      decorateAll(document)
      new MutationObserver(function (changes) {
        changes.forEach(function (change) {
          if (change.type === "attributes") decorateAll(change.target)
          else change.addedNodes.forEach(decorateAll)
        })
      }).observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["href"],
      })
      document.addEventListener(
        "click",
        function (event) {
          var target = event.target
          if (!target || !target.closest) return
          for (var type of Object.keys(config.rules)) {
            var rule = config.rules[type]
            var el = null
            if (rule.type === "css") {
              try {
                el = target.closest(rule.value)
              } catch (_) {
                continue
              }
            } else {
              el = target.closest(
                'a,button,input[type="submit"],input[type="button"],[role="button"]'
              )
            }
            if (matches(el, rule)) {
              send(type)
              return
            }
          }
        },
        true
      )
      window.Selfmetric = {
        visitorId: visitor,
        track: send,
        decorate: decorate,
      }
      send("page_view")
    })
    .catch(function () {
      /* Disabled or unconfigured domain: no tracking. */
    })
})()
