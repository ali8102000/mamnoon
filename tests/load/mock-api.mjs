import { createServer } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function createMockApi() {
  let nextId = 1;
  const requests = new Map();
  const counters = { created: 0, accepted: 0, completed: 0 };

  return createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(body));
    };

    if (req.method === "GET" && req.url === "/health") {
      return send(200, { status: "ok", mode: "isolated-mock" });
    }

    if (req.method === "GET" && req.url === "/metrics") {
      return send(200, { ...counters, requestsInMemory: requests.size });
    }

    if (req.method === "POST" && req.url === "/api/requests") {
      let payload;
      try {
        let raw = "";
        for await (const chunk of req) raw += chunk;
        payload = JSON.parse(raw);
      } catch {
        return send(400, { error: "invalid_json" });
      }

      if (
        typeof payload.customerId !== "string" ||
        typeof payload.serviceType !== "string"
      ) {
        return send(400, { error: "invalid_request" });
      }

      const id = String(nextId++);
      requests.set(id, { id, status: "searching" });
      counters.created += 1;
      return send(201, { id, status: "searching" });
    }

    const match = req.url?.match(/^\/api\/requests\/(\d+)\/(accept|complete)$/);
    if (req.method === "POST" && match) {
      const [, id, action] = match;
      const item = requests.get(id);
      if (!item) return send(404, { error: "request_not_found" });

      if (action === "accept" && item.status === "searching") {
        item.status = "accepted";
        counters.accepted += 1;
        return send(200, { id, status: item.status });
      }

      if (action === "complete" && item.status === "accepted") {
        item.status = "completed";
        counters.completed += 1;
        return send(200, { id, status: item.status });
      }

      return send(409, { error: "invalid_state_transition", status: item.status });
    }

    return send(404, { error: "not_found" });
  });
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT || 8787);
  const server = createMockApi();
  server.listen(port, "127.0.0.1", () => {
    process.stdout.write(`Isolated mock API listening on 127.0.0.1:${port}\n`);
  });
}
