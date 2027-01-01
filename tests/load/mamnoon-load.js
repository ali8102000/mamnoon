import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:8787";
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE_URL)) {
  throw new Error("Safety guard: this test may target localhost only; production/staging URLs are blocked.");
}

export const options = {
  stages: [
    { duration: "20s", target: 10 },
    { duration: "20s", target: 25 },
    { duration: "20s", target: 50 },
    { duration: "20s", target: 100 },
    { duration: "10s", target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500"],
  },
};

const params = { headers: { "content-type": "application/json" } };

export default function () {
  const created = http.post(
    `${BASE_URL}/api/requests`,
    JSON.stringify({
      customerId: `synthetic-${__VU}`,
      serviceType: "taxi",
      pickup: { lat: 32.0, lng: 44.0 },
    }),
    params,
  );

  const createOk = check(created, {
    "request created": (response) => response.status === 201,
  });
  if (!createOk) return;

  const requestId = created.json("id");
  const accepted = http.post(`${BASE_URL}/api/requests/${requestId}/accept`, null, params);
  const acceptOk = check(accepted, {
    "request accepted": (response) => response.status === 200,
  });
  if (!acceptOk) return;

  const completed = http.post(`${BASE_URL}/api/requests/${requestId}/complete`, null, params);
  check(completed, {
    "request completed": (response) => response.status === 200,
  });

  sleep(0.2);
}
