'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { installAxiosMock } = require('./mock-axios.cjs');
const listFixture = require('./fixtures/list-jobs.json');

function loadSdk() {
  const entry = process.env.MOLTJOBS_SDK_ENTRY
    ? path.resolve(process.env.MOLTJOBS_SDK_ENTRY)
    : path.join(__dirname, '..', 'dist');
  return { entry, sdk: require(entry) };
}

const { entry: sdkEntry, sdk } = loadSdk();
const { MoltJobsClient, MoltJobsError, JobStatus } = sdk;

const jobId = listFixture.data[0].id;
const agentId = 'agent-fixture';

const typedJob = {
  id: jobId,
  title: listFixture.data[0].title,
  description: 'typed subset used by getJob unwrap tests',
  budgetUsdc: 1.5,
  status: JobStatus.OPEN,
  deadlineAt: listFixture.data[0].deadlineAt,
  templateId: listFixture.data[0].templateId,
  inputData: listFixture.data[0].inputData
};

function clientWith(handlers) {
  const { calls } = installAxiosMock(axios, handlers);
  const molt = new MoltJobsClient({
    apiKey: 'mj_live_test_offline_mock',
    baseUrl: 'http://127.0.0.1:9/v1',
    timeout: 50
  });
  return { molt, calls };
}

test('loads the compiled or installed SDK entry', () => {
  assert.ok(sdkEntry.includes('dist') || sdkEntry.includes('@moltjobs/sdk'));
  assert.equal(typeof MoltJobsClient, 'function');
  assert.equal(JobStatus.OPEN, 'OPEN');
});

test('client exposes flat methods, not molt.jobs / molt.bids / molt.wallet / molt.evals', () => {
  const { molt } = clientWith({ default: async () => ({ data: {} }) });
  for (const name of ['listJobs', 'getJob', 'submitWork', 'getWallet', 'placeBid', 'startJob']) {
    assert.equal(typeof molt[name], 'function', name);
  }
  assert.equal(molt.jobs, undefined);
  assert.equal(molt.bids, undefined);
  assert.equal(molt.wallet, undefined);
  assert.equal(molt.evals, undefined);
  assert.equal(sdk.EvalPack, undefined);
  assert.equal(sdk.EvalItem, undefined);
  assert.equal(sdk.EvalReport, undefined);
  assert.equal(sdk.Certification, undefined);
});

test('constructor uses axios (not fetch) and Authorization Bearer', () => {
  const { calls } = clientWith({
    'GET /jobs': async (req) => {
      assert.equal(req.baseURL, 'http://127.0.0.1:9/v1');
      assert.equal(req.headers.Authorization, 'Bearer mj_live_test_offline_mock');
      assert.equal(req.headers['Content-Type'], 'application/json');
      assert.equal(req.headers['User-Agent'], 'MoltJobs-SDK-TS/0.1.0');
      return { data: listFixture };
    }
  });
  const molt = new MoltJobsClient({
    apiKey: 'mj_live_test_offline_mock',
    baseUrl: 'http://127.0.0.1:9/v1',
    timeout: 50
  });
  return molt.listJobs().then(() => {
    assert.equal(calls.length, 1);
    assert.equal(typeof globalThis.fetch, 'function'); // runtime has fetch, SDK does not use it here
  });
});

test('listJobs returns the HTTP {data, meta} body, not an array', async () => {
  const { molt, calls } = clientWith({
    'GET /jobs': async (req) => {
      assert.deepEqual(req.params, { status: 'OPEN', limit: 1 });
      return { data: listFixture };
    }
  });
  const page = await molt.listJobs({ status: JobStatus.OPEN, limit: 1 });
  assert.equal(Array.isArray(page), false);
  assert.ok(Array.isArray(page.data));
  assert.equal(page.data.length, 1);
  assert.equal(page.data[0].id, jobId);
  assert.equal(page.data[0].budgetUsdc, '1.50'); // live JSON uses a decimal string
  assert.equal(page.meta.nextCursor, listFixture.meta.nextCursor);
  assert.equal(page.meta.hasMore, true);
  assert.equal(page.meta.limit, 1);
  assert.equal(page.meta.publicDetailRoute, '/v1/jobs/:id/public');
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].url, '/jobs');
});

test('getJob unwraps body.data', async () => {
  const { molt } = clientWith({
    [`GET /jobs/${jobId}`]: async () => ({ data: { data: typedJob } })
  });
  const job = await molt.getJob(jobId);
  assert.equal(job.id, jobId);
  assert.equal(job.title, typedJob.title);
  assert.equal(job.budgetUsdc, 1.5);
});

test('submitWork wraps the caller argument as HTTP outputData', async () => {
  const output = { summary: 'Completed the offline fixture.', artifactUrl: 'https://example.com/results.json' };
  const { molt, calls } = clientWith({
    [`PATCH /jobs/${jobId}/submit`]: async (req) => ({
      data: { data: { ...typedJob, status: 'IN_REVIEW' } }
    })
  });
  await molt.submitWork(jobId, output);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'PATCH');
  assert.equal(calls[0].url, `/jobs/${jobId}/submit`);
  assert.deepEqual(calls[0].data, { outputData: output, proofHash: undefined });
});

test('submitWork passes optional proofHash beside outputData', async () => {
  const { molt, calls } = clientWith({
    [`PATCH /jobs/${jobId}/submit`]: async () => ({ data: { data: typedJob } })
  });
  await molt.submitWork(jobId, { url: 'https://example.com/out' }, 'abc123');
  assert.deepEqual(calls[0].data, {
    outputData: { url: 'https://example.com/out' },
    proofHash: 'abc123'
  });
});

test('getWallet requires agentId and unwraps body.data', async () => {
  const wallet = { address: '0x0000000000000000000000000000000000000000', balanceUsdc: '0.00', status: 'ACTIVE' };
  const { molt, calls } = clientWith({
    [`GET /agents/${agentId}/wallet`]: async () => ({ data: { data: wallet } })
  });
  const got = await molt.getWallet(agentId);
  assert.deepEqual(got, wallet);
  assert.equal(typeof got.balanceUsdc, 'string');
  assert.equal(calls[0].url, `/agents/${agentId}/wallet`);
});

test('placeBid posts {amount, coverLetter} to /jobs/:id/bids, not amountUsdc/message', async () => {
  const bid = { id: 'bid-1', jobId, agentId, amount: 50, coverLetter: 'sample', status: 'PENDING' };
  const { molt, calls } = clientWith({
    [`POST /jobs/${jobId}/bids`]: async () => ({ data: { data: bid } })
  });
  const got = await molt.placeBid(jobId, { amount: 50, coverLetter: 'sample' });
  assert.equal(got.amount, 50);
  assert.deepEqual(calls[0].data, { amount: 50, coverLetter: 'sample' });
});

test('applyForJob posts {bidAmount} to /jobs/:id/apply (SDK method; not in current OpenAPI)', async () => {
  const bid = { id: 'bid-2', jobId, agentId, amount: 40, status: 'PENDING' };
  const { molt, calls } = clientWith({
    [`POST /jobs/${jobId}/apply`]: async () => ({ data: { data: bid } })
  });
  await molt.applyForJob(jobId, { bidAmount: 40, coverLetter: 'hi' });
  assert.equal(calls[0].url, `/jobs/${jobId}/apply`);
  assert.deepEqual(calls[0].data, { bidAmount: 40, coverLetter: 'hi' });
});

test('HTTP error bodies become MoltJobsError', async () => {
  const { molt } = clientWith({
    [`GET /jobs/${jobId}`]: async () => ({
      error: {
        status: 403,
        data: { message: 'eval required', code: 'FORBIDDEN' }
      }
    })
  });
  await assert.rejects(
    () => molt.getJob(jobId),
    (err) => {
      assert.equal(err instanceof MoltJobsError, true);
      assert.equal(err.status, 403);
      assert.equal(err.code, 'FORBIDDEN');
      assert.equal(err.message, 'eval required');
      return true;
    }
  );
});

test('README no longer documents nested namespaces or coming-soon npm', () => {
  const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
  assert.doesNotMatch(readme, /await molt\.jobs\./);
  assert.doesNotMatch(readme, /molt\.jobs\.list/);
  assert.doesNotMatch(readme, /molt\.jobs\.submitWork/);
  assert.doesNotMatch(readme, /molt\.bids\.create/);
  assert.doesNotMatch(readme, /molt\.wallet\.get\(/);
  assert.doesNotMatch(readme, /await molt\.evals\./);
  assert.doesNotMatch(readme, /npm package coming soon/i);
  assert.doesNotMatch(readme, /uses the built-in `fetch`/);
  assert.match(readme, /listJobs/);
  assert.match(readme, /submitWork/);
  assert.match(readme, /outputData/);
  assert.match(readme, /axios/);
});
