import assert from "node:assert/strict";
import { test } from "node:test";
import { createBackend, type RpcClient } from "../../lib/backend/api.ts";

function clientReturning(response: unknown) {
  const calls: unknown[] = [];
  const client = {
    rpc(name: string, args?: unknown) {
      calls.push([name, args]);
      return Promise.resolve(response);
    },
  } as RpcClient;
  return { client, calls };
}

test("returns the function's data", async () => {
  const { client, calls } = clientReturning({ data: { currentPrice: 120 }, error: null });
  const result = await createBackend(client).placeBid("listing-1", 500);
  assert.deepEqual(result, { ok: true, data: { currentPrice: 120 } });
  assert.deepEqual(calls, [["place_bid", { p_listing_id: "listing-1", p_maximum_amount: 500 }]]);
});

test("passes a known database error on with its message", async () => {
  const { client } = clientReturning({
    data: null,
    error: { code: "P0001", hint: "bid_too_low", message: "Bid at least ₹130." },
  });
  assert.deepEqual(await createBackend(client).placeBid("l", 1), {
    ok: false,
    error: { code: "bid_too_low", message: "Bid at least ₹130." },
  });
});

test("hides the text of an unexpected database error", async () => {
  const { client } = clientReturning({
    data: null,
    error: { code: "XX000", hint: null, message: "internal table detail" },
  });
  const result = await createBackend(client).getMe();
  assert.equal(result.ok, false);
  assert.equal(!result.ok && result.error.code, "unavailable");
  assert.doesNotMatch(JSON.stringify(result), /internal/);
});

test("reports a malformed id as invalid input", async () => {
  const { client } = clientReturning({ data: null, error: { code: "22P02", hint: null, message: "x" } });
  const result = await createBackend(client).getListing("nonsense");
  assert.equal(!result.ok && result.error.code, "invalid_input");
});

test("reports a refused function call as not signed in", async () => {
  const { client } = clientReturning({ data: null, error: { code: "42501", hint: null, message: "x" } });
  const result = await createBackend(client).getMe();
  assert.equal(!result.ok && result.error.code, "not_signed_in");
});

test("turns a thrown network failure into unavailable", async () => {
  const client = { rpc: () => Promise.reject(new Error("offline")) } as unknown as RpcClient;
  const result = await createBackend(client).getMe();
  assert.equal(!result.ok && result.error.code, "unavailable");
});
