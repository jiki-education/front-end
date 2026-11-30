/**
 * @jest-environment node
 */
import worker from "@/worker-wrapper";
import { AUTHENTICATION_COOKIE_NAME } from "@/lib/auth/cookie-config";

// The OpenNext build output, which doesn't exist when tests run.
jest.mock("../../.open-next/worker.js", () => ({ __esModule: true, default: { fetch: jest.fn() } }), {
  virtual: true
});

const render: jest.Mock = jest.requireMock("../../.open-next/worker.js").default.fetch;
const env = { ENVIRONMENT: "production", DEPLOY_ID: "abc1234" };
const LIVE_CACHE_CONTROL = "public, max-age=600, s-maxage=600";
const CLEAR_NAV_COOKIE = "internal-nav=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT";

let stored: Map<string, Response>;
let renders: number;

beforeEach(() => {
  stored = new Map();
  renders = 0;
  render.mockReset();
  render.mockImplementation((request: Request) => Promise.resolve(page(request)));
  Object.assign(globalThis, { caches: { open: () => Promise.resolve(fakeCache()) } });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "caches");
});

describe("worker-wrapper edge cache", () => {
  it("serves a logged-out visitor the page rendered for an earlier one", async () => {
    const miss = await visit("/blog");
    const hit = await visit("/blog");

    expect(miss.headers.get("X-Cache")).toBe("MISS");
    expect(hit.headers.get("X-Cache")).toBe("HIT");
    expect(await hit.text()).toBe(await miss.text());
    expect(render).toHaveBeenCalledTimes(1);
  });

  it("shares the page between visitors whose cookies differ", async () => {
    await visit("/blog", { headers: { cookie: "ph_session=one" } });
    const hit = await visit("/blog", { headers: { cookie: "ph_session=two" } });

    expect(hit.headers.get("X-Cache")).toBe("HIT");
  });

  it("sends cookies to the visitor who caused the render and to nobody else", async () => {
    render.mockImplementation(() =>
      Promise.resolve(page(undefined, { cookies: [CLEAR_NAV_COOKIE, "visitor=1; Path=/"] }))
    );

    const miss = await visit("/blog");
    const hit = await visit("/blog");

    expect(miss.headers.getSetCookie()).toEqual([CLEAR_NAV_COOKIE, "visitor=1; Path=/"]);
    expect(hit.headers.get("X-Cache")).toBe("HIT");
    expect(hit.headers.getSetCookie()).toEqual([]);
    expect([...stored.values()].flatMap((response) => response.headers.getSetCookie())).toEqual([]);
  });

  it("stores the page with its own Cache-Control, and sends that on a hit and a miss", async () => {
    const miss = await visit("/blog");
    const hit = await visit("/blog");

    expect([...stored.values()][0].headers.get("Cache-Control")).toBe(LIVE_CACHE_CONTROL);
    expect(miss.headers.get("Cache-Control")).toBe(LIVE_CACHE_CONTROL);
    expect(hit.headers.get("Cache-Control")).toBe(LIVE_CACHE_CONTROL);
    // So that browsers count the time already spent at the edge.
    expect(hit.headers.get("Age")).toBe("60");
    expect(hit.headers.get("Vary")).toBe("Cookie");
  });

  it("never reads or writes the cache for a signed-in visitor", async () => {
    await visit("/blog");
    const signedIn = await visit("/blog", { headers: { cookie: `${AUTHENTICATION_COOKIE_NAME}=42` } });
    await visit("/help", { headers: { cookie: `${AUTHENTICATION_COOKIE_NAME}=42` } });

    expect(signedIn.headers.get("X-Cache")).toBeNull();
    expect(render).toHaveBeenCalledTimes(3);
    expect(stored.size).toBe(1);
  });

  it("never reads or writes the cache for an RSC request", async () => {
    await visit("/blog");
    const rsc = await visit("/blog", { headers: { rsc: "1" } });
    await visit("/help", { headers: { rsc: "1" } });

    expect(rsc.headers.get("X-Cache")).toBeNull();
    expect(stored.size).toBe(1);
  });

  // A HEAD response has no body, so storing one would blank the page.
  it.each(["HEAD", "POST"])("never reads or writes the cache for a %s request", async (method) => {
    await visit("/blog");
    const response = await visit("/blog", { method });
    await visit("/help", { method });

    expect(response.headers.get("X-Cache")).toBeNull();
    expect(stored.size).toBe(1);
  });

  // Next embeds the query string in the HTML.
  it("does not store a page rendered with a query param outside the cache key", async () => {
    await visit("/blog?gclid=someone");
    const next = await visit("/blog");

    expect(next.headers.get("X-Cache")).toBe("MISS");
    expect(await next.text()).not.toContain("someone");
  });

  it("serves a stored page to a visitor with a query param outside the cache key", async () => {
    await visit("/blog");
    const hit = await visit("/blog?utm_source=newsletter");

    expect(hit.headers.get("X-Cache")).toBe("HIT");
  });

  it("stores a filtered list separately from the unfiltered one", async () => {
    await visit("/help");
    const filtered = await visit("/help?tag=billing");
    const filteredAgain = await visit("/help?tag=billing");

    expect(filtered.headers.get("X-Cache")).toBe("MISS");
    expect(filteredAgain.headers.get("X-Cache")).toBe("HIT");
    expect(await filteredAgain.text()).toContain("?tag=billing");
  });

  it("does not store a response that isn't an HTML document", async () => {
    render.mockImplementationOnce(() => Promise.resolve(page(undefined, { contentType: null })));

    await visit("/blog", { headers: { "x-middleware-prefetch": "1" } });
    const next = await visit("/blog");

    expect(next.headers.get("X-Cache")).toBe("MISS");
  });

  it("skips the cache outside production", async () => {
    await visit("/blog", {}, { ...env, ENVIRONMENT: "staging" });

    expect(stored.size).toBe(0);
  });
});

async function visit(path: string, init: RequestInit = {}, workerEnv = env): Promise<Response> {
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (promise: Promise<unknown>) => pending.push(promise) };
  const response: Response = await worker.fetch(new Request(`https://jiki.io${path}`, init), workerEnv, ctx);
  await Promise.all(pending);
  return response;
}

function page(
  request?: Request,
  {
    cookies = [CLEAR_NAV_COOKIE],
    contentType = "text/html; charset=utf-8"
  }: { cookies?: string[]; contentType?: string | null } = {}
): Response {
  const body = `render ${++renders} ${request ? new URL(request.url).search : ""}`;
  // Encoded so that Response doesn't add a Content-Type of its own.
  const response = new Response(new TextEncoder().encode(body), {
    headers: { "Cache-Control": LIVE_CACHE_CONTROL, Vary: "Cookie" }
  });
  if (contentType !== null) {
    response.headers.set("Content-Type", contentType);
  }
  cookies.forEach((cookie) => response.headers.append("Set-Cookie", cookie));
  return response;
}

// Follows Cloudflare's Cache API: a response with Set-Cookie is never stored,
// and a match carries an Age header.
function fakeCache() {
  return {
    match: (key: string) => {
      const response = stored.get(key)?.clone();
      response?.headers.set("Age", "60");
      return Promise.resolve(response);
    },
    put: (key: string, response: Response) => {
      if (!response.headers.has("Set-Cookie")) {
        stored.set(key, response);
      }
      return Promise.resolve();
    }
  };
}
