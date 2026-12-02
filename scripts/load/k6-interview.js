/**
 * @file k6 200-VU End-to-End Adaptive Interview Load Test
 * Flow per VU iteration:
 *   1. POST /api/auth/register
 *   2. POST /api/sessions/start
 *   3. POST /api/sessions/:id/answer (x3 adaptive items, LLM mocked on server)
 *   4. POST /api/sessions/:id/finish
 *   5. GET  /api/sessions/:id/comprehensive-feedback
 *
 * Run against server started with:
 *   USE_MEMORY_DB=true BENCHMARK=true MOCK_LLM_DELAY_MS=50 node server/src/server.js
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:5000';

const answerDuration = new Trend('adaptiq_answer_duration', true);
const startDuration = new Trend('adaptiq_start_duration', true);
const reportDuration = new Trend('adaptiq_report_duration', true);
const flowFailureRate = new Rate('adaptiq_flow_failed');

export const options = {
  stages: [
    { duration: '10s', target: 50 },
    { duration: '15s', target: 200 },
    { duration: '25s', target: 200 },
    { duration: '10s', target: 0 }
  ],
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<2000'],
    adaptiq_flow_failed: ['rate<0.02']
  }
};

function authHeaders(token) {
  return {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    }
  };
}

let vuToken = null;

export default function () {
  let iterationOk = true;

  // 1. Register candidate once per virtual user (200 distinct accounts)
  if (!vuToken) {
    const uniqueEmail = `k6_vu${__VU}_${Date.now()}@loadtest.local`;
    const regRes = http.post(
      `${BASE_URL}/api/auth/register`,
      JSON.stringify({
        name: `Load Candidate ${__VU}`,
        email: uniqueEmail,
        password: 'LoadTestPassword123!'
      }),
      { headers: { 'Content-Type': 'application/json' }, tags: { name: 'POST /api/auth/register' } }
    );

    const regOk = check(regRes, {
      'register 201': (r) => r.status === 201,
      'has accessToken': (r) => Boolean(r.json('data.accessToken'))
    });

    if (!regOk) {
      flowFailureRate.add(1);
      return;
    }

    vuToken = regRes.json('data.accessToken');
  }

  const token = vuToken;
  const params = authHeaders(token);

  // 2. Start interview session
  const startRes = http.post(
    `${BASE_URL}/api/sessions/start`,
    JSON.stringify({ track: 'fullstack', isProctored: false }),
    { ...params, tags: { name: 'POST /api/sessions/start' } }
  );
  startDuration.add(startRes.timings.duration);

  const startOk = check(startRes, {
    'start session 201': (r) => r.status === 201,
    'has session id': (r) => Boolean(r.json('data.session.id') || r.json('data.session._id'))
  });

  if (!startOk) {
    flowFailureRate.add(1);
    return;
  }

  const sessionId = startRes.json('data.session.id') || startRes.json('data.session._id');
  let question = startRes.json('data.currentQuestion');

  // 3. Submit 3 adaptive answers
  for (let step = 0; step < 3 && question; step++) {
    const answerText =
      question.roundType === 'mcq' && Array.isArray(question.options) && question.options.length > 0
        ? question.options[0].text
        : `Answer step ${step + 1}: Stateless API workers paired with indexed MongoDB queries, connection pooling, and in-memory question caching sustain high concurrency under 200 virtual users.`;

    const ansRes = http.post(
      `${BASE_URL}/api/sessions/${sessionId}/answer`,
      JSON.stringify({
        questionId: String(question._id || question.id),
        answer: answerText,
        durationSeconds: 18
      }),
      { ...params, tags: { name: 'POST /api/sessions/:id/answer' } }
    );
    answerDuration.add(ansRes.timings.duration);

    const ansOk = check(ansRes, {
      'answer 200': (r) => r.status === 200
    });
    if (!ansOk) {
      iterationOk = false;
      break;
    }

    if (ansRes.json('data.isCompleted')) {
      question = null;
      break;
    }
    question = ansRes.json('data.nextQuestion');
    sleep(0.2);
  }

  // 4. Finish session
  const finishRes = http.post(
    `${BASE_URL}/api/sessions/${sessionId}/finish`,
    JSON.stringify({}),
    { ...params, tags: { name: 'POST /api/sessions/:id/finish' } }
  );
  if (!check(finishRes, { 'finish 200': (r) => r.status === 200 })) {
    iterationOk = false;
  }

  // 5. Fetch comprehensive report
  const reportRes = http.get(
    `${BASE_URL}/api/sessions/${sessionId}/comprehensive-feedback`,
    { ...params, tags: { name: 'GET /api/sessions/:id/comprehensive-feedback' } }
  );
  reportDuration.add(reportRes.timings.duration);
  if (!check(reportRes, { 'report 200': (r) => r.status === 200 })) {
    iterationOk = false;
  }

  flowFailureRate.add(iterationOk ? 0 : 1);
  sleep(0.3);
}
