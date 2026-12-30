type Env = Record<string, string | undefined>;

const TURNSTILE = "https://challenges.cloudflare.com";

function originOf(value: string | undefined) {
  if (!value || !URL.canParse(value)) return undefined;
  const { origin, protocol } = new URL(value);
  return protocol === "https:" || protocol === "http:" ? origin : undefined;
}

/**
 * Builds the page's Content-Security-Policy. To let the browser reach a new
 * host, add its setting here rather than typing a wildcard.
 */
export function contentSecurityPolicy(nonce: string, env: Env = process.env) {
  const supabase = originOf(env.NEXT_PUBLIC_SUPABASE_URL);
  const photos = originOf(env.R2_ENDPOINT);
  const sentry = originOf(env.NEXT_PUBLIC_SENTRY_DSN);

  const directives: Record<string, (string | undefined | false)[]> = {
    "default-src": ["'self'"],
    "script-src": [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      // React's development build needs eval for its error stacks.
      env.NODE_ENV === "development" && "'unsafe-eval'",
    ],
    // React and next/image set style attributes, which cannot carry a nonce.
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "blob:", "data:", photos],
    "font-src": ["'self'"],
    "connect-src": ["'self'", supabase, supabase?.replace(/^http/, "ws"), photos, sentry],
    "frame-src": [TURNSTILE],
    "worker-src": ["'self'", "blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };

  return Object.entries(directives)
    .map(([name, sources]) => [name, ...sources.filter(Boolean)].join(" "))
    .join("; ");
}
