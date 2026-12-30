import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { config, proxy } from "./proxy";

const SUPABASE = "https://ref.supabase.co";

function base64url(value: unknown) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function sessionCookie() {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url({ sub: "u1", exp })}.c2ln`;
  const session = { access_token: token, refresh_token: "r", expires_at: exp, expires_in: 3600, token_type: "bearer", user: { id: "u1" } };
  return `sb-ref-auth-token=base64-${base64url(session)}`;
}

function visit(path: string, cookie?: string) {
  return proxy(new NextRequest(`https://uniswap.test${path}`, { headers: cookie ? { cookie } : {} }));
}

// Supabase Auth is the network boundary: it accepts or refuses the token.
function supabaseAuthAnswers(status: number) {
  vi.stubGlobal("fetch", vi.fn(async () =>
    Response.json(status === 200 ? { id: "u1", aud: "authenticated" } : { msg: "invalid JWT" }, { status })));
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "key");
  supabaseAuthAnswers(401);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("login gate", () => {
  it("sends signed-out visitors to login and remembers where they were going", async () => {
    const response = await visit("/listings/7?tab=bids");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://uniswap.test/login?next=%2Flistings%2F7%3Ftab%3Dbids");
  });

  it("answers signed-out API calls with 401", async () => {
    expect((await visit("/api/photos")).status).toBe(401);
  });

  it("refuses a session that Supabase rejects", async () => {
    expect((await visit("/", sessionCookie())).status).toBe(307);
  });

  it("lets signed-in students through", async () => {
    supabaseAuthAnswers(200);
    const response = await visit("/", sessionCookie());
    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it.each(["/login", "/auth/callback", "/api/cron/photos", "/api/health"])("leaves %s open", async (path) => {
    expect((await visit(path)).headers.get("x-middleware-next")).toBe("1");
  });

  it.each(["/login-as", "/authors", "/api/cronies", "/api/healthy"])("does not open the lookalike %s", async (path) => {
    expect((await visit(path)).headers.get("x-middleware-next")).toBeNull();
  });
});

describe("missing Supabase settings", () => {
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", ""));

  it("refuses to serve the marketplace", async () => {
    expect((await visit("/")).status).toBe(503);
  });

  it("still serves the login page", async () => {
    expect((await visit("/login")).status).toBe(200);
  });

  it("serves pages in local development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect((await visit("/")).status).toBe(200);
  });
});

describe("content security policy", () => {
  it("uses a new nonce for every request and passes it to the page", async () => {
    const [first, second] = await Promise.all([visit("/login"), visit("/login")]);
    const policy = first.headers.get("content-security-policy");
    expect(policy).toMatch(/'nonce-[^']+'/);
    expect(policy).not.toBe(second.headers.get("content-security-policy"));
    expect(first.headers.get("x-middleware-request-content-security-policy")).toBe(policy);
  });
});

describe("matcher", () => {
  const matches = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);

  it.each(["/", "/listings/7", "/listings/7.png", "/api/photos"])("covers %s", (path) => {
    expect(matches(path)).toBe(true);
  });

  it.each(["/_next/static/a.js", "/_next/image", "/favicon.ico", "/images/campus-camera.jpg", "/icon.svg"])(
    "skips the public file %s", (path) => {
      expect(matches(path)).toBe(false);
    });
});
