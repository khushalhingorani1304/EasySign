/**
 * Token bucket rate limiter, one bucket per key (user id).
 *
 * Each bucket holds up to `capacity` tokens and refills continuously at
 * `refillPerSec`. A request costs one token. This allows short bursts
 * (a user asking several questions quickly) while capping the sustained
 * rate, which is what bounds LLM spend per user.
 *
 * In-memory, so limits are per server instance. With several instances
 * this would move to Redis; the interface would stay the same.
 */
class TokenBucketLimiter {
  constructor({ capacity, refillPerSec, now = () => Date.now(), maxKeys = 10_000 }) {
    this.capacity = capacity;
    this.refillPerSec = refillPerSec;
    this.now = now;
    this.maxKeys = maxKeys;
    this.buckets = new Map();
  }

  take(key, cost = 1) {
    const t = this.now();
    let b = this.buckets.get(key);
    if (!b) {
      if (this.buckets.size >= this.maxKeys) this.evictOldest();
      b = { tokens: this.capacity, updated: t };
      this.buckets.set(key, b);
    }

    const elapsed = (t - b.updated) / 1000;
    b.tokens = Math.min(this.capacity, b.tokens + elapsed * this.refillPerSec);
    b.updated = t;

    if (b.tokens >= cost) {
      b.tokens -= cost;
      return { allowed: true, remaining: Math.floor(b.tokens), retryAfterSec: 0 };
    }
    const retryAfterSec = Math.ceil((cost - b.tokens) / this.refillPerSec);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  evictOldest() {
    // Map keeps insertion order; drop the first 10% to bound memory
    const n = Math.ceil(this.maxKeys / 10);
    for (const key of [...this.buckets.keys()].slice(0, n)) this.buckets.delete(key);
  }
}

/** Express middleware; keys by the authenticated user. */
function rateLimit(limiter) {
  return (req, res, next) => {
    const key = req.user?.id || req.ip;
    const r = limiter.take(key);
    res.set("X-RateLimit-Remaining", String(r.remaining));
    if (!r.allowed) {
      res.set("Retry-After", String(r.retryAfterSec));
      return res.status(429).json({
        success: false,
        message: `Too many AI requests. Try again in ${r.retryAfterSec}s.`,
      });
    }
    next();
  };
}

module.exports = { TokenBucketLimiter, rateLimit };
