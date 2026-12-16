import test from "node:test";
import assert from "node:assert/strict";
import {
  PairError,
  pair,
  parsePairLink,
  type FetchInit,
  type FetchLike,
} from "../pairing.ts";

function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; init: FetchInit }[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init });
    return {
      status,
      ok: status >= 200 && status < 300,
      json: async () => body,
    };
  };
  return { fetch, calls };
}

test("parsePairLink reads missioncontrol://pair links and accepts only https URLs", () => {
  const link = parsePairLink(
    "missioncontrol://pair?url=https%3A%2F%2Fmac.tailnet.ts.net%3A4318&code=ABCD2345&name=My%20Mac",
  );
  assert.deepEqual(link, {
    url: "https://mac.tailnet.ts.net:4318",
    code: "ABCD2345",
    name: "My Mac",
  });
  assert.deepEqual(
    parsePairLink("missioncontrol://pair/?url=https://mac.example&code=X1"),
    { url: "https://mac.example", code: "X1", name: null },
  );

  assert.throws(() => parsePairLink("https://mac.example"), /not a Mission Control/i);
  assert.throws(
    () => parsePairLink("missioncontrol://pair?url=http%3A%2F%2Fmac.example&code=X"),
    /https/i,
  );
  assert.throws(
    () => parsePairLink("missioncontrol://pair?url=wss%3A%2F%2Fmac.example&code=X"),
    /https/i,
  );
  assert.throws(
    () => parsePairLink("missioncontrol://pair?url=not-a-url&code=X"),
    /not valid/i,
  );
  assert.throws(() => parsePairLink("missioncontrol://pair?url=https://mac.example"), /code/i);
  assert.throws(() => parsePairLink("missioncontrol://pair?code=X"), /URL/i);
});

test("pair posts the code and device and returns the token and environment", async () => {
  const { fetch, calls } = fakeFetch(200, {
    token: "tok-1",
    environment: { id: "mac", name: "Mac", platform: "darwin", version: "1.2.3" },
  });
  const result = await pair({ url: "https://mac.example/", code: " CODE1 ", device: "Pixel", fetch });
  assert.deepEqual(result, {
    token: "tok-1",
    environment: { id: "mac", name: "Mac", platform: "darwin", version: "1.2.3" },
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://mac.example/pair");
  assert.equal(calls[0].init.method, "POST");
  assert.deepEqual(calls[0].init.headers, { "Content-Type": "application/json" });
  assert.deepEqual(JSON.parse(calls[0].init.body), { code: "CODE1", device: "Pixel" });
});

test("pair reports a wrong code, an expired code and an unreachable machine clearly", async () => {
  const wrong = fakeFetch(401, {
    error: { code: "unauthorized", message: "Pairing code is wrong." },
  });
  await assert.rejects(
    pair({ url: "https://mac.example", code: "NOPE", device: "Pixel", fetch: wrong.fetch }),
    (err: unknown) => {
      assert.ok(err instanceof PairError);
      assert.equal(err.code, "wrong_code");
      assert.match(err.message, /wrong/i);
      return true;
    },
  );

  const expired = fakeFetch(401, {
    error: { code: "unauthorized", message: "Pairing code has expired." },
  });
  await assert.rejects(
    pair({ url: "https://mac.example", code: "OLD", device: "Pixel", fetch: expired.fetch }),
    (err: unknown) => {
      assert.ok(err instanceof PairError);
      assert.equal(err.code, "code_expired");
      assert.match(err.message, /expired/i);
      return true;
    },
  );

  const unreachable: FetchLike = async () => {
    throw new TypeError("Network request failed");
  };
  await assert.rejects(
    pair({ url: "https://mac.example", code: "CODE", device: "Pixel", fetch: unreachable }),
    (err: unknown) => {
      assert.ok(err instanceof PairError);
      assert.equal(err.code, "unreachable");
      assert.match(err.message, /cannot reach/i);
      return true;
    },
  );

  const locked = fakeFetch(401, {
    error: { code: "unauthorized", message: "Pairing code has too many attempts." },
  });
  await assert.rejects(
    pair({ url: "https://mac.example", code: "CODE", device: "Pixel", fetch: locked.fetch }),
    (err: unknown) => {
      assert.ok(err instanceof PairError);
      assert.equal(err.code, "code_locked");
      return true;
    },
  );
});

test("pair rejects a non-https URL before calling fetch, and rejects a bad answer", async () => {
  let called = false;
  const fetch: FetchLike = async () => {
    called = true;
    return { status: 200, json: async () => ({}) };
  };
  await assert.rejects(
    pair({ url: "http://mac.example", code: "CODE", device: "Pixel", fetch }),
    (err: unknown) => {
      assert.ok(err instanceof PairError);
      assert.equal(err.code, "invalid");
      assert.match(err.message, /https/i);
      return true;
    },
  );
  assert.equal(called, false);

  const bad = fakeFetch(200, { token: "tok", environment: { name: "no id" } });
  await assert.rejects(
    pair({ url: "https://mac.example", code: "CODE", device: "Pixel", fetch: bad.fetch }),
    (err: unknown) => {
      assert.ok(err instanceof PairError);
      assert.equal(err.code, "invalid");
      return true;
    },
  );
});
