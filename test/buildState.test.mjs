import assert from "node:assert/strict";
import { test, beforeEach } from "node:test";
import {
	BUILD_STATE_KEY,
	buildRepoKey,
	loadBuildState,
	saveBuildState,
	getActiveRun,
	saveActiveRun,
	clearActiveRun,
	getLastSuccess,
	saveLastSuccess,
	getLastRun,
	saveLastRun,
	shouldSkipAsUnchanged,
	computeBuildFingerprint,
} from "../src/buildState.js";
import { createMemoryStorage } from "./helpers.mjs";

const storage = createMemoryStorage();
globalThis.localStorage = storage;
beforeEach(() => storage.clear());

const repo = { owner: "Owner", name: "Repo" };
const cfg = { appName: "A", packageId: "com.a.b", versionName: "1.0.0", versionCode: 1 };

test("buildRepoKey normalizes and requires owner and name", () => {
	assert.equal(BUILD_STATE_KEY, "webforge.build.v1");
	assert.equal(buildRepoKey(repo), "owner/repo");
	assert.equal(buildRepoKey({ owner: " o ", name: " r " }), "o/r");
	assert.equal(buildRepoKey(null), "");
	assert.equal(buildRepoKey({ owner: "o" }), "");
	assert.equal(buildRepoKey({ name: "r" }), "");
});

test("loadBuildState and saveBuildState handle missing, corrupt and partial state", () => {
	assert.deepEqual(loadBuildState(), { activeRuns: {}, lastSuccess: {}, lastRun: {} });
	storage.setItem(BUILD_STATE_KEY, "{not json");
	assert.deepEqual(loadBuildState(), { activeRuns: {}, lastSuccess: {}, lastRun: {} });
	storage.setItem(
		BUILD_STATE_KEY,
		JSON.stringify({ activeRuns: { "o/r": { runId: 1 } }, lastSuccess: [], lastRun: "bad" }),
	);
	const partial = loadBuildState();
	assert.deepEqual(partial.activeRuns, { "o/r": { runId: 1 } });
	assert.deepEqual(partial.lastSuccess, {});
	assert.deepEqual(partial.lastRun, {});

	const state = { activeRuns: { "o/r": { runId: 9 } }, lastSuccess: {}, lastRun: {} };
	saveBuildState(state);
	assert.equal(storage.getItem(BUILD_STATE_KEY), JSON.stringify(state));
	assert.deepEqual(loadBuildState(), state);
});

test("storage helpers are safe without localStorage or when writes fail", () => {
	const original = globalThis.localStorage;
	const originalSetItem = storage.setItem;
	try {
		storage.setItem = () => {
			throw new Error("quota exceeded");
		};
		assert.doesNotThrow(() =>
			saveBuildState({ activeRuns: {}, lastSuccess: {}, lastRun: {} }),
		);
		storage.setItem = originalSetItem;
		delete globalThis.localStorage;
		assert.deepEqual(loadBuildState(), { activeRuns: {}, lastSuccess: {}, lastRun: {} });
		assert.doesNotThrow(() => saveBuildState({}));
	} finally {
		storage.setItem = originalSetItem;
		globalThis.localStorage = original;
	}
});

test("active run state is stored per repo and cleared", () => {
	const state = loadBuildState();
	assert.equal(getActiveRun(state, repo), null);
	assert.equal(getActiveRun(state, {}), null);

	saveActiveRun(state, repo, { runId: 10, status: "in_progress" });
	assert.equal(getActiveRun(loadBuildState(), repo).runId, 10);
	assert.equal(getActiveRun(state, { owner: "other", name: "repo" }), null);

	saveActiveRun(state, repo, null);
	assert.equal(getActiveRun(state, repo).runId, 10);
	saveActiveRun(state, {}, { runId: 1 });

	clearActiveRun(state, repo);
	assert.equal(getActiveRun(loadBuildState(), repo), null);
	assert.doesNotThrow(() => clearActiveRun(state, repo));
	assert.doesNotThrow(() => clearActiveRun(null, repo));
});

test("last success and last run state are stored per repo", () => {
	const state = loadBuildState();
	assert.equal(getLastSuccess(state, repo), null);
	assert.equal(getLastRun(state, repo), null);

	saveLastSuccess(state, repo, { fingerprint: "fp", apkUrl: "https://x/app.apk" });
	saveLastRun(state, repo, { conclusion: "success", fingerprint: "fp" });
	assert.deepEqual(getLastSuccess(loadBuildState(), repo), {
		fingerprint: "fp",
		apkUrl: "https://x/app.apk",
	});
	assert.deepEqual(getLastRun(loadBuildState(), repo), {
		conclusion: "success",
		fingerprint: "fp",
	});
	assert.equal(getLastSuccess(state, { owner: "x", name: "y" }), null);
	saveLastSuccess(state, {}, { fingerprint: "x" });
	saveLastRun(state, {}, { conclusion: "failure" });
});

test("shouldSkipAsUnchanged requires a matching successful OK build with an APK", () => {
	const state = loadBuildState();
	assert.equal(shouldSkipAsUnchanged(state, repo, ""), false);
	assert.equal(shouldSkipAsUnchanged(state, repo, "fp"), false);

	saveLastSuccess(state, repo, { fingerprint: "fp", apkUrl: "https://x/app.apk" });
	assert.equal(shouldSkipAsUnchanged(state, repo, "fp"), true);
	assert.equal(shouldSkipAsUnchanged(state, repo, "other"), false);

	saveLastRun(state, repo, { conclusion: "success", fingerprint: "fp" });
	assert.equal(shouldSkipAsUnchanged(state, repo, "fp"), true);
	saveLastRun(state, repo, { conclusion: "", fingerprint: "fp" });
	assert.equal(shouldSkipAsUnchanged(state, repo, "fp"), true);
	saveLastRun(state, repo, { conclusion: "failure", fingerprint: "fp" });
	assert.equal(shouldSkipAsUnchanged(state, repo, "fp"), false);
	saveLastRun(state, repo, { conclusion: "cancelled", fingerprint: "fp" });
	assert.equal(shouldSkipAsUnchanged(state, repo, "fp"), false);

	saveLastSuccess(state, repo, { fingerprint: "fp" });
	saveLastRun(state, repo, { conclusion: "success" });
	assert.equal(shouldSkipAsUnchanged(state, repo, "fp"), false);
});

test("computeBuildFingerprint is deterministic and order independent", async () => {
	const files = [
		{ path: "index.html", url: "u1" },
		{ path: "assets/app.js", url: "u2" },
	];
	const readFile = async (url) => (url === "u1" ? "<h1>hi</h1>" : "console.log(1)");
	const fp1 = await computeBuildFingerprint({
		files,
		config: cfg,
		workflowYaml: "name: x\n",
		readFile,
	});
	const fp2 = await computeBuildFingerprint({
		files: [...files].reverse(),
		config: cfg,
		workflowYaml: "name: x\n",
		readFile,
	});
	assert.equal(fp1, fp2);
	assert.match(fp1, /^[0-9a-f]{32}-[0-9a-f]+$/);
});

test("computeBuildFingerprint changes with config, workflow, paths and contents", async () => {
	const files = [
		{ path: "index.html", content: "<h1>hi</h1>" },
		{ path: "assets/app.js", content: "console.log(1)" },
	];
	const base = await computeBuildFingerprint({
		files,
		config: cfg,
		workflowYaml: "name: x\n",
		readFile: async () => "",
	});
	const changedConfig = await computeBuildFingerprint({
		files,
		config: { ...cfg, versionCode: 2 },
		workflowYaml: "name: x\n",
		readFile: async () => "",
	});
	const changedWorkflow = await computeBuildFingerprint({
		files,
		config: cfg,
		workflowYaml: "name: y\n",
		readFile: async () => "",
	});
	const changedContent = await computeBuildFingerprint({
		files: [files[0], { ...files[1], content: "console.log(2)" }],
		config: cfg,
		workflowYaml: "name: x\n",
		readFile: async () => "",
	});
	const changedPath = await computeBuildFingerprint({
		files: [files[0], { ...files[1], path: "assets/other.js" }],
		config: cfg,
		workflowYaml: "name: x\n",
		readFile: async () => "",
	});
	for (const other of [changedConfig, changedWorkflow, changedContent, changedPath]) {
		assert.notEqual(base, other);
	}
});

test("computeBuildFingerprint canonicalizes config values", async () => {
	const files = [{ path: "index.html", content: "x" }];
	const readFile = async () => "";
	const a = await computeBuildFingerprint({
		files,
		config: {
			appName: " A ",
			packageId: " com.a.b ",
			versionName: " 1.0.0 ",
			versionCode: "3",
		},
		workflowYaml: "",
		readFile,
	});
	const b = await computeBuildFingerprint({
		files,
		config: {
			appName: "A",
			packageId: "com.a.b",
			versionName: "1.0.0",
			versionCode: 3,
		},
		workflowYaml: "",
		readFile,
	});
	assert.equal(a, b);
});

test("computeBuildFingerprint accepts string and binary file content", async () => {
	const bytes = [97, 98, 99];
	const readFile = async (url) => (url === "u" ? new Uint8Array(bytes) : null);
	const asString = await computeBuildFingerprint({
		files: [{ path: "a.bin", content: "abc" }],
		config: cfg,
		readFile,
	});
	const asBytes = await computeBuildFingerprint({
		files: [{ path: "a.bin", content: new Uint8Array(bytes) }],
		config: cfg,
		readFile,
	});
	const asArrayBuffer = await computeBuildFingerprint({
		files: [{ path: "a.bin", content: new Uint8Array(bytes).buffer }],
		config: cfg,
		readFile,
	});
	const asView = await computeBuildFingerprint({
		files: [{ path: "a.bin", content: new DataView(new Uint8Array(bytes).buffer) }],
		config: cfg,
		readFile,
	});
	const viaReadFile = await computeBuildFingerprint({
		files: [{ path: "a.bin", url: "u" }],
		config: cfg,
		readFile,
	});
	assert.equal(asString, viaReadFile);
	assert.equal(asBytes, viaReadFile);
	assert.equal(asArrayBuffer, viaReadFile);
	assert.equal(asView, viaReadFile);
	const different = await computeBuildFingerprint({
		files: [{ path: "a.bin", content: new Uint8Array([1, 2, 3]) }],
		config: cfg,
		readFile,
	});
	assert.notEqual(asString, different);
});

test("computeBuildFingerprint reports invalid inputs and read errors", async () => {
	const readFile = async () => "x";
	await assert.rejects(
		() => computeBuildFingerprint({ files: null, config: cfg, readFile }),
		/No build files to fingerprint/,
	);
	await assert.rejects(
		() => computeBuildFingerprint({ files: [], config: cfg }),
		/File reader is not available/,
	);
	await assert.rejects(
		() => computeBuildFingerprint({ files: [{ path: "" }], config: cfg, readFile }),
		/Empty file path/,
	);
	await assert.rejects(
		() =>
			computeBuildFingerprint({
				files: [{ path: "a.txt", url: "u" }],
				config: cfg,
				readFile: async () => {
					throw new Error("boom");
				},
			}),
		/Could not read a\.txt: boom/,
	);
	await assert.rejects(
		() =>
			computeBuildFingerprint({
				files: [{ path: "a.txt", content: 42 }],
				config: cfg,
				readFile,
			}),
		/Unsupported file content/,
	);
});
