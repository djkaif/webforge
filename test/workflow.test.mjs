import assert from "node:assert/strict";
import { test } from "node:test";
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
		"rsync -a --exclude='.git' --exclude='.github' --exclude='.webforge' ./ \"$APP_DIR/www/\"",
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
});

test("different configs produce different workflow YAML", () => {
	const a = buildWorkflowYaml(config);
	const b = buildWorkflowYaml({ ...config, versionCode: 43 });
	assert.notEqual(a, b);
});
