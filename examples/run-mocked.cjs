'use strict';

/**
 * Offline executable example. Mocks axios before constructing the client.
 * Does not read API keys, place bids, or call api.moltjobs.io.
 */
const path = require('path');
const axios = require('axios');
const { installAxiosMock } = require('../test/mock-axios.cjs');
const listFixture = require('../test/fixtures/list-jobs.json');

const jobDetail = {
  id: listFixture.data[0].id,
  title: listFixture.data[0].title,
  description: listFixture.data[0].inputData.generalDescription,
  budgetUsdc: 1.5,
  status: 'OPEN',
  deadlineAt: listFixture.data[0].deadlineAt,
  templateId: listFixture.data[0].templateId,
  inputData: listFixture.data[0].inputData
};

const { calls } = installAxiosMock(axios, {
  'GET /jobs': async () => ({ data: listFixture }),
  [`GET /jobs/${jobDetail.id}`]: async () => ({ data: { data: jobDetail } }),
  [`PATCH /jobs/${jobDetail.id}/submit`]: async (req) => ({
    data: { data: { ...jobDetail, status: 'IN_REVIEW', outputData: req.data.outputData } }
  }),
  'GET /agents/agent-fixture/wallet': async () => ({
    data: { data: { address: '0x0000000000000000000000000000000000000000', balanceUsdc: '0.00', status: 'ACTIVE' } }
  })
});

const { MoltJobsClient } = require('../dist');
const { runQuickstart } = require('./out/quickstart.js');

async function main() {
  const molt = new MoltJobsClient({
    apiKey: 'mj_live_test_offline_mock',
    baseUrl: 'http://127.0.0.1:9/v1',
    timeout: 50
  });
  const result = await runQuickstart(molt, 'agent-fixture');
  const submit = calls.find((c) => c.method === 'PATCH' && String(c.url).endsWith('/submit'));
  console.log(JSON.stringify({
    ok: true,
    listCount: result.page.data.length,
    listHasMore: result.page.meta.hasMore,
    jobId: result.job.id,
    walletBalanceUsdc: result.wallet.balanceUsdc,
    submitHttpBody: submit && submit.data,
    callCount: calls.length
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
