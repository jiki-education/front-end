import { FLIGHT_HEADERS, isFlightRequest } from "@/lib/cache/flight-requests";

describe("isFlightRequest", () => {
  it.each(FLIGHT_HEADERS)("returns true for a request with %s", (header) => {
    expect(isFlightRequest(new Headers({ [header]: "1", accept: "text/html" }))).toBe(true);
  });

  it("returns false for a document request", () => {
    expect(isFlightRequest(new Headers({ accept: "text/html" }))).toBe(false);
  });
});
