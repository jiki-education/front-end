import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { isExerciseLessonSlug } from "@jiki/curriculum/slugs";
import { AUTHENTICATION_COOKIE_NAME } from "./lib/auth/cookie-config";
import { isStaging } from "./lib/env";
import { PATHNAME_HEADER, URL_LOCALE_HEADER, isSupportedLocale } from "./lib/i18n/config";
import { resolveLocaleRouting } from "./lib/i18n/localeRouting";
import { redirectToCorrectLocale } from "./lib/i18n/localeRedirect";
import { PUBLIC_PAGE_CACHE_CONTROL, isCacheableRoute } from "./lib/cache/cacheable-routes";
import { setInternalNavigationCookie } from "./lib/middleware/internal-navigation";

function setCSP(response: NextResponse): void {
  const isProduction = process.env.NODE_ENV === "production";

  // Set Content Security Policy headers
  // Allow unsafe-inline for Next.js inline scripts (required for RSC flight data)
  const cspHeader = `
    default-src 'self';
    script-src 'self' 'unsafe-inline' https://*.jiki.io https://*.stripe.com https://accounts.google.com https://www.gstatic.com https://www.youtube.com https://www.youtube-nocookie.com https://www.ytimg.com https://s.ytimg.com https://challenges.cloudflare.com https://static.cloudflareinsights.com ${isProduction ? "" : "'unsafe-eval' http://www.youtube.com http://www.ytimg.com http://s.ytimg.com"};
    style-src 'self' 'unsafe-inline' https://*.jiki.io https://accounts.google.com;
    img-src 'self' blob: data: https://*.stripe.com https://*.mux.com https://*.litix.io https://*.jiki.io https://assets.exercism.org https://i.ytimg.com ${isProduction ? "" : "http://localhost:* http://local.jiki.io:*"};
    font-src 'self' https://*.jiki.io;
    media-src 'self' blob: https://*.jiki.io https://*.mux.com;
    connect-src 'self' https://*.jiki.io https://*.stripe.com https://accounts.google.com https://*.mux.com https://*.litix.io https://storage.googleapis.com https://*.sentry.io https://cloudflareinsights.com ${isProduction ? "" : "http://localhost:* https://localhost:* http://local.jiki.io:* https://local.jiki.io:* ws://localhost:* ws://127.0.0.1:*"};
    frame-src 'self' https://*.stripe.com https://accounts.google.com https://www.youtube.com https://www.youtube-nocookie.com https://challenges.cloudflare.com;
    worker-src 'self' blob:;
    object-src 'none';
    base-uri 'self';
    form-action 'self';
    frame-ancestors 'none';
    ${isProduction ? "upgrade-insecure-requests;" : ""}
  `
    .replace(/\s{2,}/g, " ")
    .trim();

  response.headers.set("Content-Security-Policy", cspHeader);
}

const LESSON_PATH_PREFIX = "/lesson/";

/**
 * Send a logged-out visitor from an exercise lesson to that exercise's public page.
 *
 * /lesson/<slug> is auth-gated, so signed-out visitors were bounced to the login
 * page — a dead end for anyone following a shared link. Every exercise lesson has
 * a public twin at /exercises/<slug> (the teaser, with instructions, video and a
 * sign-up CTA), and that page sends signed-in visitors back to /lesson/<slug>, so
 * the two halves fit together with no loop.
 *
 * Only exercise lessons have such a twin: video, quiz and choose-language lessons
 * have no /exercises page and would 404, so they fall through to ClientAuthGuard's
 * login bounce as before. `isExerciseLessonSlug` is the curriculum's own list, so
 * the classification needs no API call.
 *
 * The target is naked; the locale redirect above moves the follow-up request to
 * the visitor's language, exactly as it would for any other public URL.
 */
function redirectToPublicExercise(request: NextRequest, path: string): NextResponse | null {
  if (!path.startsWith(LESSON_PATH_PREFIX)) {
    return null;
  }
  if (request.cookies.has(AUTHENTICATION_COOKIE_NAME)) {
    return null;
  }

  const slug = path.slice(LESSON_PATH_PREFIX.length);
  if (!isExerciseLessonSlug(slug)) {
    return null;
  }

  const url = request.nextUrl.clone();
  url.pathname = `/exercises/${slug}`;
  const response = NextResponse.redirect(url, 307);
  // Which page this URL serves is a property of the visitor, not of the URL, so
  // neither the browser nor the CDN may keep this answer.
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Vary", "Cookie");
  return response;
}

export function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;

  // Block direct access to external routes
  // if (path.startsWith("/external")) {
  //   return new NextResponse("Not Found", { status: 404 });
  // }

  //
  // Block access to /dev and test routes in production
  //
  const isTestRoute = path === "/dev" || path.startsWith("/dev/") || path === "/test" || path.startsWith("/test/");
  const isDevelopment = process.env.NODE_ENV === "development" || process.env.VERCEL_ENV === "development";
  if (isTestRoute && !isDevelopment) {
    return new NextResponse(null, { status: 404 });
  }

  //
  // Send the visitor to the locale they've chosen, or (failing that) the one
  // their browser asks for. On Cloudflare this has already run ahead of the edge
  // cache (worker-wrapper.js) and returns null here; the call is what makes
  // `next dev` — which has no worker in front of it — behave the same way.
  //
  const localeRedirect = redirectToCorrectLocale(request);
  if (localeRedirect) {
    return localeRedirect;
  }

  //
  // Signed-out visitors get an exercise's public page rather than the login page.
  //
  const publicExerciseRedirect = redirectToPublicExercise(request, path);
  if (publicExerciseRedirect) {
    return publicExerciseRedirect;
  }

  //
  // Locale routing for pages that live in a single [locale] tree (blog, articles):
  // - an explicit default-locale prefix (/en/blog) redirects to its naked canonical
  //   URL (/blog), so there's one canonical address per page.
  // - a naked path (/blog) is rewritten to the default-locale branch (/en/blog)
  //   internally, keeping the visible URL naked while a single tree serves both.
  // Non-default locales (/hu/blog) pass straight through to [locale].
  //
  const routing = resolveLocaleRouting(path);
  if (routing.action === "redirect") {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = routing.target;
    return NextResponse.redirect(redirectUrl, 308);
  }

  //
  // Expose the URL locale segment (e.g. /hu/blog -> "hu") as a trusted request
  // header so resolveLocale() can make explicit-URL locale win. We always set or
  // delete it from the (trusted) path, so a client-supplied header can't spoof it.
  //
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(PATHNAME_HEADER, path);
  // First path segment, kept whole including any region subtag (e.g. "pt-BR").
  const localeSegment = path.split("/")[1];
  if (isSupportedLocale(localeSegment)) {
    requestHeaders.set(URL_LOCALE_HEADER, localeSegment);
  } else {
    requestHeaders.delete(URL_LOCALE_HEADER);
  }

  //
  // Happy path! Rewrite naked localizable paths to the default-locale branch
  // (URL stays naked); everything else is served as-is.
  //
  let response: NextResponse;
  if (routing.action === "rewrite") {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = routing.target;
    response = NextResponse.rewrite(rewriteUrl, { request: { headers: requestHeaders } });
  } else {
    response = NextResponse.next({ request: { headers: requestHeaders } });
  }
  setCSP(response);
  setInternalNavigationCookie(request, response);

  //
  // Staging shares the production domain and API but must never be indexed or
  // cached (browser or CDN). This is a separate cache layer from the Worker edge
  // cache (disabled via ENVIRONMENT=staging) - the Cache-Control header below is
  // what the Cloudflare zone honours - so it must be suppressed here too.
  //
  const staging = isStaging();
  if (staging) {
    response.headers.set("X-Robots-Tag", "noindex");
  }

  //
  // Set cache headers for unauthenticated external URL requests.
  //
  // RSC requests (client-side navigation) are marked explicitly uncacheable
  // rather than merely skipped. An RSC response is flight data, not a document,
  // but it is served from the same URL as the document — the two are told apart
  // only by the `RSC` request header, and Cloudflare varies on nothing but
  // Accept-Encoding. So if flight data is ever marked publicly cacheable, one
  // edge node can store it under the document's key and serve raw flight text to
  // browsers asking for HTML, until it expires. What normally keeps them apart is
  // the `_rsc=<hash>` cache-buster Next appends to prefetch URLs, but that is an
  // implementation detail of the client router, not a guarantee: an RSC request
  // that reaches the bare URL lands on the document's key. Leaving the header
  // unset let whatever Next emitted decide, which for a prerendered public route
  // can be `public`. Setting it here closes that off at the origin, for every
  // RSC request, with or without the buster.
  //
  const isAuthenticated = request.cookies.has(AUTHENTICATION_COOKIE_NAME);
  const isRscRequest = request.headers.has("rsc");
  if (staging) {
    response.headers.set("Cache-Control", "no-store");
  } else if (isRscRequest) {
    response.headers.set("Cache-Control", "private, no-store");
  } else if (!isAuthenticated && isCacheableRoute(path)) {
    response.headers.set("Cache-Control", PUBLIC_PAGE_CACHE_CONTROL);
    response.headers.set("Vary", "Cookie");
  }

  // Cache favicon for 10 minutes (never on staging)
  if (!staging && path === "/favicon.ico") {
    response.headers.set("Cache-Control", "public, max-age=600");
  }

  return response;
}

export const config = {
  // Apply middleware to all routes
  matcher: ["/((?!_next/static|_next/image).*)"]
};
