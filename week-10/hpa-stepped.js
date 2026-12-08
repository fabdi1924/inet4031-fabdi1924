import http from 'k6/http';
import { check } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';

export const options = {
  scenarios: {
    stepped: {
      executor: 'ramping-arrival-rate',
      startRate: 3,                 // ≈ baseline 2.86 req/s
      timeUnit: '1s',
      preAllocatedVUs: 10,
      maxVUs: 60,
      stages: [
        { target: 3,  duration: '30s' },   // baseline
        { target: 10, duration: '90s' },   // > 3x (8.6), hold for HPA
        { target: 15, duration: '90s' },   // peak ~5x
        { target: 10, duration: '30s' },
        { target: 3,  duration: '30s' },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
  },
};

export default function () {
  const res = http.get(`${BASE_URL}/`);
  check(res, { 'status 200': (r) => r.status === 200 });
}