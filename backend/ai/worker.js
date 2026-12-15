/**
 * Background job runner with retries.
 *
 * Storage is injected (claim / complete / retry / fail), so the same loop
 * runs against MongoDB in the app and an in-memory store in tests.
 * Claiming is a single atomic update in the store, so two server
 * instances never run the same job.
 */
class Worker {
  constructor({ store, handler, concurrency = 2, pollMs = 1000, maxAttempts = 3, backoffMs = 5000, logger = console }) {
    Object.assign(this, { store, handler, concurrency, pollMs, maxAttempts, backoffMs, logger });
    this.running = false;
    this.active = 0;
    this.timer = null;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.tick();
  }

  async stop() {
    this.running = false;
    clearTimeout(this.timer);
    while (this.active > 0) await new Promise((r) => setTimeout(r, 50));
  }

  /** Fills free slots, then schedules the next poll. Exposed for tests. */
  async tick() {
    const started = [];
    while (this.running && this.active < this.concurrency) {
      const job = await this.store.claim();
      if (!job) break;
      started.push(this.run(job));
    }
    if (this.running) this.timer = setTimeout(() => this.tick(), this.pollMs);
    return Promise.all(started);
  }

  async run(job) {
    this.active++;
    try {
      const result = await this.handler(job);
      await this.store.complete(job, result);
    } catch (err) {
      const permanent = err.permanent === true;
      if (!permanent && job.attempts < this.maxAttempts) {
        const delay = this.backoffMs * 2 ** (job.attempts - 1);
        await this.store.retry(job, err, new Date(Date.now() + delay));
        this.logger.warn?.(`job ${job.id} failed (attempt ${job.attempts}), retrying in ${delay}ms: ${err.message}`);
      } else {
        await this.store.fail(job, err);
        this.logger.error?.(`job ${job.id} failed permanently: ${err.message}`);
      }
    } finally {
      this.active--;
    }
  }
}

module.exports = { Worker };
