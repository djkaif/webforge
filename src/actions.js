import { githubRequest, GitHubError } from "./github.js";
import { WORKFLOW_PATH } from "./workflow.js";

export const WORKFLOW_FILE = WORKFLOW_PATH.split("/").pop();

const OK_CONCLUSIONS = new Set(["success", "skipped", "neutral"]);
const STATUS_LABELS = {
	queued: "Queued",
	in_progress: "Running",
	waiting: "Waiting",
	requested: "Requested",
	pending: "Pending",
	completed: "Completed",
};

function repoPath(repo) {
	if (!repo || !repo.owner || !repo.name) {
		throw new GitHubError(422, "No repository selected");
	}
	return `/repos/${repo.owner}/${repo.name}`;
}

function workflowPath(workflowId = WORKFLOW_FILE) {
	const id = String(workflowId || WORKFLOW_FILE).trim();
	if (!id) throw new GitHubError(422, "Workflow file is missing");
	return encodeURIComponent(id);
}

function validRunId(runId) {
	const id = Number(runId);
	if (!Number.isSafeInteger(id) || id <= 0) {
		throw new GitHubError(422, "Invalid workflow run ID");
	}
	return id;
}

const ACTIVE_RUN_STATUSES = new Set([
	"queued",
	"in_progress",
	"waiting",
	"requested",
	"pending",
]);

export function isActiveRunStatus(status) {
	return ACTIVE_RUN_STATUSES.has(String(status || ""));
}

export function findActiveRun(runs) {
	if (!Array.isArray(runs)) return null;
	const active = runs.filter(
		(run) => run && run.id && isActiveRunStatus(run.status),
	);
	return sortRunsNewestFirst(active)[0] || null;
}

export function describeRunStatus(run) {
	const status = run?.status || "";
	if (status === "completed") {
		return `Completed (${run?.conclusion || "unknown"})`;
	}
	return STATUS_LABELS[status] || status || "Unknown";
}

export function mapWorkflowRun(r) {
	if (!r || typeof r !== "object") return null;
	const id = Number(r.id);
	const status = typeof r.status === "string" ? r.status : "";
	if (!Number.isSafeInteger(id) || id <= 0 || !status) return null;
	const runNumber = Number(r.run_number);
	const runAttempt = Number(r.run_attempt);
	return {
		id,
		status,
		conclusion: typeof r.conclusion === "string" ? r.conclusion : "",
		htmlUrl: typeof r.html_url === "string" ? r.html_url : "",
		headSha: typeof r.head_sha === "string" ? r.head_sha : "",
		headBranch: typeof r.head_branch === "string" ? r.head_branch : "",
		event: typeof r.event === "string" ? r.event : "",
		path: typeof r.path === "string" ? r.path : "",
		runNumber: Number.isSafeInteger(runNumber) && runNumber > 0 ? runNumber : 0,
		runAttempt: Number.isSafeInteger(runAttempt) && runAttempt > 0 ? runAttempt : 1,
		createdAt: typeof r.created_at === "string" ? r.created_at : "",
		updatedAt: typeof r.updated_at === "string" ? r.updated_at : "",
	};
}

export async function triggerWorkflow({
	token,
	repo,
	ref,
	workflowId = WORKFLOW_FILE,
	fetchImpl = fetch,
}) {
	if (!token) throw new GitHubError(401, "Not signed in to GitHub");
	const base = repoPath(repo);
	const branch = String(ref || repo.defaultBranch || "main").trim();
	if (!branch) throw new GitHubError(422, "Branch is required to trigger a build");
	let data;
	try {
		data = await githubRequest(
			`${base}/actions/workflows/${workflowPath(workflowId)}/dispatches`,
			{
				token,
				method: "POST",
				body: { ref: branch },
				fetchImpl,
			},
		);
	} catch (err) {
		if (err instanceof GitHubError && err.status === 404) {
			throw new GitHubError(
				404,
				"Workflow file was not found on the repository. Upload build files first, then trigger the build.",
			);
		}
		throw err;
	}
	const runId = Number(data?.workflow_run_id);
	return {
		runId: Number.isSafeInteger(runId) && runId > 0 ? runId : null,
		runUrl: typeof data?.run_url === "string" ? data.run_url : "",
		htmlUrl: typeof data?.html_url === "string" ? data.html_url : "",
		ref: branch,
	};
}

export async function getWorkflowRun({
	token,
	repo,
	runId,
	fetchImpl = fetch,
}) {
	if (!token) throw new GitHubError(401, "Not signed in to GitHub");
	const base = repoPath(repo);
	const id = validRunId(runId);
	const data = await githubRequest(`${base}/actions/runs/${id}`, {
		token,
		fetchImpl,
	});
	const run = mapWorkflowRun(data);
	if (!run) throw new GitHubError(0, "Unexpected workflow run response from GitHub");
	return run;
}

export async function listWorkflowRuns({
	token,
	repo,
	workflowId = WORKFLOW_FILE,
	event,
	branch,
	headSha,
	perPage = 10,
	fetchImpl = fetch,
}) {
	if (!token) throw new GitHubError(401, "Not signed in to GitHub");
	const base = repoPath(repo);
	const params = new URLSearchParams();
	if (event) params.set("event", event);
	if (branch) params.set("branch", branch);
	if (headSha) params.set("head_sha", headSha);
	const limit = Number(perPage);
	params.set(
		"per_page",
		String(Number.isSafeInteger(limit) ? Math.min(100, Math.max(1, limit)) : 10),
	);
	const data = await githubRequest(
		`${base}/actions/workflows/${workflowPath(workflowId)}/runs?${params.toString()}`,
		{ token, fetchImpl },
	);
	if (!Array.isArray(data?.workflow_runs)) {
		throw new GitHubError(0, "Unexpected workflow runs response from GitHub");
	}
	return data.workflow_runs.map(mapWorkflowRun).filter(Boolean);
}

export function sortRunsNewestFirst(runs) {
	return runs.slice().sort((a, b) => {
		const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
		const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
		return tb - ta || b.id - a.id;
	});
}

export async function findRunForCommit({
	token,
	repo,
	commitSha,
	event = "push",
	fetchImpl = fetch,
}) {
	const sha = String(commitSha || "").trim();
	if (!sha) throw new GitHubError(422, "Commit SHA is required");
	const runs = await listWorkflowRuns({
		token,
		repo,
		event,
		headSha: sha,
		perPage: 20,
		fetchImpl,
	});
	const matches = runs.filter(
		(run) => !run.headSha || run.headSha.toLowerCase() === sha.toLowerCase(),
	);
	return sortRunsNewestFirst(matches)[0] || null;
}

export async function getRunJobs({ token, repo, runId, fetchImpl = fetch }) {
	if (!token) throw new GitHubError(401, "Not signed in to GitHub");
	const base = repoPath(repo);
	const id = validRunId(runId);
	const data = await githubRequest(`${base}/actions/runs/${id}/jobs?per_page=100`, {
		token,
		fetchImpl,
	});
	if (!Array.isArray(data?.jobs)) {
		throw new GitHubError(0, "Unexpected workflow jobs response from GitHub");
	}
	return data.jobs
		.filter((job) => job && typeof job === "object")
		.map((job) => ({
			id: Number(job.id),
			name: typeof job.name === "string" ? job.name : "",
			status: typeof job.status === "string" ? job.status : "",
			conclusion: typeof job.conclusion === "string" ? job.conclusion : "",
			htmlUrl: typeof job.html_url === "string" ? job.html_url : "",
			steps: Array.isArray(job.steps)
				? job.steps
						.filter((step) => step && typeof step === "object")
						.map((step) => ({
							name: typeof step.name === "string" ? step.name : "",
							number: Number(step.number),
							status: typeof step.status === "string" ? step.status : "",
							conclusion:
								typeof step.conclusion === "string" ? step.conclusion : "",
						}))
				: [],
		}));
}

export function collectFailureSummary(jobs) {
	if (!Array.isArray(jobs)) return [];
	const summary = [];
	for (const job of jobs) {
		if (!job || typeof job !== "object") continue;
		const jobName =
			typeof job.name === "string" && job.name ? job.name : "job";
		const steps = Array.isArray(job.steps) ? job.steps : [];
		const failedSteps = steps.filter(
			(step) =>
				step &&
				typeof step.name === "string" &&
				step.name &&
				step.conclusion &&
				!OK_CONCLUSIONS.has(step.conclusion),
		);
		if (failedSteps.length) {
			for (const step of failedSteps) summary.push(`${jobName}: ${step.name}`);
		} else if (job.conclusion && !OK_CONCLUSIONS.has(job.conclusion)) {
			summary.push(`${jobName} (${job.conclusion})`);
		}
	}
	return [...new Set(summary)];
}

export function findReleaseForRun(releases, run) {
	if (!Array.isArray(releases) || !run) return null;
	const runNumber = Number(run.runNumber);
	const runAttempt = Number(run.runAttempt);
	if (!Number.isSafeInteger(runNumber) || runNumber <= 0) return null;
	const suffix = `-${runNumber}.${Number.isSafeInteger(runAttempt) && runAttempt > 0 ? runAttempt : 1}`;
	const headSha = typeof run.headSha === "string" ? run.headSha : "";
	const matches = releases.filter(
		(release) =>
			release &&
			typeof release === "object" &&
			typeof release.tag_name === "string" &&
			release.tag_name.endsWith(suffix),
	);
	const withSha = headSha
		? matches.filter(
				(release) =>
					!release.body || String(release.body).includes(headSha),
			)
		: matches;
	const release = withSha[0] || matches[0];
	if (!release) return null;
	const assets = Array.isArray(release.assets) ? release.assets : [];
	const assetsWithUrl = assets.filter(
		(asset) =>
			asset &&
			typeof asset.name === "string" &&
			typeof asset.browser_download_url === "string",
	);
	const apkAsset = assetsWithUrl.find(
		(asset) =>
			asset.name.toLowerCase().endsWith(".apk") &&
			/^https?:\/\//i.test(asset.browser_download_url),
	);
	return {
		tag: release.tag_name,
		name: typeof release.name === "string" ? release.name : release.tag_name,
		htmlUrl: typeof release.html_url === "string" ? release.html_url : "",
		apk: apkAsset
			? {
					name: apkAsset.name,
					size: Number.isFinite(Number(apkAsset.size))
						? Number(apkAsset.size)
						: 0,
					downloadUrl: apkAsset.browser_download_url,
					apiUrl: typeof apkAsset.url === "string" ? apkAsset.url : "",
				}
			: null,
	};
}

export async function getReleaseForRun({
	token,
	repo,
	run,
	fetchImpl = fetch,
}) {
	if (!token) throw new GitHubError(401, "Not signed in to GitHub");
	const base = repoPath(repo);
	const data = await githubRequest(`${base}/releases?per_page=20`, {
		token,
		fetchImpl,
	});
	if (!Array.isArray(data)) {
		throw new GitHubError(0, "Unexpected release list from GitHub");
	}
	return findReleaseForRun(data, run);
}
