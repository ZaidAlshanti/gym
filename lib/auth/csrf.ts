import "server-only";
import { ForbiddenError } from "@/lib/errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function getExpectedHost(request: Request): string {
  const forwardedHost = request.headers.get("x-forwarded-host");
  if (forwardedHost) {
    return forwardedHost.split(",")[0].trim().toLowerCase();
  }
  const host = request.headers.get("host");
  if (host) {
    return host.trim().toLowerCase();
  }
  return new URL(request.url).host.toLowerCase();
}

export function verifyCsrf(request: Request): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) {
    return;
  }

  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    throw new ForbiddenError("Cross-site request rejected");
  }

  const expectedHost = getExpectedHost(request);
  const origin = request.headers.get("origin");

  if (origin) {
    let originHost: string;
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch {
      throw new ForbiddenError("Invalid Origin header");
    }
    if (originHost !== expectedHost) {
      throw new ForbiddenError("Cross-origin request rejected");
    }
    return;
  }

  const referer = request.headers.get("referer");
  if (referer) {
    let refererHost: string;
    try {
      refererHost = new URL(referer).host.toLowerCase();
    } catch {
      throw new ForbiddenError("Invalid Referer header");
    }
    if (refererHost !== expectedHost) {
      throw new ForbiddenError("Cross-origin referer rejected");
    }
    return;
  }

  if (process.env.NODE_ENV === "production" && request.headers.get("cookie")) {
    throw new ForbiddenError("Missing Origin or Referer header");
  }
}
