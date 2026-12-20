// @vitest-environment node
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server"
import { NextRequest, type NextFetchEvent } from "next/server"
import { afterEach, expect, test, vi } from "vitest"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

test("the explicit Clerk proxy handles verification, API calls and browser scripts", async () => {
  const origin = "https://vault.example.com"
  const proxyUrl = origin + "/__clerk"
  vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_live_" + btoa("clerk.vault.example.com$"))
  vi.stubEnv("NEXT_PUBLIC_CLERK_PROXY_URL", proxyUrl)
  vi.stubEnv("CLERK_SECRET_KEY", "dummy-test-secret")
  const upstream = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(
    async () => new Response("proxied")
  )
  vi.stubGlobal("fetch", upstream)
  const { default: proxy, config } = await import("../proxy")

  for (const path of ["", "/v1/environment?test=1", "/npm/@clerk/clerk-js@6/dist/clerk.browser.js"]) {
    const url = proxyUrl + path
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true)
    const response = await proxy(new NextRequest(url), {} as NextFetchEvent)
    expect(response).toBeInstanceOf(Response)
    expect(await (response as Response).text()).toBe("proxied")
    const [target, options] = upstream.mock.calls.at(-1)!
    const dest = new URL(target)
    expect(dest.pathname + dest.search).toBe(path || "/")
    expect(new Headers(options.headers).get("Clerk-Proxy-Url")).toBe(proxyUrl)
  }
  expect(unstable_doesMiddlewareMatch({ config, url: origin + "/other.js" })).toBe(false)
})
