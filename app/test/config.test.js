import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const config = JSON.parse(
  readFileSync(
    new URL("../src/staticwebapp.config.json", import.meta.url),
    "utf8",
  ),
);

test("enforces HTTPS with HSTS", () => {
  assert.match(
    config.globalHeaders["Strict-Transport-Security"],
    /max-age=31536000/,
  );
});

test("revalidates every file on every load", () => {
  assert.equal(config.globalHeaders["Cache-Control"], "no-cache");
});

test("no route overrides the cache policy", () => {
  const overrides = (config.routes ?? []).filter(
    (route) => route.headers?.["Cache-Control"],
  );
  assert.deepEqual(overrides, []);
});
