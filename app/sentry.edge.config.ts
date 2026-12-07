// This file configures the initialization of Sentry for edge features (middleware, edge routes, and so on).
// The config you add here will be used whenever one of the edge features is loaded.
// Note that this config is unrelated to the Vercel Edge Runtime and is also required when running locally.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: "https://a267475ad61eb120ac13ecddd7379eb7@o4510766458601472.ingest.de.sentry.io/4510766459912272",
  enabled: process.env.NODE_ENV === "production",

  tracesSampleRate: 0.1,

  // Enable logs to be sent to Sentry
  enableLogs: true,

  // Enable sending user PII (Personally Identifiable Information)
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/options/#sendDefaultPii
  sendDefaultPii: true,
  beforeSend(event) {
    const frames = event.exception?.values?.[0]?.stacktrace?.frames;
    if (!frames || frames.length === 0) return event;
    // `wrangler dev` runs a production build on a developer's machine, so local
    // runs would otherwise report as production (JIKI-FRONT-END-60, -61).
    if (frames.some((f) => (f.filename ?? "").includes("/.wrangler/tmp/"))) return null;
    const isExtensionFrame = (url: string) =>
      url.startsWith("chrome-extension://") ||
      url.startsWith("moz-extension://") ||
      url.startsWith("safari-web-extension://");
    const hasAppFrame = frames.some((f) => {
      const url = f.filename ?? "";
      return url !== "" && url !== "<anonymous>" && !isExtensionFrame(url);
    });
    return hasAppFrame ? event : null;
  }
});
