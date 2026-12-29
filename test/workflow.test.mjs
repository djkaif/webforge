import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
	WORKFLOW_PATH,
	CAPACITOR_VERSION,
	encodeWorkflowConfig,
	buildWorkflowYaml,
} from "../src/workflow.js";
import { uploadFilesToRepo, MANIFEST_PATH } from "../src/upload.js";
import { mockFetch } from "./helpers.mjs";

const config = {
	appName: "  Test App  ",
	packageId: " com.example.app ",
	versionName: " 1.2.3 ",
	versionCode: "42",
};

test("workflow constants", () => {
	assert.equal(WORKFLOW_PATH, ".github/workflows/webforge-build.yml");
	assert.equal(CAPACITOR_VERSION, "9.2.1");
});

test("encodeWorkflowConfig encodes trimmed canonical JSON as base64", () => {
	const encoded = encodeWorkflowConfig(config);
	assert.equal(typeof encoded, "string");
	assert.match(encoded, /^[A-Za-z0-9+/]+=*$/);
	assert.deepEqual(
		JSON.parse(Buffer.from(encoded, "base64").toString("utf8")),
		{
			appName: "Test App",
			packageId: "com.example.app",
			versionName: "1.2.3",
			versionCode: 42,
		},
	);
});

test("encodeWorkflowConfig rejects missing or invalid values", () => {
	const bad = [
		{ ...config, appName: "  " },
		{ ...config, packageId: "" },
		{ ...config, versionName: "" },
		{ ...config, versionCode: 0 },
		{ ...config, versionCode: -1 },
		{ ...config, versionCode: 1.5 },
		{ ...config, versionCode: "nope" },
		{ ...config, versionCode: Number.MAX_SAFE_INTEGER + 1 },
	];
	for (const item of bad) {
		assert.throws(() => encodeWorkflowConfig(item), /Invalid app configuration/);
	}
	assert.throws(() => encodeWorkflowConfig(null), /Invalid app configuration/);
});

test("buildWorkflowYaml embeds the encoded config and leaves no placeholder", () => {
	const yaml = buildWorkflowYaml(config);
	const encoded = encodeWorkflowConfig(config);
	assert.equal(yaml.includes("__WEBFORGE_CONFIG_B64__"), false);
	assert.ok(yaml.includes(`WEBFORGE_CONFIG_B64: "${encoded}"`));
	const match = yaml.match(/WEBFORGE_CONFIG_B64: "([^"]+)"/);
	assert.ok(match);
	assert.equal(match[1], encoded);
	const decoded = JSON.parse(Buffer.from(match[1], "base64").toString("utf8"));
	assert.equal(decoded.appName, "Test App");
	assert.equal(decoded.packageId, "com.example.app");
	assert.equal(decoded.versionName, "1.2.3");
	assert.equal(decoded.versionCode, 42);
});

test("workflow YAML has the expected trigger, permissions, tools and steps", () => {
	const yaml = buildWorkflowYaml(config);
	for (const expected of [
		"name: WebForge Android APK",
		"push:",
		"workflow_dispatch:",
		"permissions:\n  contents: write",
		"cancel-in-progress: false",
		"runs-on: ubuntu-latest",
		"actions/checkout@v5",
		"actions/setup-node@v5",
		'node-version: "24"',
		"actions/setup-java@v5",
		"distribution: temurin",
		'java-version: "21"',
		`"@capacitor/android": "9.2.1"`,
		`"@capacitor/cli": "9.2.1"`,
		`"@capacitor/core": "9.2.1"`,
		"name: Ensure debug keystore",
		"KEYSTORE_PATH=\".webforge/debug.keystore\"",
		"git fetch --no-tags --depth=1 origin \"refs/heads/$BRANCH\"",
		"Refusing to overwrite",
		"Add WebForge debug keystore [skip ci]",
		"name: Copy manifest build files",
		".webforge/manifest.json is missing",
		'if [ ! -f "$APP_DIR/www/index.html" ]; then',
		"webforge-debug.keystore",
		"signingConfigs {",
		"signingConfig signingConfigs.debug",
		".webforge/debug.keystore is missing or empty",
		"webDir: \"www\"",
		"androidScheme: \"https\"",
		"npm install --no-audit --no-fund",
		"npx cap add android",
		"npx cap sync android",
		"android/app/build.gradle",
		"versionCode ",
		"versionName ",
		"./gradlew assembleDebug --no-daemon --stacktrace",
		"app-debug.apk",
		"webforge-",
		"tag=v",
		"GITHUB_RUN_NUMBER",
		"GITHUB_RUN_ATTEMPT",
		"gh release create",
		"GH_TOKEN: ${{ github.token }}",
		"Automated build from commit ${{ github.sha }} using WebForge.",
	]) {
		assert.ok(yaml.includes(expected), `missing in YAML: ${expected}`);
	}
	assert.ok(yaml.includes("working-directory: ${{ runner.temp }}/webforge-app/android"));
	assert.equal(yaml.includes("rsync -a"), false);
});

test("different configs produce different workflow YAML", () => {
	const a = buildWorkflowYaml(config);
	const b = buildWorkflowYaml({ ...config, versionCode: 43 });
	assert.notEqual(a, b);
});

function extractRunStep(yaml, stepName) {
	const lines = yaml.split("\n");
	const start = lines.findIndex((line) => line.trim() === `- name: ${stepName}`);
	assert.notEqual(start, -1, `missing step: ${stepName}`);
	const runIndex = lines.findIndex(
		(line, index) => index > start && line.trim() === "run: |",
	);
	assert.notEqual(runIndex, -1, `missing run block: ${stepName}`);
	const runIndent = lines[runIndex].match(/^\s*/)[0].length;
	const block = [];
	for (let i = runIndex + 1; i < lines.length; i++) {
		const line = lines[i];
		if (line.trim() === "") {
			block.push("");
			continue;
		}
		const indent = line.match(/^\s*/)[0].length;
		if (indent <= runIndent) break;
		block.push(line);
	}
	const contentIndent = Math.min(
		...block.filter((line) => line.trim()).map((line) => line.match(/^\s*/)[0].length),
	);
	return block.map((line) => line.slice(contentIndent)).join("\n");
}

function runCopyStep(repoDir, runnerTemp) {
	const yaml = buildWorkflowYaml(config);
	const script = extractRunStep(yaml, "Copy manifest build files");
	return spawnSync("bash", ["-c", script], {
		cwd: repoDir,
		env: { ...process.env, RUNNER_TEMP: runnerTemp },
		encoding: "utf8",
	});
}

function withTempDir(fn) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "webforge-workflow-"));
	try {
		return fn(dir);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

function writeFiles(root, files) {
	for (const [relative, content] of Object.entries(files)) {
		const full = path.join(root, relative);
		fs.mkdirSync(path.dirname(full), { recursive: true });
		fs.writeFileSync(full, content);
	}
}

test("workflow copy step copies only manifest files and ignores extra repo files", () => {
	withTempDir((dir) => {
		const repoDir = path.join(dir, "repo");
		const runnerTemp = path.join(dir, "runner");
		writeFiles(repoDir, {
			"index.html": "<!doctype html><title>app</title>",
			"assets/app.js": "console.log(1);",
			"assets/css/site.css": "body { color: red; }",
			"README.md": "extra repo file",
			"secret.txt": "not in manifest",
			".env": "SECRET=top-secret",
			"release.keystore": "fake keystore",
			"node_modules/pkg/index.js": "module.exports = 1;",
			".github/workflows/webforge-build.yml": "name: extra workflow",
			".webforge/manifest.json": JSON.stringify({
				version: 1,
				files: ["index.html", "assets/app.js", "assets/css/site.css"],
			}),
		});
		const result = runCopyStep(repoDir, runnerTemp);
		assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
		const www = path.join(runnerTemp, "webforge-app", "www");
		assert.equal(
			fs.readFileSync(path.join(www, "index.html"), "utf8"),
			"<!doctype html><title>app</title>",
		);
		assert.equal(
			fs.readFileSync(path.join(www, "assets/app.js"), "utf8"),
			"console.log(1);",
		);
		assert.equal(
			fs.readFileSync(path.join(www, "assets/css/site.css"), "utf8"),
			"body { color: red; }",
		);
		for (const extra of [
			"README.md",
			"secret.txt",
			".env",
			"release.keystore",
			"node_modules",
			".github",
			".webforge",
		]) {
			assert.equal(
				fs.existsSync(path.join(www, extra)),
				false,
				`extra file copied into APK: ${extra}`,
			);
		}
	});
});

test("workflow copy step accepts a manifest generated by uploadFilesToRepo with the workflow file", async () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "webforge-workflow-"));
	try {
		const repoDir = path.join(dir, "repo");
		const runnerTemp = path.join(dir, "runner");
		const base = "https://api.github.com/repos/o/r";
		const blobPosts = [];
		const fetchImpl = mockFetch((call) => {
			const { url, method, body } = call;
			if (url === `${base}/git/ref/heads/main` && method === "GET") {
				return { body: { object: { sha: "parent" } } };
			}
			if (url === `${base}/git/commits/parent` && method === "GET") {
				return { body: { tree: { sha: "baseTree" } } };
			}
			if (
				url === `${base}/contents/${MANIFEST_PATH}?ref=main` &&
				method === "GET"
			) {
				return { status: 404, body: {} };
			}
			if (url === `${base}/git/blobs` && method === "POST") {
				blobPosts.push(body);
				return { status: 201, body: { sha: `blob${blobPosts.length}` } };
			}
			if (url === `${base}/git/trees` && method === "POST") {
				return { status: 201, body: { sha: "newTree" } };
			}
			if (url === `${base}/git/commits` && method === "POST") {
				return { status: 201, body: { sha: "newCommit" } };
			}
			if (url === `${base}/git/refs/heads/main` && method === "PATCH") {
				return { body: {} };
			}
			throw new Error(`Unexpected request: ${method} ${url}`);
		});
		const workflowYaml = buildWorkflowYaml(config);
		const buildFiles = [
			{ path: WORKFLOW_PATH, content: workflowYaml },
			{ path: "index.html", content: "<h1>app</h1>" },
			{ path: "assets/app.js", content: "console.log(1);" },
		];
		const result = await uploadFilesToRepo({
			token: "ghp_123456789012345678901234567890",
			repo: { owner: "o", name: "r", defaultBranch: "main", private: true },
			files: buildFiles,
			readFile: async () => {
				throw new Error("should not read inline content");
			},
			fetchImpl,
		});
		assert.equal(result.fileCount, 3);
		const manifestText = Buffer.from(blobPosts.at(-1).content, "base64").toString(
			"utf8",
		);
		const manifest = JSON.parse(manifestText);
		assert.deepEqual(manifest.files, [
			".github/workflows/webforge-build.yml",
			"assets/app.js",
			"index.html",
		]);
		writeFiles(repoDir, {
			[WORKFLOW_PATH]: workflowYaml,
			"index.html": "<h1>app</h1>",
			"assets/app.js": "console.log(1);",
			[MANIFEST_PATH]: manifestText,
		});
		const copy = runCopyStep(repoDir, runnerTemp);
		assert.equal(copy.status, 0, `${copy.stdout}\n${copy.stderr}`);
		const www = path.join(runnerTemp, "webforge-app", "www");
		assert.equal(
			fs.readFileSync(path.join(www, "index.html"), "utf8"),
			"<h1>app</h1>",
		);
		assert.equal(
			fs.readFileSync(path.join(www, "assets/app.js"), "utf8"),
			"console.log(1);",
		);
		assert.equal(fs.existsSync(path.join(www, ".github")), false);
		assert.equal(fs.existsSync(path.join(www, ".webforge")), false);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("workflow copy step fails clearly when the manifest is missing", () => {
	withTempDir((dir) => {
		const repoDir = path.join(dir, "repo");
		const runnerTemp = path.join(dir, "runner");
		writeFiles(repoDir, { "index.html": "<h1>hi</h1>" });
		const result = runCopyStep(repoDir, runnerTemp);
		assert.notEqual(result.status, 0);
		assert.match(
			`${result.stdout}\n${result.stderr}`,
			/\.webforge\/manifest\.json is missing/,
		);
		assert.equal(
			fs.existsSync(path.join(runnerTemp, "webforge-app", "www", "index.html")),
			false,
		);
	});
});

test("workflow copy step skips reserved paths and rejects missing or unsafe paths", () => {
	withTempDir((dir) => {
		const repoDir = path.join(dir, "repo");
		const runnerTemp = path.join(dir, "runner");
		writeFiles(repoDir, {
			"index.html": "<h1>hi</h1>",
			".github/workflows/webforge-build.yml": "name: build",
			".webforge/debug.keystore": "fake key",
			".webforge/manifest.json": JSON.stringify({
				version: 1,
				files: [
					".github/workflows/webforge-build.yml",
					".github/missing.yml",
					".webforge/debug.keystore",
					".webforge/missing.json",
					"index.html",
				],
			}),
		});
		const skipped = runCopyStep(repoDir, runnerTemp);
		assert.equal(skipped.status, 0, `${skipped.stdout}\n${skipped.stderr}`);
		const www = path.join(runnerTemp, "webforge-app", "www");
		assert.equal(fs.readFileSync(path.join(www, "index.html"), "utf8"), "<h1>hi</h1>");
		assert.equal(fs.existsSync(path.join(www, ".github")), false);
		assert.equal(fs.existsSync(path.join(www, ".webforge")), false);

		writeFiles(repoDir, {
			".webforge/manifest.json": JSON.stringify({
				version: 1,
				files: ["index.html", "missing.js"],
			}),
		});
		const missing = runCopyStep(repoDir, runnerTemp);
		assert.notEqual(missing.status, 0);
		assert.match(`${missing.stdout}\n${missing.stderr}`, /is missing: missing\.js/);

		writeFiles(repoDir, {
			".webforge/manifest.json": JSON.stringify({
				version: 1,
				files: ["../escape.js", "index.html"],
			}),
		});
		const unsafe = runCopyStep(repoDir, runnerTemp);
		assert.notEqual(unsafe.status, 0);
		assert.match(`${unsafe.stdout}\n${unsafe.stderr}`, /Unsafe path/);
	});
});

function runGit(args, cwd) {
	const result = spawnSync("git", args, { cwd, encoding: "utf8" });
	assert.equal(
		result.status,
		0,
		`git ${args.join(" ")} failed:\n${result.stdout}\n${result.stderr}`,
	);
	return result.stdout.trim();
}

function setupKeystoreRepo(dir, { keyAtHead = false } = {}) {
	const seed = path.join(dir, "seed");
	const origin = path.join(dir, "origin.git");
	const work = path.join(dir, "repo");
	runGit(["init", "-b", "main", seed], dir);
	runGit(["config", "user.name", "Test"], seed);
	runGit(["config", "user.email", "test@example.com"], seed);
	writeFiles(seed, {
		"index.html": "<h1>hi</h1>",
		".webforge/manifest.json": JSON.stringify({
			version: 1,
			files: ["index.html"],
		}),
	});
	runGit(["add", "."], seed);
	runGit(["commit", "-m", "initial"], seed);
	const initialSha = runGit(["rev-parse", "HEAD"], seed);
	let latestSha = initialSha;
	if (keyAtHead) {
		writeFiles(seed, { ".webforge/debug.keystore": "EXISTING-KEYSTORE" });
		runGit(["add", ".webforge/debug.keystore"], seed);
		runGit(["commit", "-m", "add existing keystore"], seed);
		latestSha = runGit(["rev-parse", "HEAD"], seed);
	}
	runGit(["init", "--bare", "-b", "main", origin], dir);
	runGit(
		["--git-dir", origin, "fetch", seed, "main:refs/heads/main"],
		dir,
	);
	runGit(["clone", origin, work], dir);
	runGit(["config", "user.name", "Test"], work);
	runGit(["config", "user.email", "test@example.com"], work);
	return { origin, work, initialSha, latestSha };
}

function installFakeKeytool(dir) {
	const bin = path.join(dir, "bin");
	const log = path.join(dir, "keytool.log");
	const realGit = spawnSync("which", ["git"], { encoding: "utf8" }).stdout.trim();
	fs.mkdirSync(bin, { recursive: true });
	fs.writeFileSync(
		path.join(bin, "keytool"),
		`#!/usr/bin/env bash
set -euo pipefail
printf 'called\\n' >> "\${FAKE_KEYTOOL_LOG}"
out=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    -keystore) out="$2"; shift 2 ;;
    *) shift ;;
  esac
done
if [ -z "$out" ]; then
  echo "missing -keystore" >&2
  exit 2
fi
printf 'GENERATED-KEYSTORE-CONTENT' > "$out"
`,
		{ mode: 0o755 },
	);
	fs.writeFileSync(
		path.join(bin, "git"),
		`#!/usr/bin/env bash
set -euo pipefail
REAL_GIT="\${REAL_GIT:?}"
has_c=0
dir="$PWD"
if [ "\${1:-}" = "-C" ]; then
  has_c=1
  dir="$2"
  shift 2
fi
if [ "\${1:-}" = "push" ]; then
  if [ "\${FAKE_GIT_PUSH_FAIL:-}" = "1" ]; then
    echo "simulated push failure" >&2
    exit 1
  fi
  remote="$2"
  refspec="$3"
  branch="\${refspec#*:refs/heads/}"
  remote_url="$("$REAL_GIT" -C "$dir" remote get-url "$remote")"
  sha="$("$REAL_GIT" -C "$dir" rev-parse "\${refspec%%:*}")"
  exec "$REAL_GIT" --git-dir="$remote_url" fetch "$dir" "$sha:refs/heads/$branch"
fi
if [ "$has_c" = "1" ]; then
  exec "$REAL_GIT" -C "$dir" "$@"
fi
exec "$REAL_GIT" "$@"
`,
		{ mode: 0o755 },
	);
	return { bin, log, realGit };
}

function runKeystoreStep(repoDir, { bin, log, realGit } = {}) {
	const yaml = buildWorkflowYaml(config);
	const script = extractRunStep(yaml, "Ensure debug keystore");
	return spawnSync("bash", ["-c", script], {
		cwd: repoDir,
		env: {
			...process.env,
			GITHUB_REF_NAME: "main",
			FAKE_KEYTOOL_LOG: log || path.join(repoDir, "unused-keytool.log"),
			REAL_GIT: realGit || "",
			PATH: bin ? `${bin}:${process.env.PATH}` : process.env.PATH,
		},
		encoding: "utf8",
	});
}

test("debug keystore step generates and commits a key on the first build", () => {
	withTempDir((dir) => {
		const { origin, work, initialSha } = setupKeystoreRepo(dir);
		const keytool = installFakeKeytool(dir);
		const result = runKeystoreStep(work, keytool);
		assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
		assert.equal(fs.existsSync(keytool.log), true);
		assert.equal(
			fs.readFileSync(path.join(work, ".webforge/debug.keystore"), "utf8"),
			"GENERATED-KEYSTORE-CONTENT",
		);
		const latestSha = runGit(["rev-parse", "main"], origin);
		assert.notEqual(latestSha, initialSha);
		assert.equal(
			runGit(["rev-parse", "main^"], origin),
			initialSha,
		);
		assert.equal(
			runGit(["show", "main:.webforge/debug.keystore"], origin),
			"GENERATED-KEYSTORE-CONTENT",
		);
		assert.match(
			runGit(["log", "-1", "--format=%s", "main"], origin),
			/\[skip ci\]/,
		);
	});
});

test("debug keystore step reuses an existing key without generating or committing", () => {
	withTempDir((dir) => {
		const { origin, work, latestSha } =
			setupKeystoreRepo(dir, { keyAtHead: true });
		const keytool = installFakeKeytool(dir);
		const result = runKeystoreStep(work, keytool);
		assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
		assert.equal(fs.existsSync(keytool.log), false);
		assert.equal(
			fs.readFileSync(path.join(work, ".webforge/debug.keystore"), "utf8"),
			"EXISTING-KEYSTORE",
		);
		assert.equal(runGit(["rev-parse", "main"], origin), latestSha);
		assert.match(result.stdout, /Using existing \.webforge\/debug\.keystore/);
	});
});

test("debug keystore step restores the latest key when rerunning an old commit", () => {
	withTempDir((dir) => {
		const { origin, work, initialSha, latestSha } =
			setupKeystoreRepo(dir, { keyAtHead: true });
		runGit(["checkout", "--detach", initialSha], work);
		assert.equal(
			fs.existsSync(path.join(work, ".webforge/debug.keystore")),
			false,
		);
		const keytool = installFakeKeytool(dir);
		const result = runKeystoreStep(work, keytool);
		assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
		assert.equal(fs.existsSync(keytool.log), false);
		assert.equal(
			fs.readFileSync(path.join(work, ".webforge/debug.keystore"), "utf8"),
			"EXISTING-KEYSTORE",
		);
		assert.equal(runGit(["rev-parse", "main"], origin), latestSha);
	});
});

test("debug keystore step refuses to overwrite a local key missing from the latest branch", () => {
	withTempDir((dir) => {
		const { origin, work, initialSha } = setupKeystoreRepo(dir);
		writeFiles(work, { ".webforge/debug.keystore": "LOCAL-ONLY-KEYSTORE" });
		const keytool = installFakeKeytool(dir);
		const result = runKeystoreStep(work, keytool);
		assert.notEqual(result.status, 0);
		assert.match(
			`${result.stdout}\n${result.stderr}`,
			/Refusing to overwrite/,
		);
		assert.equal(fs.existsSync(keytool.log), false);
		assert.equal(
			fs.readFileSync(path.join(work, ".webforge/debug.keystore"), "utf8"),
			"LOCAL-ONLY-KEYSTORE",
		);
		assert.equal(runGit(["rev-parse", "main"], origin), initialSha);
	});
});

test("debug keystore step fails the build when pushing a newly generated key fails", () => {
	withTempDir((dir) => {
		const { origin, work, initialSha } = setupKeystoreRepo(dir);
		const keytool = installFakeKeytool(dir);
		const yaml = buildWorkflowYaml(config);
		const script = extractRunStep(yaml, "Ensure debug keystore");
		const result = spawnSync("bash", ["-c", script], {
			cwd: work,
			env: {
				...process.env,
				GITHUB_REF_NAME: "main",
				FAKE_KEYTOOL_LOG: keytool.log,
				FAKE_GIT_PUSH_FAIL: "1",
				REAL_GIT: keytool.realGit,
				PATH: `${keytool.bin}:${process.env.PATH}`,
			},
			encoding: "utf8",
		});
		assert.notEqual(result.status, 0);
		assert.match(`${result.stdout}\n${result.stderr}`, /Could not push/);
		assert.equal(fs.existsSync(keytool.log), true);
		assert.equal(runGit(["rev-parse", "main"], origin), initialSha);
	});
});
