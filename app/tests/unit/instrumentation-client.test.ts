// Verifies the noise filters wired into Sentry's client init. We mock Sentry.init
// to capture the config it's given, then assert that the ignoreErrors matchers
// catch the specific noise messages while leaving genuine, similar-looking errors
// (e.g. our own HTTP-status fetch failures) reportable.

type IgnoreMatcher = string | RegExp;

interface TestEvent {
  request?: { url?: string };
  exception?: { values?: { type?: string; value?: string; stacktrace?: { frames?: { filename?: string }[] } }[] };
  extra?: Record<string, unknown>;
}
interface InitOptions {
  ignoreErrors?: IgnoreMatcher[];
  beforeSend?: (event: TestEvent) => TestEvent | null;
}

const capturedInit: { options?: InitOptions } = {};

jest.mock("@sentry/nextjs", () => ({
  init: (options: InitOptions) => {
    capturedInit.options = options;
  },
  captureException: jest.fn(),
  captureRouterTransitionStart: jest.fn()
}));

// Replicates how Sentry's ignoreErrors decides whether a message is dropped: a
// string entry is a substring match, a RegExp entry is a `.test()` match.
function isIgnored(message: string, matchers: IgnoreMatcher[]): boolean {
  return matchers.some((m) => (typeof m === "string" ? message.includes(m) : m.test(message)));
}

describe("instrumentation-client Sentry ignoreErrors", () => {
  let ignoreErrors: IgnoreMatcher[];

  beforeAll(async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    // Sentry.init only runs in production, so force it for this import.
    Object.defineProperty(process.env, "NODE_ENV", { value: "production", configurable: true });
    await jest.isolateModulesAsync(async () => {
      await import("@/instrumentation-client");
    });
    Object.defineProperty(process.env, "NODE_ENV", { value: originalNodeEnv, configurable: true });
    ignoreErrors = capturedInit.options?.ignoreErrors ?? [];
  });

  it("initialises Sentry with an ignoreErrors list", () => {
    expect(ignoreErrors.length).toBeGreaterThan(0);
  });

  // JIKI-FRONT-END-5 (Chromium) and JIKI-FRONT-END-9 (Firefox): transient
  // client-side fetch failures where the request never completed.
  it("ignores transient fetch failures (Chromium and Firefox wording)", () => {
    expect(isIgnored("Failed to fetch", ignoreErrors)).toBe(true);
    expect(isIgnored("NetworkError when attempting to fetch resource.", ignoreErrors)).toBe(true);
  });

  it("still reports our own HTTP-status fetch errors", () => {
    // externalPricing.ts throws this on a real server error; the anchored matcher
    // must not swallow it.
    expect(isIgnored("Failed to fetch external pricing (500)", ignoreErrors)).toBe(false);
  });

  // JIKI-FRONT-END-3V: extension/password-manager patching the WebAuthn API.
  it("ignores the WebAuthn non-configurable-property redefinition", () => {
    expect(
      isIgnored('TypeError: can\'t redefine non-configurable property "isConditionalMediationAvailable"', ignoreErrors)
    ).toBe(true);
  });

  // JIKI-FRONT-END-3T: Firefox-internal media/network abort.
  it("ignores the Firefox internal input-stream error", () => {
    expect(isIgnored("Error in input stream", ignoreErrors)).toBe(true);
  });

  it("does not ignore unrelated genuine errors", () => {
    expect(isIgnored("Cannot read properties of undefined (reading 'user')", ignoreErrors)).toBe(false);
    expect(isIgnored("Something in the input stream broke unexpectedly for real", ignoreErrors)).toBe(false);
  });

  it("ignores the new browser and injected-object noise", () => {
    expect(isIgnored("Node.removeChild: The node to be removed is not a child of this node", ignoreErrors)).toBe(true);
    expect(isIgnored("network error", ignoreErrors)).toBe(true);
    expect(isIgnored("Permissions check failed", ignoreErrors)).toBe(true);
    expect(isIgnored("window.ArkWebPageSceneReady.onDomReady is not a function", ignoreErrors)).toBe(true);
    expect(isIgnored("WKWebView API client did not respond to this postMessage", ignoreErrors)).toBe(true);
    expect(
      isIgnored(
        "The media resource indicated by the src attribute or assigned media provider object was not suitable.",
        ignoreErrors
      )
    ).toBe(true);
  });

  it("still reports errors that only mention a network error or a permission", () => {
    expect(isIgnored("Saving failed after a network error", ignoreErrors)).toBe(false);
    expect(isIgnored("Permissions check failed for clipboard in our editor", ignoreErrors)).toBe(false);
  });
});

describe("instrumentation-client Sentry beforeSend", () => {
  let beforeSend: (event: TestEvent) => TestEvent | null;

  beforeAll(async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    Object.defineProperty(process.env, "NODE_ENV", { value: "production", configurable: true });
    await jest.isolateModulesAsync(async () => {
      await import("@/instrumentation-client");
    });
    Object.defineProperty(process.env, "NODE_ENV", { value: originalNodeEnv, configurable: true });
    beforeSend = capturedInit.options!.beforeSend!;
  });

  const ourFrame = { filename: "https://jiki.io/_next/static/chunks/1234-abcd.js" };

  function eventWith(frames: { filename?: string }[], url = "https://jiki.io/dashboard"): TestEvent {
    return { request: { url }, exception: { values: [{ type: "TypeError", value: "x", stacktrace: { frames } }] } };
  }

  it("keeps errors from our own code", () => {
    expect(beforeSend(eventWith([ourFrame]))).not.toBeNull();
  });

  it("drops errors when an extension's fetch or XHR wrapper is on the stack", () => {
    expect(beforeSend(eventWith([ourFrame, { filename: "executors/200.js" }]))).toBeNull();
    expect(beforeSend(eventWith([ourFrame, { filename: "app:///libs/requests.js" }]))).toBeNull();
    expect(beforeSend(eventWith([ourFrame, { filename: "content/popups-script.js" }]))).toBeNull();
    expect(beforeSend(eventWith([ourFrame, { filename: "page-script.js" }]))).toBeNull();
  });

  it("keeps our own chunks even if their names look like an extension's", () => {
    expect(
      beforeSend(eventWith([{ filename: "https://jiki.io/_next/static/chunks/executors/200.js" }]))
    ).not.toBeNull();
  });

  it("drops errors from pages on other sites", () => {
    expect(beforeSend(eventWith([ourFrame], "https://vexel.cc/get"))).toBeNull();
    expect(beforeSend(eventWith([ourFrame], "https://staging.jiki.io/dashboard"))).not.toBeNull();
  });

  it("drops the plain-object rejection from Edge for iOS", () => {
    const event: TestEvent = {
      request: { url: "https://jiki.io/auth/login" },
      extra: { __serialized__: { message: "Failed to send the request", status: 0, details: {} } }
    };
    expect(beforeSend(event)).toBeNull();
  });
});
