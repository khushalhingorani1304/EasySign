const test = require("node:test");
const assert = require("node:assert");
const { TokenBucketLimiter } = require("../ai/rateLimiter");

test("allows a burst up to capacity, then blocks", () => {
  let t = 0;
  const l = new TokenBucketLimiter({ capacity: 3, refillPerSec: 1, now: () => t });
  assert.ok(l.take("u").allowed);
  assert.ok(l.take("u").allowed);
  assert.ok(l.take("u").allowed);
  const r = l.take("u");
  assert.strictEqual(r.allowed, false);
  assert.strictEqual(r.retryAfterSec, 1);
});

test("refills over time and never above capacity", () => {
  let t = 0;
  const l = new TokenBucketLimiter({ capacity: 2, refillPerSec: 0.5, now: () => t });
  l.take("u"); l.take("u");
  assert.strictEqual(l.take("u").allowed, false);
  t += 2000; // one token back
  assert.strictEqual(l.take("u").allowed, true);
  t += 60_000;
  assert.strictEqual(l.take("u").remaining, 1);
});

test("users have separate buckets", () => {
  const l = new TokenBucketLimiter({ capacity: 1, refillPerSec: 0.01, now: () => 0 });
  assert.ok(l.take("a").allowed);
  assert.ok(l.take("b").allowed);
  assert.strictEqual(l.take("a").allowed, false);
});

test("memory stays bounded", () => {
  const l = new TokenBucketLimiter({ capacity: 1, refillPerSec: 1, maxKeys: 100 });
  for (let i = 0; i < 1000; i++) l.take(`u${i}`);
  assert.ok(l.buckets.size <= 100);
});
