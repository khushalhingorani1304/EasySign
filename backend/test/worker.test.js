const test = require("node:test");
const assert = require("node:assert");
const { Worker } = require("../ai/worker");

function memoryStore(jobs) {
  return {
    jobs,
    async claim() {
      const job = jobs.find((j) => j.status === "queued" && j.nextRunAt <= Date.now());
      if (!job) return null;
      job.status = "running";
      job.attempts++;
      return job;
    },
    async complete(job, result) { job.status = "done"; job.result = result; },
    async retry(job, err, when) { job.status = "queued"; job.nextRunAt = when.getTime(); job.error = err.message; },
    async fail(job, err) { job.status = "failed"; job.error = err.message; },
  };
}

const job = (id) => ({ id, status: "queued", attempts: 0, nextRunAt: 0 });
const quiet = { warn() {}, error() {} };

test("runs queued jobs and stores results", async () => {
  const store = memoryStore([job(1), job(2)]);
  const w = new Worker({ store, handler: async (j) => j.id * 10, logger: quiet });
  w.running = true;
  await w.tick();
  w.running = false;
  assert.deepStrictEqual(store.jobs.map((j) => [j.status, j.result]), [["done", 10], ["done", 20]]);
});

test("respects the concurrency limit", async () => {
  const store = memoryStore([job(1), job(2), job(3)]);
  let peak = 0, live = 0;
  const w = new Worker({
    store, concurrency: 2, logger: quiet,
    handler: async () => { live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 20)); live--; },
  });
  w.running = true;
  await w.tick();
  w.running = false;
  assert.strictEqual(peak, 2);
  assert.strictEqual(store.jobs.filter((j) => j.status === "done").length, 2);
});

test("retries transient errors with backoff, then fails", async () => {
  const store = memoryStore([job(1)]);
  const w = new Worker({ store, maxAttempts: 2, backoffMs: 0, logger: quiet, handler: async () => { throw new Error("timeout"); } });
  w.running = true;
  await w.tick();
  assert.strictEqual(store.jobs[0].status, "queued");
  await w.tick();
  w.running = false;
  assert.strictEqual(store.jobs[0].status, "failed");
  assert.strictEqual(store.jobs[0].attempts, 2);
});

test("permanent errors are not retried", async () => {
  const store = memoryStore([job(1)]);
  const err = Object.assign(new Error("not a PDF"), { permanent: true });
  const w = new Worker({ store, logger: quiet, handler: async () => { throw err; } });
  w.running = true;
  await w.tick();
  w.running = false;
  assert.strictEqual(store.jobs[0].status, "failed");
  assert.strictEqual(store.jobs[0].attempts, 1);
});
