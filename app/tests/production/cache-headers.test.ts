import { expect, test } from "@playwright/test";
import { FLIGHT_HEADERS } from "@/lib/cache/flight-requests";

const DOCUMENT = { accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" };
const CACHEABLE_ROUTES = ["/", "/blog"];

test.describe("cache headers on a production build", () => {
  for (const route of CACHEABLE_ROUTES) {
    test(`an anonymous document request to ${route} is public`, async ({ request }) => {
      const response = await request.get(route, { headers: DOCUMENT });

      expect(response.status()).toBe(200);
      expect(response.headers()["cache-control"]).toBe("public, max-age=600, s-maxage=600");
    });

    // Next strips these headers before the middleware runs, so a flight request
    // that also accepts HTML looks like a document to the middleware.
    for (const header of FLIGHT_HEADERS) {
      test(`a request to ${route} with ${header} that accepts HTML is never public`, async ({ request }) => {
        const response = await request.get(route, { headers: { ...DOCUMENT, [header]: "1" } });

        expect(response.headers()["cache-control"]).not.toContain("public");
      });
    }
  }
});
