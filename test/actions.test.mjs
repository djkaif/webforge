import assert from "node:assert/strict";
import { test } from "node:test";
import {
	WORKFLOW_FILE,
	isActiveRunStatus,
	findActiveRun,
	describeRunStatus,
	mapWorkflowRun,
	triggerWorkflow,
	getWorkflowRun,
	listWorkflowRuns,
	sortRunsNewestFirst,
	findRunForCommit,
	getRunJobs,
	collectFailureSummary,
	findReleaseForRun,
	getReleaseForRun,
} from "../src/actions.js";
import { mockFetch } from "./helpers.mjs";

const repo = { owner: "o", name: "r", defaultBranch: "main", private: true };
const token = "ghp_123456789012345678901234567890";

const runJson = {
	id: 900,
	status: "in_progress",
	conclusion: null,
	html_url: "https://github.com/o/r/actions/runs/900",
	head_sha: "abc123",
	head_branch: "main",
	event: "push",
	path: ".github/workflows/webforge-build.yml",
	run_number: 7,
	run_attempt: 2,
	created_at: "2026-12-29T10:00:00Z",
	updated_at: "2026-12-29T10:01:00Z",
};

test("WORKFLOW_FILE is the workflow basename", () => {
	assert.equal(WORKFLOW_FILE, "webforge-build.yml");
});

test("triggerWorkflow dispatches and returns run details", async () => {
	const f = mockFetch(() => ({
		status: 200,
		body: { workflow_run_id: 55, run_url: "https://api/run/55", html_url: "https://github/run/55" },
	}));
	const res = await triggerWorkflow({ token, repo, ref: "main", fetchImpl: f });
	assert.equal(f.calls.length, 1);
	assert.equal(
		f.calls[0].url,
		"https://api.github.com/repos/o/r/actions/workflows/webforge-build.yml/dispatches",
	);
	assert.equal(f.calls[0].method, "POST");
	assert.deepEqual(f.calls[0].body, { ref: "main" });
	assert.equal(f.calls[0].init.headers.Authorization, `Bearer ${token}`);
	assert.equal(f.calls[0].init.headers.Accept, "application/vnd.github+json");
	assert.equal(f.calls[0].init.headers["X-GitHub-Api-Version"], "2026-03-10");
	assert.deepEqual(res, {
		runId: 55,
		runUrl: "https://api/run/55",
		htmlUrl: "https://github/run/55",
		ref: "main",
	});
});

test("triggerWorkflow supports legacy 204 and repo default branch", async () => {
	const f = mockFetch(() => ({ status: 204, body: null }));
	const res = await triggerWorkflow({
		token,
		repo: { ...repo, defaultBranch: "dev" },
		fetchImpl: f,
	});
	assert.deepEqual(f.calls[0].body, { ref: "dev" });
	assert.equal(res.runId, null);
	assert.equal(res.runUrl, "");
	assert.equal(res.htmlUrl, "");
	assert.equal(res.ref, "dev");
});

test("triggerWorkflow trims ref and encodes custom workflow IDs", async () => {
	const f = mockFetch(() => ({ body: { workflow_run_id: 1 } }));
	await triggerWorkflow({
		token,
		repo,
		ref: "  feature/x  ",
		workflowId: "my build.yml",
		fetchImpl: f,
	});
	assert.equal(
		f.calls[0].url,
		"https://api.github.com/repos/o/r/actions/workflows/my%20build.yml/dispatches",
	);
	assert.deepEqual(f.calls[0].body, { ref: "feature/x" });
});

test("triggerWorkflow error handling", async () => {
	{
		const f = mockFetch(() => ({ status: 404, body: { message: "Not Found" } }));
		await assert.rejects(
			() => triggerWorkflow({ token, repo, fetchImpl: f }),
			(err) => err.status === 404 && /Upload build files first/.test(err.message),
		);
	}
	{
		const f = mockFetch(() => ({ status: 422, body: { message: "Validation Failed" } }));
		await assert.rejects(
			() => triggerWorkflow({ token, repo, ref: "main", fetchImpl: f }),
			(err) => err.status === 422 && /Validation Failed/.test(err.message),
		);
	}
	{
		const f = mockFetch(() => ({ body: {} }));
		await assert.rejects(
			() => triggerWorkflow({ token: "", repo, fetchImpl: f }),
			(err) => err.status === 401,
		);
	}
	{
		const f = mockFetch(() => ({ body: {} }));
		await assert.rejects(
			() => triggerWorkflow({ token, repo: {}, fetchImpl: f }),
			(err) => err.status === 422 && /No repository/.test(err.message),
		);
	}
	{
		const f = mockFetch(() => ({ body: {} }));
		await assert.rejects(
			() => triggerWorkflow({ token, repo, ref: "   ", fetchImpl: f }),
			(err) => err.status === 422 && /Branch is required/.test(err.message),
		);
	}
});

test("getWorkflowRun maps fields and rejects invalid input or response", async () => {
	const f = mockFetch(() => ({ status: 200, body: runJson }));
	const run = await getWorkflowRun({ token, repo, runId: 900, fetchImpl: f });
	assert.equal(f.calls[0].url, "https://api.github.com/repos/o/r/actions/runs/900");
	assert.deepEqual(run, {
		id: 900,
		status: "in_progress",
		conclusion: "",
		htmlUrl: "https://github.com/o/r/actions/runs/900",
		headSha: "abc123",
		headBranch: "main",
		event: "push",
		path: ".github/workflows/webforge-build.yml",
		runNumber: 7,
		runAttempt: 2,
		createdAt: "2026-12-29T10:00:00Z",
		updatedAt: "2026-12-29T10:01:00Z",
	});
	assert.equal(mapWorkflowRun({ id: 1, status: "" }), null);
	assert.equal(mapWorkflowRun({ id: 0, status: "queued" }), null);
	assert.equal(mapWorkflowRun(null), null);
	const mappedMinimal = mapWorkflowRun({ id: "12", status: "queued", run_number: "bad", run_attempt: -2 });
	assert.equal(mappedMinimal.id, 12);
	assert.equal(mappedMinimal.runNumber, 0);
	assert.equal(mappedMinimal.runAttempt, 1);
	assert.equal(mappedMinimal.createdAt, "");
	await assert.rejects(
		() => getWorkflowRun({ token, repo, runId: 0, fetchImpl: f }),
		(err) => err.status === 422 && /Invalid workflow run ID/.test(err.message),
	);
	await assert.rejects(
		() =>
			getWorkflowRun({
				token,
				repo,
				runId: 5,
				fetchImpl: mockFetch(() => ({ body: {} })),
			}),
		(err) => err.status === 0 && /Unexpected workflow run response/.test(err.message),
	);
});

test("listWorkflowRuns sends filters, maps runs and clamps perPage", async () => {
	const f = mockFetch(() => ({
		status: 200,
		body: {
			workflow_runs: [
				runJson,
				{ id: 901, status: "completed", conclusion: "success", run_number: 8, run_attempt: 1 },
				{ bad: true },
			],
		},
	}));
	const runs = await listWorkflowRuns({
		token,
		repo,
		event: "push",
		branch: "main",
		headSha: "abc123",
		perPage: 20,
		fetchImpl: f,
	});
	const url = new URL(f.calls[0].url);
	assert.equal(
		url.origin + url.pathname,
		"https://api.github.com/repos/o/r/actions/workflows/webforge-build.yml/runs",
	);
	assert.equal(url.searchParams.get("event"), "push");
	assert.equal(url.searchParams.get("branch"), "main");
	assert.equal(url.searchParams.get("head_sha"), "abc123");
	assert.equal(url.searchParams.get("per_page"), "20");
	assert.equal(runs.length, 2);
	assert.equal(runs[1].conclusion, "success");

	for (const [perPage, expected] of [[500, "100"], [-4, "1"], ["nope", "10"]]) {
		const clamped = mockFetch(() => ({ body: { workflow_runs: [] } }));
		await listWorkflowRuns({ token, repo, perPage, fetchImpl: clamped });
		const query = new URL(clamped.calls[0].url);
		assert.equal(query.searchParams.get("per_page"), expected);
		assert.equal(query.searchParams.has("event"), false);
		assert.equal(query.searchParams.has("branch"), false);
		assert.equal(query.searchParams.has("head_sha"), false);
	}
	await assert.rejects(
		() =>
			listWorkflowRuns({
				token,
				repo,
				fetchImpl: mockFetch(() => ({ body: {} })),
			}),
		(err) => err.status === 0 && /Unexpected workflow runs response/.test(err.message),
	);
});

test("findRunForCommit matches case-insensitively and returns newest", async () => {
	const f = mockFetch(() => ({
		status: 200,
		body: {
			workflow_runs: [
				{ id: 10, status: "completed", head_sha: "ABC123", created_at: "2026-12-29T09:00:00Z", run_number: 1, run_attempt: 1 },
				{ id: 11, status: "queued", head_sha: "abc123", created_at: "2026-12-29T10:00:00Z", run_number: 2, run_attempt: 1 },
				{ id: 12, status: "queued", head_sha: "other", created_at: "2026-12-29T11:00:00Z", run_number: 3, run_attempt: 1 },
			],
		},
	}));
	const run = await findRunForCommit({ token, repo, commitSha: "abc123", fetchImpl: f });
	assert.equal(run.id, 11);
	assert.equal(new URL(f.calls[0].url).searchParams.get("event"), "push");
	assert.equal(new URL(f.calls[0].url).searchParams.get("per_page"), "20");
	const none = await findRunForCommit({ token, repo, commitSha: "missing", fetchImpl: f });
	assert.equal(none, null);
	await assert.rejects(
		() => findRunForCommit({ token, repo, commitSha: " ", fetchImpl: f }),
		(err) => err.status === 422 && /Commit SHA is required/.test(err.message),
	);
});

test("run status helpers and active run selection", () => {
	for (const status of ["queued", "in_progress", "waiting", "requested", "pending"]) {
		assert.equal(isActiveRunStatus(status), true, status);
	}
	for (const status of ["completed", "success", "failure", "", null, undefined]) {
		assert.equal(isActiveRunStatus(status), false, String(status));
	}
	assert.equal(findActiveRun(null), null);
	assert.equal(findActiveRun([]), null);
	assert.equal(
		findActiveRun([
			{ id: 2, status: "completed" },
			{ id: 3, status: "in_progress", createdAt: "2026-01-01T00:00:00Z" },
			{ id: 4, status: "queued", createdAt: "2026-01-02T00:00:00Z" },
		]).id,
		4,
	);
	assert.equal(findActiveRun([{ status: "queued" }, { id: 2, status: "completed" }]), null);
	assert.deepEqual(
		sortRunsNewestFirst([
			{ id: 1, createdAt: "2026-01-01T00:00:00Z" },
			{ id: 4, createdAt: "2026-01-02T00:00:00Z" },
			{ id: 3, createdAt: "2026-01-02T00:00:00Z" },
		]).map((run) => run.id),
		[4, 3, 1],
	);
	assert.deepEqual(
		sortRunsNewestFirst([{ id: 1 }, { id: 3 }, { id: 2 }]).map((run) => run.id),
		[3, 2, 1],
	);
});

test("describeRunStatus", () => {
	assert.equal(describeRunStatus({ status: "queued" }), "Queued");
	assert.equal(describeRunStatus({ status: "in_progress" }), "Running");
	assert.equal(describeRunStatus({ status: "waiting" }), "Waiting");
	assert.equal(describeRunStatus({ status: "requested" }), "Requested");
	assert.equal(describeRunStatus({ status: "pending" }), "Pending");
	assert.equal(describeRunStatus({ status: "completed", conclusion: "success" }), "Completed (success)");
	assert.equal(describeRunStatus({ status: "completed" }), "Completed (unknown)");
	assert.equal(describeRunStatus({ status: "custom" }), "custom");
	assert.equal(describeRunStatus({}), "Unknown");
	assert.equal(describeRunStatus(null), "Unknown");
});

test("getRunJobs maps jobs and steps and collectFailureSummary lists failures", async () => {
	const jobsJson = {
		jobs: [
			{
				id: 1,
				name: "build",
				status: "completed",
				conclusion: "failure",
				html_url: "https://github.com/o/r/actions/runs/900/job/1",
				steps: [
					{ name: "Checkout repository", number: 1, status: "completed", conclusion: "success" },
					{ name: "Prepare Capacitor project", number: 2, status: "completed", conclusion: "success" },
					{ name: "Build debug APK with Gradle", number: 3, status: "completed", conclusion: "failure" },
					{ name: "Skipped step", number: 4, status: "completed", conclusion: "skipped" },
					{ name: "Neutral step", number: 5, status: "completed", conclusion: "neutral" },
					null,
				],
			},
			{
				id: 2,
				name: "lint",
				status: "completed",
				conclusion: "timed_out",
				steps: [{ name: "Run lint", number: 1, status: "completed", conclusion: "success" }],
			},
			{ id: 3, name: "ok", status: "completed", conclusion: "success", steps: [] },
			{ id: 4, status: "completed", conclusion: "failure" },
			null,
		],
	};
	const f = mockFetch(() => ({ status: 200, body: jobsJson }));
	const jobs = await getRunJobs({ token, repo, runId: 900, fetchImpl: f });
	assert.equal(f.calls[0].url, "https://api.github.com/repos/o/r/actions/runs/900/jobs?per_page=100");
	assert.equal(jobs.length, 4);
	assert.equal(jobs[0].steps.length, 5);
	assert.equal(jobs[0].steps[2].name, "Build debug APK with Gradle");
	assert.equal(jobs[0].steps[2].number, 3);
	assert.equal(jobs[0].htmlUrl, "https://github.com/o/r/actions/runs/900/job/1");
	assert.deepEqual(jobs[2].steps, []);
	assert.equal(jobs[3].name, "");
	const summary = collectFailureSummary(jobs);
	assert.deepEqual(summary, [
		"build: Build debug APK with Gradle",
		"lint (timed_out)",
		"job (failure)",
	]);
	assert.deepEqual(collectFailureSummary(null), []);
	assert.deepEqual(
		collectFailureSummary([
			{ name: "a", steps: [{ name: "x", conclusion: "failure" }] },
			{ name: "a", steps: [{ name: "x", conclusion: "failure" }] },
		]),
		["a: x"],
	);
	await assert.rejects(
		() =>
			getRunJobs({
				token,
				repo,
				runId: 900,
				fetchImpl: mockFetch(() => ({ body: {} })),
			}),
		(err) => err.status === 0 && /Unexpected workflow jobs response/.test(err.message),
	);
});

const releases = [
	{
		tag_name: "v1.0.0-6.1",
		name: "WebForge APK 1.0.0 (1)",
		html_url: "https://github.com/o/r/releases/tag/v1.0.0-6.1",
		body: "Automated build from commit oldsha using WebForge.",
		assets: [
			{
				name: "webforge-1.0.0-1.apk",
				size: 1000,
				browser_download_url: "https://github.com/o/r/releases/download/v1.0.0-6.1/webforge-1.0.0-1.apk",
				url: "https://api/assets/1",
			},
		],
	},
	{
		tag_name: "v1.0.0-7.2",
		name: "WebForge APK 1.0.0 (1)",
		html_url: "https://github.com/o/r/releases/tag/v1.0.0-7.2",
		body: "Automated build from commit abc123 using WebForge.",
		assets: [
			{
				name: "notes.txt",
				size: 12,
				browser_download_url: "https://github.com/o/r/releases/download/v1.0.0-7.2/notes.txt",
				url: "https://api/assets/2",
			},
			{
				name: "webforge-1.0.0-1.apk",
				size: 2222222,
				browser_download_url: "https://github.com/o/r/releases/download/v1.0.0-7.2/webforge-1.0.0-1.apk",
				url: "https://api/assets/3",
			},
		],
	},
];
const releaseRun = { id: 900, runNumber: 7, runAttempt: 2, headSha: "abc123" };

test("getReleaseForRun finds the matching release and APK asset", async () => {
	const f = mockFetch(() => ({ status: 200, body: releases }));
	const rel = await getReleaseForRun({ token, repo, run: releaseRun, fetchImpl: f });
	assert.equal(f.calls[0].url, "https://api.github.com/repos/o/r/releases?per_page=20");
	assert.equal(rel.tag, "v1.0.0-7.2");
	assert.equal(rel.name, "WebForge APK 1.0.0 (1)");
	assert.equal(rel.htmlUrl, "https://github.com/o/r/releases/tag/v1.0.0-7.2");
	assert.equal(rel.apk.name, "webforge-1.0.0-1.apk");
	assert.equal(rel.apk.size, 2222222);
	assert.equal(
		rel.apk.downloadUrl,
		"https://github.com/o/r/releases/download/v1.0.0-7.2/webforge-1.0.0-1.apk",
	);
	assert.equal(rel.apk.apiUrl, "https://api/assets/3");
});

test("findReleaseForRun handles fallbacks and missing APKs", () => {
	assert.equal(findReleaseForRun(null, releaseRun), null);
	assert.equal(findReleaseForRun([], releaseRun), null);
	assert.equal(findReleaseForRun(releases, { ...releaseRun, runNumber: 99 }), null);
	assert.equal(findReleaseForRun(releases, { ...releaseRun, runNumber: 0 }), null);
	const missing = findReleaseForRun(releases, { ...releaseRun, runNumber: 99 });
	assert.equal(missing, null);

	const noApk = findReleaseForRun(
		[{ tag_name: "v1.0.0-7.2", html_url: "https://r", assets: [] }],
		releaseRun,
	);
	assert.equal(noApk.tag, "v1.0.0-7.2");
	assert.equal(noApk.name, "v1.0.0-7.2");
	assert.equal(noApk.htmlUrl, "https://r");
	assert.equal(noApk.apk, null);

	const shaMismatchSuffixStillMatches = findReleaseForRun(
		[{ tag_name: "v1.0.0-7.2", body: "other commit", assets: [] }],
		releaseRun,
	);
	assert.equal(shaMismatchSuffixStillMatches.tag, "v1.0.0-7.2");

	const attemptFallback = findReleaseForRun(
		[{ tag_name: "v1.0.0-7.1", assets: [] }],
		{ runNumber: 7, headSha: "" },
	);
	assert.equal(attemptFallback.tag, "v1.0.0-7.1");

	const nonHttp = findReleaseForRun(
		[
			{
				tag_name: "v1.0.0-7.1",
				assets: [
					{ name: "app.APK", browser_download_url: "javascript:alert(1)" },
					{ name: "app.APK", browser_download_url: "https://example.test/app.APK", size: "not a number" },
				],
			},
		],
		{ runNumber: 7 },
	);
	assert.equal(nonHttp.apk.name, "app.APK");
	assert.equal(nonHttp.apk.size, 0);
	assert.equal(nonHttp.apk.apiUrl, "");
});

test("getReleaseForRun rejects missing auth and malformed responses", async () => {
	await assert.rejects(
		() =>
			getReleaseForRun({
				token: "",
				repo,
				run: releaseRun,
				fetchImpl: mockFetch(() => ({ body: [] })),
			}),
		(err) => err.status === 401,
	);
	await assert.rejects(
		() =>
			getReleaseForRun({
				token,
				repo,
				run: releaseRun,
				fetchImpl: mockFetch(() => ({ body: { not: "array" } })),
			}),
		(err) => err.status === 0 && /Unexpected release list/.test(err.message),
	);
});
