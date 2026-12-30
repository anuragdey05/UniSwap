import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "./csp";

function directives(env: Record<string, string | undefined> = {}) {
  const policy = contentSecurityPolicy("abc123", env);
  return Object.fromEntries(
    policy.split("; ").map((part) => {
      const [name, ...sources] = part.split(" ");
      return [name, sources];
    }),
  );
}

describe("contentSecurityPolicy", () => {
  it("runs only scripts that carry the request's nonce", () => {
    const scripts = directives({ NODE_ENV: "production" })["script-src"];
    expect(scripts).toContain("'nonce-abc123'");
    expect(scripts).toContain("'strict-dynamic'");
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
  });

  it("blocks framing, plugins and foreign form targets", () => {
    const policy = directives();
    expect(policy["frame-ancestors"]).toEqual(["'none'"]);
    expect(policy["object-src"]).toEqual(["'none'"]);
    expect(policy["base-uri"]).toEqual(["'self'"]);
    expect(policy["form-action"]).toEqual(["'self'"]);
  });

  it("allows the configured Supabase project over https and wss", () => {
    const connect = directives({ NEXT_PUBLIC_SUPABASE_URL: "https://ref.supabase.co/" })["connect-src"];
    expect(connect).toEqual(["'self'", "https://ref.supabase.co", "wss://ref.supabase.co"]);
  });

  it("allows photo uploads to and views from the storage host", () => {
    const policy = directives({ R2_ENDPOINT: "https://acct.r2.cloudflarestorage.com/bucket" });
    expect(policy["connect-src"]).toContain("https://acct.r2.cloudflarestorage.com");
    expect(policy["img-src"]).toEqual(["'self'", "blob:", "data:", "https://acct.r2.cloudflarestorage.com"]);
  });

  it("allows the Turnstile challenge frame", () => {
    expect(directives()["frame-src"]).toEqual(["https://challenges.cloudflare.com"]);
  });

  it("ignores settings that are missing or are not web addresses", () => {
    const policy = directives({ NEXT_PUBLIC_SUPABASE_URL: "", R2_ENDPOINT: "x; script-src *" });
    expect(policy["connect-src"]).toEqual(["'self'"]);
    expect(policy["script-src"]).not.toContain("*");
  });
});
