import assert from "node:assert/strict";
import { test } from "node:test";
import {
	uploadFilesToRepo,
	collectBuildFiles,
	MANIFEST_PATH,
	bytesToBase64,
	assertSafeRepoPath,
	joinRelativePath,
	findSensitiveBuildFiles,
} from "../src/upload.js";
import { GitHubError } from "../src/github.js";
import { mockFetch } from "./helpers.mjs";

const repo = { owner: "o", name: "r", defaultBranch: "main", private: true };
const token = "ghp_123456789012345678901234567890";
const base = "https://api.github.com/repos/o/r";

function b64(text) {
	return Buffer.from(text, "utf8").toString("base64");
}

function makeHandler({
	manifestContent,
	treePaths = [],
	treeEntries,
	missingManifest = false,
	emptyRepo = false,
	stayEmpty = false,
	blobOverride,
} = {}) {
	let blobCount = 0;
	let refCalls = 0;
	return (call) => {
		const { url, method } = call;
		if (url === `${base}/git/ref/heads/main` && method === "GET") {
			refCalls++;
			if (emptyRepo && (refCalls === 1 || stayEmpty)) {
				return { status: 404, body: { message: "Not Found" } };
			}
			return { body: { object: { sha: "parent123" } } };
		}
		if (url === `${base}/git/commits/parent123` && method === "GET") {
			return { body: { sha: "parent123", tree: { sha: "baseTree" } } };
		}
		if (
			url === `${base}/contents/${MANIFEST_PATH}?ref=main` &&
			method === "GET"
		) {
			if (missingManifest || manifestContent === undefined) {
				return { status: 404, body: { message: "Not Found" } };
			}
			return {
				body: {
					type: "file",
					encoding: "base64",
					content: b64(manifestContent),
				},
			};
		}
		if (url === `${base}/git/trees/baseTree?recursive=1` && method === "GET") {
			const tree =
				treeEntries ||
				treePaths.map((path) => ({ path, type: "blob", mode: "100644" }));
			return {
				body: { sha: "baseTree", tree, truncated: false },
			};
		}
		if (url === `${base}/git/blobs` && method === "POST") {
			if (blobOverride) return blobOverride(call, ++blobCount);
			return { status: 201, body: { sha: `blob${++blobCount}` } };
		}
		if (url === `${base}/git/trees` && method === "POST") {
			return { status: 201, body: { sha: "newTree" } };
		}
		if (url === `${base}/git/commits` && method === "POST") {
			return { status: 201, body: { sha: "newCommit" } };
		}
		if (url === `${base}/git/refs/heads/main` && method === "PATCH") {
			return { body: { object: { sha: "newCommit" } } };
		}
		if (url === `${base}/contents/README.md` && method === "PUT") {
			return { status: 201, body: { content: {}, commit: { sha: "init" } } };
		}
		throw new Error(`Unexpected request: ${method} ${url}`);
	};
}

test("helpers: path safety, joining and base64 encoding", () => {
	assert.equal(assertSafeRepoPath("assets/app.js"), "assets/app.js");
	for (const bad of ["", "/abs", "a\\b", "a//b", "a/./b", "a/../b", "x".repeat(401)]) {
		assert.throws(() => assertSafeRepoPath(bad), /Unsafe file path|Empty file path|too long/);
	}
	assert.equal(joinRelativePath("", "a.txt"), "a.txt");
	assert.equal(joinRelativePath("assets", "app.js"), "assets/app.js");

	assert.equal(bytesToBase64("hello"), "aGVsbG8=");
	assert.equal(
		bytesToBase64("héllo 🌍"),
		Buffer.from("héllo 🌍", "utf8").toString("base64"),
	);
	const bytes = new Uint8Array([0, 1, 254, 255]);
	assert.equal(bytesToBase64(bytes), Buffer.from(bytes).toString("base64"));
	assert.equal(
		bytesToBase64(bytes.buffer),
		Buffer.from(bytes).toString("base64"),
	);
	const view = new DataView(bytes.buffer, 1, 2);
	assert.equal(
		bytesToBase64(view),
		Buffer.from([1, 254]).toString("base64"),
	);
	const large = new Uint8Array(70000);
	for (let i = 0; i < large.length; i++) large[i] = i % 251;
	assert.equal(bytesToBase64(large), Buffer.from(large).toString("base64"));
	assert.equal(bytesToBase64(new Uint8Array(0)), "");
	assert.throws(() => bytesToBase64(123), /Unsupported file content/);
});

test("collectBuildFiles walks folders, sorts entries and skips reserved or link entries", async () => {
	const entries = {
		"/build": [
			{ name: "z.txt", isFile: true, url: "/build/z.txt" },
			{ name: "assets", isDirectory: true, url: "/build/assets" },
			{ name: "link", isFile: true, isLink: true, url: "/build/link" },
			{ name: ".webforge", isDirectory: true, url: "/build/.webforge" },
			{ name: "a.txt", isFile: true, url: "/build/a.txt" },
			{ name: "..", isDirectory: true, url: "/build/.." },
			{ name: ".", isDirectory: true, url: "/build/." },
			{ name: "empty", isDirectory: true, url: "/build/empty" },
		],
		"/build/assets": [
			{ name: "b.js", isFile: true, url: "/build/assets/b.js" },
			{ name: "nested", isDirectory: true, url: "/build/assets/nested" },
		],
		"/build/assets/nested": [
			{ name: "deep.css", isFile: true, url: "/build/assets/nested/deep.css" },
		],
		"/build/.webforge": [
			{ name: "manifest.json", isFile: true, url: "/build/.webforge/manifest.json" },
		],
		"/build/empty": [],
	};
	const fsOperation = (url) => ({ lsDir: async () => entries[url] || [] });
	const files = await collectBuildFiles(fsOperation, "/build");
	assert.deepEqual(
		files.map((file) => file.path),
		["a.txt", "assets/b.js", "assets/nested/deep.css", "z.txt"],
	);
	assert.equal(files[1].url, "/build/assets/b.js");
	assert.equal(files[1].name, "b.js");
	await assert.rejects(() => collectBuildFiles(null, "/build"), /Filesystem is not available/);
});

test("findSensitiveBuildFiles flags .env, keystore and node_modules files", () => {
	assert.deepEqual(findSensitiveBuildFiles(null), []);
	assert.deepEqual(findSensitiveBuildFiles([]), []);
	assert.deepEqual(
		findSensitiveBuildFiles([
			{ path: "index.html" },
			{ path: ".env" },
			{ path: "config/.env.production" },
			{ path: "debug.keystore" },
			{ path: "release.jks" },
			{ path: "certs/app.p12" },
			{ path: "certs/app.pfx" },
			{ path: "node_modules/pkg/index.js" },
			{ path: "assets/node_modules/x.js" },
			{ path: "node_modules.txt" },
			{ path: ".envy" },
			{ path: "keystore.txt" },
			{ path: ".env" },
			{ path: "CFG/.ENV" },
			null,
		]),
		[
			".env",
			"config/.env.production",
			"debug.keystore",
			"release.jks",
			"certs/app.p12",
			"certs/app.pfx",
			"node_modules/pkg/index.js",
			"assets/node_modules/x.js",
			"CFG/.ENV",
		],
	);
});

test("upload removes stale files from the previous manifest and keeps unrelated repo files", async () => {
	const fetchImpl = mockFetch(
		makeHandler({
			manifestContent: JSON.stringify({
				version: 1,
				files: [
					"index.html",
					"assets/old.js",
					".github/workflows/webforge-build.yml",
					MANIFEST_PATH,
				],
			}),
			treePaths: [
				"README.md",
				"user-notes.txt",
				"index.html",
				"assets/old.js",
				"assets/keep.json",
				".github/workflows/webforge-build.yml",
				".webforge/manifest.json",
			],
		}),
	);
	const files = [
		{ path: ".github/workflows/webforge-build.yml", content: "name: build\n" },
		{ path: "index.html", content: "<h1>hi</h1>" },
		{ path: "assets/new.js", content: "console.log(1)" },
	];
	const progress = [];
	const result = await uploadFilesToRepo({
		token,
		repo,
		files,
		readFile: async () => {
			throw new Error("should not read inline content");
		},
		fetchImpl,
		onProgress: (p) => progress.push(p),
	});
	assert.equal(result.fileCount, 3);
	assert.equal(result.removedCount, 1);
	assert.equal(result.commitSha, "newCommit");
	assert.equal(result.treeSha, "newTree");
	assert.equal(result.branch, "main");
	assert.equal(result.commitUrl, "https://github.com/o/r/commit/newCommit");
	const treeCall = fetchImpl.calls.find(
		(c) => c.url === `${base}/git/trees` && c.method === "POST",
	);
	const entries = treeCall.body.tree;
	assert.equal(treeCall.body.base_tree, "baseTree");
	const added = entries.filter((e) => e.sha !== null);
	const deleted = entries.filter((e) => e.sha === null);
	assert.deepEqual(
		added.map((e) => e.path).sort(),
		[
			".github/workflows/webforge-build.yml",
			".webforge/manifest.json",
			"assets/new.js",
			"index.html",
		],
	);
	assert.equal(
		added.some((e) => e.mode !== "100644" || e.type !== "blob"),
		false,
	);
	assert.deepEqual(deleted.map((e) => e.path), ["assets/old.js"]);
	assert.equal(
		entries.some((e) => e.path === "README.md" || e.path === "user-notes.txt"),
		false,
	);
	assert.equal(
		entries.some((e) => e.path === "assets/keep.json"),
		false,
	);
	const blobCalls = fetchImpl.calls.filter(
		(c) => c.url === `${base}/git/blobs` && c.method === "POST",
	);
	assert.equal(blobCalls.length, 4);
	assert.equal(
		Buffer.from(blobCalls[1].body.content, "base64").toString("utf8"),
		"<h1>hi</h1>",
	);
	const manifest = JSON.parse(
		Buffer.from(blobCalls[3].body.content, "base64").toString("utf8"),
	);
	assert.deepEqual(manifest.files, [
		".github/workflows/webforge-build.yml",
		"assets/new.js",
		"index.html",
	]);
	const commitCall = fetchImpl.calls.find(
		(c) => c.url === `${base}/git/commits` && c.method === "POST",
	);
	assert.deepEqual(commitCall.body.parents, ["parent123"]);
	assert.equal(commitCall.body.tree, "newTree");
	assert.equal(commitCall.body.message, "Upload build files (3 files)");
	const refCall = fetchImpl.calls.find(
		(c) => c.url === `${base}/git/refs/heads/main` && c.method === "PATCH",
	);
	assert.deepEqual(refCall.body, { sha: "newCommit", force: false });
	assert.ok(progress.some((p) => p.phase === "prepare"));
	assert.ok(progress.some((p) => p.message === "Checking removed files"));
	assert.equal(progress.at(-1).phase, "done");
	assert.equal(progress.at(-1).done, 3);
});

test("upload without a previous manifest skips the tree scan and performs no deletions", async () => {
	const fetchImpl = mockFetch(makeHandler({ missingManifest: true }));
	const result = await uploadFilesToRepo({
		token,
		repo,
		files: [{ path: "index.html", content: "<h1>hi</h1>" }],
		readFile: async () => "",
		fetchImpl,
		message: "Custom message",
	});
	assert.equal(result.removedCount, 0);
	assert.equal(fetchImpl.calls.some((c) => c.url.includes("?recursive=1")), false);
	const treeCall = fetchImpl.calls.find(
		(c) => c.url === `${base}/git/trees` && c.method === "POST",
	);
	assert.deepEqual(treeCall.body.tree.map((e) => e.path).sort(), [
		".webforge/manifest.json",
		"index.html",
	]);
	assert.equal(treeCall.body.tree.some((e) => e.sha === null), false);
	const commitCall = fetchImpl.calls.find(
		(c) => c.url === `${base}/git/commits` && c.method === "POST",
	);
	assert.equal(commitCall.body.message, "Custom message");
});

test("upload does not emit deletes for stale paths already missing from the repo", async () => {
	const fetchImpl = mockFetch(
		makeHandler({
			manifestContent: JSON.stringify({ version: 1, files: ["gone.js", "index.html"] }),
			treePaths: ["index.html", "README.md"],
		}),
	);
	const result = await uploadFilesToRepo({
		token,
		repo,
		files: [{ path: "index.html", content: "<h1>hi</h1>" }],
		readFile: async () => "",
		fetchImpl,
	});
	assert.equal(result.removedCount, 0);
	const treeCall = fetchImpl.calls.find(
		(c) => c.url === `${base}/git/trees` && c.method === "POST",
	);
	assert.equal(treeCall.body.tree.some((e) => e.sha === null), false);
});

test("upload ignores invalid manifest JSON and sanitizes manifest entries", async () => {
	{
		const fetchImpl = mockFetch(
			makeHandler({ manifestContent: "{not json" }),
		);
		const result = await uploadFilesToRepo({
			token,
			repo,
			files: [{ path: "index.html", content: "x" }],
			readFile: async () => "",
			fetchImpl,
		});
		assert.equal(result.removedCount, 0);
		assert.equal(fetchImpl.calls.some((c) => c.url.includes("?recursive=1")), false);
	}
	{
		const fetchImpl = mockFetch(
			makeHandler({
				manifestContent: JSON.stringify({
					version: 1,
					files: [
						"../bad",
						"/abs",
						".webforge/manifest.json",
						".webforge/x",
						"gone.js",
						42,
						"same.js",
						"same.js",
						"ok.js",
					],
				}),
				treePaths: ["../bad", "/abs", "gone.js", "same.js", "ok.js", "index.html"],
			}),
		);
		const result = await uploadFilesToRepo({
			token,
			repo,
			files: [{ path: "index.html", content: "x" }],
			readFile: async () => "",
			fetchImpl,
		});
		assert.equal(result.removedCount, 3);
		const treeCall = fetchImpl.calls.find(
			(c) => c.url === `${base}/git/trees` && c.method === "POST",
		);
		const deleted = treeCall.body.tree
			.filter((e) => e.sha === null)
			.map((e) => e.path)
			.sort();
		assert.deepEqual(deleted, ["gone.js", "ok.js", "same.js"]);
	}
});

test("upload lists tree blobs only and ignores directory entries", async () => {
	const fetchImpl = mockFetch(
		makeHandler({
			manifestContent: JSON.stringify({ version: 1, files: ["dir/old.js", "olddir"] }),
			treeEntries: [
				{ path: "dir", type: "tree", mode: "040000", sha: "t1" },
				{ path: "dir/old.js", type: "blob", mode: "100644", sha: "b1" },
				{ path: "olddir", type: "tree", mode: "040000", sha: "t2" },
				{ path: "index.html", type: "blob", mode: "100644", sha: "b2" },
			],
		}),
	);
	const result = await uploadFilesToRepo({
		token,
		repo,
		files: [{ path: "index.html", content: "x" }],
		readFile: async () => "",
		fetchImpl,
	});
	assert.equal(result.removedCount, 1);
	const treeCall = fetchImpl.calls.find(
		(c) => c.url === `${base}/git/trees` && c.method === "POST",
	);
	assert.deepEqual(
		treeCall.body.tree.filter((e) => e.sha === null).map((e) => e.path),
		["dir/old.js"],
	);
});

test("upload initializes an empty repository before uploading", async () => {
	const fetchImpl = mockFetch(makeHandler({ missingManifest: true, emptyRepo: true }));
	const progress = [];
	const result = await uploadFilesToRepo({
		token,
		repo,
		files: [{ path: "index.html", content: "x" }],
		readFile: async () => "",
		fetchImpl,
		onProgress: (p) => progress.push(p),
	});
	assert.equal(result.fileCount, 1);
	const initCall = fetchImpl.calls.find(
		(c) => c.method === "PUT" && c.url === `${base}/contents/README.md`,
	);
	assert.ok(initCall);
	assert.equal(initCall.body.message, "Initialize repository for WebForge");
	assert.match(
		Buffer.from(initCall.body.content, "base64").toString("utf8"),
		/# r/,
	);
	assert.ok(progress.some((p) => p.message === "Initializing empty repository"));
});

test("upload fails clearly if the branch is still missing after initialization", async () => {
	const fetchImpl = mockFetch(
		makeHandler({ missingManifest: true, emptyRepo: true, stayEmpty: true }),
	);
	await assert.rejects(
		() =>
			uploadFilesToRepo({
				token,
				repo,
				files: [{ path: "index.html", content: "x" }],
				readFile: async () => "",
				fetchImpl,
			}),
		(err) =>
			err instanceof GitHubError &&
			err.status === 409 &&
			/Branch "main" was not found after initializing/.test(err.message),
	);
});

test("upload encodes branch names with slashes correctly", async () => {
	const branchRepo = { ...repo, defaultBranch: "release/v1.0" };
	const fetchImpl = mockFetch((call) => {
		const { url, method } = call;
		if (url === `${base}/git/ref/heads/release/v1.0` && method === "GET") {
			return { body: { object: { sha: "p" } } };
		}
		if (url === `${base}/git/commits/p` && method === "GET") {
			return { body: { tree: { sha: "t" } } };
		}
		if (
			url === `${base}/contents/${MANIFEST_PATH}?ref=release%2Fv1.0` &&
			method === "GET"
		) {
			return { status: 404, body: {} };
		}
		if (url === `${base}/git/blobs` && method === "POST") {
			return { status: 201, body: { sha: "b" } };
		}
		if (url === `${base}/git/trees` && method === "POST") {
			return { status: 201, body: { sha: "nt" } };
		}
		if (url === `${base}/git/commits` && method === "POST") {
			return { status: 201, body: { sha: "nc" } };
		}
		if (url === `${base}/git/refs/heads/release/v1.0` && method === "PATCH") {
			return { body: {} };
		}
		throw new Error(`Unexpected request: ${method} ${url}`);
	});
	const result = await uploadFilesToRepo({
		token,
		repo: branchRepo,
		files: [{ path: "index.html", content: "x" }],
		readFile: async () => "",
		fetchImpl,
	});
	assert.equal(result.branch, "release/v1.0");
	assert.equal(result.commitUrl, "https://github.com/o/r/commit/nc");
});

test("upload reads file contents from readFile when inline content is absent", async () => {
	const fetchImpl = mockFetch(makeHandler({ missingManifest: true }));
	const read = [];
	const result = await uploadFilesToRepo({
		token,
		repo,
		files: [
			{ path: "inline.txt", content: "inline" },
			{ path: "assets/read.bin", url: "/build/read.bin" },
		],
		readFile: async (url) => {
			read.push(url);
			return new Uint8Array([1, 2, 3]);
		},
		fetchImpl,
	});
	assert.equal(result.fileCount, 2);
	assert.deepEqual(read, ["/build/read.bin"]);
	const blobCalls = fetchImpl.calls.filter(
		(c) => c.url === `${base}/git/blobs` && c.method === "POST",
	);
	assert.equal(blobCalls[1].body.content, Buffer.from([1, 2, 3]).toString("base64"));
	assert.equal(blobCalls[2].body.content, b64(JSON.stringify({
		version: 1,
		files: ["assets/read.bin", "inline.txt"],
	}, null, 2) + "\n"));
});

test("upload validation errors", async () => {
	const noFetch = mockFetch(() => {
		throw new Error("should not fetch");
	});
	const files = [{ path: "index.html", content: "x" }];
	await assert.rejects(
		() => uploadFilesToRepo({ token: "", repo, files, readFile: async () => "", fetchImpl: noFetch }),
		(err) => err instanceof GitHubError && err.status === 401 && /Not signed in/.test(err.message),
	);
	await assert.rejects(
		() => uploadFilesToRepo({ token, repo: {}, files, readFile: async () => "", fetchImpl: noFetch }),
		(err) => err instanceof GitHubError && err.status === 422 && /No repository/.test(err.message),
	);
	await assert.rejects(
		() => uploadFilesToRepo({ token, repo, files: [], readFile: async () => "", fetchImpl: noFetch }),
		(err) => err instanceof GitHubError && err.status === 422 && /No build files/.test(err.message),
	);
	await assert.rejects(
		() => uploadFilesToRepo({ token, repo, files: null, readFile: async () => "", fetchImpl: noFetch }),
		(err) => err instanceof GitHubError && err.status === 422 && /No build files/.test(err.message),
	);
	await assert.rejects(
		() => uploadFilesToRepo({ token, repo, files, fetchImpl: noFetch }),
		(err) => /File reader is not available/.test(err.message),
	);
});

test("upload rejects unsafe and reserved paths and wraps file read errors", async () => {
	{
		const fetchImpl = mockFetch(makeHandler({ missingManifest: true }));
		await assert.rejects(
			() =>
				uploadFilesToRepo({
					token,
					repo,
					files: [{ path: "../escape.js", content: "x" }],
					readFile: async () => "",
					fetchImpl,
				}),
			/Unsafe file path: \.\.\/escape\.js/,
		);
	}
	{
		const fetchImpl = mockFetch(makeHandler({ missingManifest: true }));
		await assert.rejects(
			() =>
				uploadFilesToRepo({
					token,
					repo,
					files: [{ path: MANIFEST_PATH, content: "{}" }],
					readFile: async () => "",
					fetchImpl,
				}),
			(err) => err instanceof GitHubError && err.status === 422 && /Reserved path/.test(err.message),
		);
	}
	{
		const fetchImpl = mockFetch(makeHandler({ missingManifest: true }));
		await assert.rejects(
			() =>
				uploadFilesToRepo({
					token,
					repo,
					files: [{ path: "assets/a.txt", url: "/build/a.txt" }],
					readFile: async () => {
						throw new Error("boom");
					},
					fetchImpl,
				}),
			/Could not read assets\/a\.txt: boom/,
		);
	}
});

test("upload fails when GitHub omits blob or tree or commit SHAs", async () => {
	await assert.rejects(
		() =>
			uploadFilesToRepo({
				token,
				repo,
				files: [{ path: "index.html", content: "x" }],
				readFile: async () => "",
				fetchImpl: mockFetch(
					makeHandler({ missingManifest: true, blobOverride: () => ({ status: 201, body: {} }) }),
				),
			}),
		(err) => err instanceof GitHubError && /did not return a blob SHA for index\.html/.test(err.message),
	);
	{
		const fetchImpl = mockFetch((call) => {
			const { url, method } = call;
			if (url === `${base}/git/ref/heads/main`) return { body: { object: { sha: "p" } } };
			if (url === `${base}/git/commits/p`) return { body: { tree: {} } };
			throw new Error(`Unexpected request: ${method} ${url}`);
		});
		await assert.rejects(
			() =>
				uploadFilesToRepo({
					token,
					repo,
					files: [{ path: "index.html", content: "x" }],
					readFile: async () => "",
					fetchImpl,
				}),
			(err) => err instanceof GitHubError && /invalid base tree/.test(err.message),
		);
	}
});
