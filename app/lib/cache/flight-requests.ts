/**
 * Next's client router sends these headers when it navigates or prefetches, and
 * the server answers with flight data (text/x-component) at the page's own URL.
 * Next removes them from the request before middleware runs, so only the worker
 * wrapper, which sees the original request, can check them.
 */
export const FLIGHT_HEADERS = ["rsc", "next-router-prefetch", "next-router-state-tree", "next-router-segment-prefetch"];

export function isFlightRequest(headers: Headers): boolean {
  return FLIGHT_HEADERS.some((header) => headers.has(header));
}
