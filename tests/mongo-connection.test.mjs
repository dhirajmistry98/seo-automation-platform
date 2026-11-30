import test from "node:test";
import assert from "node:assert/strict";
import { createMongoConnection } from "../src/lib/mongo-connection.ts";

test("MongoDB does not connect in the background, and concurrent callers share a warm client", async () => {
  let created = 0, connected = 0;
  const client = { async connect() { connected++; }, async close() { assert.fail("Healthy pool must stay open"); } };
  const connection = createMongoConnection(() => { created++; return client; });
  await new Promise(setImmediate);
  assert.equal(created, 0);
  const results = await Promise.all([connection, connection, connection]);
  assert.ok(results.every((value) => value === client));
  assert.equal(await connection, client);
  assert.equal(created, 1);
  assert.equal(connected, 1);
});

test("MongoDB timeouts reject all waiting callers, close the failed pool, and recover on the next request", async () => {
  const timeout = new Error("TLS connection timed out");
  let created = 0, closed = 0;
  const healthy = { async connect() {}, async close() {} };
  const connection = createMongoConnection(() => ++created === 1 ? {
    async connect() { throw timeout; }, async close() { closed++; },
  } : healthy);
  const results = await Promise.allSettled([connection, connection]);
  assert.ok(results.every((r) => r.status === "rejected" && r.reason === timeout));
  assert.equal(created, 1);
  assert.equal(closed, 1);
  await new Promise(setImmediate);
  assert.equal(created, 1, "No background retry loop");
  assert.equal(await connection, healthy);
  assert.equal(await connection, healthy);
  assert.equal(created, 2);
});

test("MongoDB preserves the original failure if pool cleanup also fails", async () => {
  const timeout = new Error("Connection timeout");
  const connection = createMongoConnection(() => ({
    async connect() { throw timeout; }, async close() { throw new Error("Cleanup failed"); },
  }));
  assert.equal(await connection.catch((error) => error), timeout);
});

test("MongoDB constructor failures reject normally and do not poison later requests", async () => {
  const invalid = new Error("Invalid connection settings");
  let attempts = 0, finalized = 0;
  const healthy = { async connect() {}, async close() {} };
  const connection = createMongoConnection(() => { if (++attempts === 1) throw invalid; return healthy; });
  await assert.rejects(connection.finally(() => { finalized++; }), (error) => error === invalid);
  assert.equal(finalized, 1);
  assert.equal(await connection.then((client) => client), healthy);
});
