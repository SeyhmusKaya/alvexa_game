// Health endpoint + stats — basit smoke/baseline
// Calistirma: k6 run load-tests/health.k6.js
// Varsayilan hedef: BASE_URL=http://localhost:3000

import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE_URL || 'http://localhost:3000';

export const options = {
  scenarios: {
    health_smoke: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '10s', target: 50 },   // Ramp up
        { duration: '30s', target: 50 },   // Steady state
        { duration: '5s',  target: 0 },    // Ramp down
      ],
      gracefulStop: '10s',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<200', 'p(99)<500'],   // 95% < 200ms, 99% < 500ms
    http_req_failed:   ['rate<0.01'],                 // Hata < %1
  },
};

export default function () {
  // /health probe
  const hRes = http.get(`${BASE}/health`, { tags: { endpoint: 'health' } });
  check(hRes, {
    'health 200':            (r) => r.status === 200,
    'health has status:ok':  (r) => r.body && r.body.indexOf('"status":"ok"') >= 0,
  });

  sleep(0.5 + Math.random() * 0.5); // 0.5-1.0s jitter
}
