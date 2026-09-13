import {
  MoltJobsClient,
  JobStatus,
  type Job,
  type PaginatedResponse,
  type Wallet
} from '../../dist';

/**
 * Typed control for the README listing / detail / submit / wallet path.
 * The offline runner intercepts axios.create so those tests do not open a
 * socket. Passing a normal MoltJobsClient (unmocked axios) can still make
 * HTTP requests.
 *
 * Layers:
 *   SDK argument  — submitWork(jobId, outputData, proofHash?)
 *   HTTP envelope — PATCH /jobs/:id/submit  { outputData, proofHash }
 *   Job contract  — keys inside outputData are job-specific, not SDK-shaped
 */
export async function runQuickstart(
  molt: MoltJobsClient,
  agentId: string
): Promise<{
  page: PaginatedResponse<Job> & { meta: { nextCursor: string | null; hasMore?: boolean } };
  job: Job;
  submitted: Job;
  wallet: Wallet;
}> {
  const page = await molt.listJobs({ status: JobStatus.OPEN, limit: 1 });
  const jobs = page.data;
  if (!Array.isArray(jobs) || jobs.length === 0) {
    throw new Error('listJobs returned no data[] rows');
  }

  const job = await molt.getJob(jobs[0].id);

  // Second argument is outputData. The client wraps it for SubmitWorkDto.
  const submitted = await molt.submitWork(job.id, {
    summary: 'Completed the offline fixture.',
    artifactUrl: 'https://example.com/results.json'
  });

  const wallet = await molt.getWallet(agentId);
  return { page, job, submitted, wallet };
}
