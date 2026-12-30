import type { BrowserOptions } from "@sentry/nextjs";

// Reports errors without names, emails, cookies or message text. Sentry 11 collects
// all of that unless it is turned off here.
export const sentryOptions = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN),
  // A sample keeps 1,500 students within the free plan.
  tracesSampleRate: 0.05,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    databaseQueryData: false,
    stackFrameVariables: false,
  },
} satisfies BrowserOptions;
