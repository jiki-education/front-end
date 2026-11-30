"use client";

import LoadingJiki from "@/components/ui/LoadingJiki";
import { hasClientNavigationStarted } from "@/lib/clientNavigation";
import { useState } from "react";

/**
 * On arrival, shows at once so that it follows on from the auth check's loading
 * screen. On a client-side navigation it is held back, so that a quick page
 * change doesn't flash it.
 *
 * The browser decides this each time the screen mounts, because the router keeps
 * the first loading UI it was sent and reuses it for later clicks. It is read
 * once per mount so that a click can't hide a screen that is already showing.
 */
export default function Loading() {
  const [delayed] = useState(hasClientNavigationStarted);

  return <LoadingJiki delayed={delayed} />;
}
