import test from "node:test";
import assert from "node:assert/strict";
import { createMockApi } from "./mock-api.mjs";

test("mock request lifecycle is valid and counted", async (t) => {
  const server = createMockApi();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const address = server.address();
  const base = `http://127.0.0.1:${address.port}`;
  const create = await fetch(`${base}/api/requests`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ customerId: "synthetic-1", serviceType: "taxi" }),
  });
  assert.equal(create.status, 201);
  const request = await create.json();

  const accept = await fetch(`${base}/api/requests/${request.id}/accept`, { method: "POST" });
  assert.equal(accept.status, 200);
  assert.equal((await accept.json()).status, "accepted");

  const complete = await fetch(`${base}/api/requests/${request.id}/complete`, { method: "POST" });
  assert.equal(complete.status, 200);
  assert.equal((await complete.json()).status, "completed");

  const metrics = await fetch(`${base}/metrics`).then((response) => response.json());
  assert.deepEqual(
    { created: metrics.created, accepted: metrics.accepted, completed: metrics.completed },
    { created: 1, accepted: 1, completed: 1 },
  );
});

test("mock API rejects invalid state transitions", async (t) => {
  const server = createMockApi();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const base = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(`${base}/api/requests/999/complete`, { method: "POST" });
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, "request_not_found");
});
