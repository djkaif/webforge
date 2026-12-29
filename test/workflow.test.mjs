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
		"name: Copy manifest build files",
		".webforge/manifest.json is missing",
		'if [ ! -f "$APP_DIR/www/index.html" ]; then',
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

test("workflow copy step rejects reserved paths and missing listed files", () => {
	withTempDir((dir) => {
		const repoDir = path.join(dir, "repo");
		const runnerTemp = path.join(dir, "runner");
		writeFiles(repoDir, {
			"index.html": "<h1>hi</h1>",
			".github/workflows/webforge-build.yml": "name: build",
			".webforge/manifest.json": JSON.stringify({
				version: 1,
				files: [".github/workflows/webforge-build.yml", "index.html"],
			}),
		});
		const reserved = runCopyStep(repoDir, runnerTemp);
		assert.notEqual(reserved.status, 0);
		assert.match(`${reserved.stdout}\n${reserved.stderr}`, /Reserved path/);
		assert.equal(
			fs.existsSync(
				path.join(runnerTemp, "webforge-app", "www", ".github"),
			),
			false,
		);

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
