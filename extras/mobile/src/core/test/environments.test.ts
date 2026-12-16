import test from "node:test";
import assert from "node:assert/strict";
import { createEnvironments } from "../environments.ts";
import { fakeStorage } from "../testing.ts";

test("environments add, list, rename and remove with tokens in secrets", () => {
  const storage = fakeStorage();
  const secrets = fakeStorage();
  const environments = createEnvironments({ storage, secrets, random: () => 0.5 });

  const mac = environments.add({
    id: "mac",
    name: "Mac",
    url: "https://mac.tailnet.ts.net:4318",
    token: "secret-mac",
  });
  assert.deepEqual(mac, { id: "mac", name: "Mac", url: "https://mac.tailnet.ts.net:4318" });
  assert.equal(environments.token("mac"), "secret-mac");
  assert.equal(environments.list().length, 1);
  assert.equal("token" in (environments.list()[0] as object), false);

  const dump = storage.dump();
  assert.equal(dump["mc.environments"].includes("secret-mac"), false);
  assert.equal(dump["mc.token.mac"], undefined);
  assert.equal(secrets.dump()["mc.token.mac"], "secret-mac");

  const linux = environments.add({
    id: "linux",
    name: "Linux",
    url: "https://linux.tailnet.ts.net",
    token: "secret-linux",
  });
  assert.equal(linux.id, "linux");
  assert.deepEqual(
    environments.getSnapshot().environments.map((env) => env.id),
    ["mac", "linux"],
  );

  let notified = 0;
  const unsubscribe = environments.subscribe(() => {
    notified += 1;
  });
  environments.rename("mac", "Main Mac");
  assert.equal(environments.get("mac")?.name, "Main Mac");
  assert.equal(notified, 1);
  unsubscribe();

  environments.remove("mac");
  assert.equal(environments.get("mac"), null);
  assert.equal(environments.token("mac"), null);
  assert.equal(secrets.getItem("mc.token.mac"), null);
  assert.equal(secrets.dump()["mc.token.mac"], undefined);
  assert.deepEqual(environments.list().map((env) => env.id), ["linux"]);
});

test("pairing an already known machine updates its url and token, keeping its name", () => {
  const storage = fakeStorage();
  const secrets = fakeStorage();
  const environments = createEnvironments({ storage, secrets, random: () => 0.25 });
  environments.add({
    id: "mac",
    name: "My Mac",
    url: "https://old.example",
    token: "old-token",
  });
  const updated = environments.add({
    id: "mac",
    name: "Bridge name",
    url: "https://new.example",
    token: "new-token",
  });
  assert.deepEqual(updated, {
    id: "mac",
    name: "My Mac",
    url: "https://new.example",
  });
  assert.equal(environments.token("mac"), "new-token");
  assert.equal(environments.list().length, 1);
});

test("environments persist across a restart and generate ids when missing", () => {
  const storage = fakeStorage();
  const secrets = fakeStorage();
  const first = createEnvironments({ storage, secrets, random: () => 0.25 });
  first.add({ name: "First", url: "https://first", token: "t1" });
  const added = first.list()[0];
  assert.match(added.id, /^env_/);

  const second = createEnvironments({ storage, secrets });
  assert.deepEqual(second.list(), [added]);
  assert.equal(second.token(added.id), "t1");

  second.setToken(added.id, "t2");
  assert.equal(second.token(added.id), "t2");
});

test("environments ignore corrupt storage", () => {
  const storage = fakeStorage({ "mc.environments": "{not json" });
  const environments = createEnvironments({ storage, secrets: fakeStorage() });
  assert.deepEqual(environments.list(), []);
});
