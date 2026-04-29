// Auth akisi — register + login + /auth/me + refresh
// Calistirma: k6 run load-tests/auth-register-login.k6.js
// Note: her VU kendi username'siyle register eder → DB'de artik kalir.
// Temizlik icin: mysql> DELETE FROM users WHERE username LIKE 'k6_%';

import http from 'k6/http';
import { check, sleep, fail } from 'k6';

const BASE = __ENV.BASE_URL || 'http://localhost:3000';

export const options = {
  scenarios: {
    auth_flow: {
      executor: 'per-vu-iterations',
      vus: 10,
      iterations: 5, // 10 VU * 5 iter = 50 register
      maxDuration: '2m',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<500'],
    checks: ['rate>0.95'],
  },
};

function rand(len = 8) {
  return Math.random().toString(36).substring(2, 2 + len);
}

export default function () {
  const username = `k6_${__VU}_${__ITER}_${rand(4)}`;
  const password = 'k6testpass123';

  // 1. Register
  const regRes = http.post(
    `${BASE}/auth/register`,
    JSON.stringify({ username, password }),
    { headers: { 'Content-Type': 'application/json' }, tags: { endpoint: 'register' } },
  );
  const regOk = check(regRes, {
    'register 201':      (r) => r.status === 201,
    'has accessToken':   (r) => {
      try { return !!JSON.parse(r.body).accessToken; } catch { return false; }
    },
  });
  if (!regOk) { fail('register failed: ' + regRes.status + ' ' + regRes.body); }

  const regJson = JSON.parse(regRes.body);
  const accessToken = regJson.accessToken;
  const refreshToken = regJson.refreshToken;

  // 2. /auth/me
  const meRes = http.get(`${BASE}/auth/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    tags: { endpoint: 'me' },
  });
  check(meRes, {
    'me 200':           (r) => r.status === 200,
    'me has username':  (r) => r.body.indexOf(username.toLowerCase()) >= 0,
  });

  // 3. Refresh
  const refRes = http.post(
    `${BASE}/auth/refresh`,
    JSON.stringify({ refreshToken }),
    { headers: { 'Content-Type': 'application/json' }, tags: { endpoint: 'refresh' } },
  );
  check(refRes, {
    'refresh 200':       (r) => r.status === 200,
    'new accessToken':   (r) => {
      try { return !!JSON.parse(r.body).accessToken; } catch { return false; }
    },
  });

  sleep(0.3);
}
