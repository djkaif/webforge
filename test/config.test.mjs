import assert from "node:assert/strict";
import { test, beforeEach } from "node:test";
import {
	STORAGE_KEY,
	DEFAULT_CONFIG,
	normalizeRepo,
	validateAppName,
	validatePackageId,
	validateVersionName,
	validateVersionCode,
	validateConfig,
	loadConfig,
	saveConfig,
} from "../src/config.js";
import { createMemoryStorage } from "./helpers.mjs";

const storage = createMemoryStorage();
globalThis.localStorage = storage;
beforeEach(() => storage.clear());

test("defaults and storage key", () => {
	assert.equal(STORAGE_KEY, "webforge.config.v1");
	assert.deepEqual(DEFAULT_CONFIG, {
		appName: "",
		packageId: "",
		versionName: "1.0.0",
		versionCode: 1,
		buildFolder: null,
		repo: null,
	});
});

test("normalizeRepo requires owner and name and always marks private", () => {
	assert.equal(normalizeRepo(null), null);
	assert.equal(normalizeRepo("o/r"), null);
	assert.equal(normalizeRepo({ owner: " ", name: "r" }), null);
	assert.equal(normalizeRepo({ owner: "o", name: "" }), null);
	assert.deepEqual(
		normalizeRepo({
			owner: "  octo  ",
			name: "  repo  ",
			private: false,
			fullName: "",
			defaultBranch: "",
			htmlUrl: "https://github.com/octo/repo",
		}),
		{
			owner: "octo",
			name: "repo",
			fullName: "octo/repo",
			defaultBranch: "main",
			private: true,
			htmlUrl: "https://github.com/octo/repo",
		},
	);
	assert.deepEqual(
		normalizeRepo({
			owner: "o",
			name: "r",
			fullName: "custom/full",
			defaultBranch: "dev",
		}),
		{
			owner: "o",
			name: "r",
			fullName: "custom/full",
			defaultBranch: "dev",
			private: true,
			htmlUrl: "",
		},
	);
});

test("validateAppName", () => {
	assert.equal(validateAppName("My App"), "");
	assert.equal(validateAppName("  My App  "), "");
	assert.equal(validateAppName("a".repeat(50)), "");
	assert.match(validateAppName(""), /required/i);
	assert.match(validateAppName("   "), /required/i);
	assert.match(validateAppName(null), /required/i);
	assert.match(validateAppName("a".repeat(51)), /1-50/);
	assert.notEqual(validateAppName("bad\u0001name"), "");
	assert.match(validateAppName("bad/name"), /Avoid/);
	assert.match(validateAppName("bad:name"), /Avoid/);
});

test("validatePackageId", () => {
	assert.equal(validatePackageId("com.example.app"), "");
	assert.equal(validatePackageId("com.example_app.app2"), "");
	assert.equal(validatePackageId("  com.example.app  "), "");
	assert.match(validatePackageId(""), /required/i);
	assert.match(validatePackageId("singleword"), /dot-separated/);
	assert.match(validatePackageId("com.1app"), /dot-separated/);
	assert.match(validatePackageId("com.example-app"), /dot-separated/);
	assert.match(validatePackageId("com..app"), /dot-separated/);
	assert.match(validatePackageId("com.example."), /dot-separated/);
	assert.match(validatePackageId("a".repeat(256)), /255/);
});

test("validateVersionName", () => {
	assert.equal(validateVersionName("1.0"), "");
	assert.equal(validateVersionName("1.2.3"), "");
	assert.equal(validateVersionName("1.2.3.4"), "");
	assert.equal(validateVersionName("1.0.0-beta.1"), "");
	assert.equal(validateVersionName("1.0.0+build.7"), "");
	assert.match(validateVersionName(""), /required/i);
	assert.match(validateVersionName("1"), /numbers and dots/);
	assert.match(validateVersionName("v1.0"), /numbers and dots/);
	assert.match(validateVersionName("1.2.3.4.5"), /numbers and dots/);
	assert.match(validateVersionName("1.0 beta"), /numbers and dots/);
});

test("validateVersionCode", () => {
	assert.equal(validateVersionCode("1"), "");
	assert.equal(validateVersionCode(" 42 "), "");
	assert.equal(validateVersionCode(7), "");
	assert.equal(validateVersionCode("2100000000"), "");
	assert.match(validateVersionCode(""), /required/i);
	assert.match(validateVersionCode("0"), /between 1 and 2100000000/);
	assert.match(validateVersionCode("-1"), /whole number/);
	assert.match(validateVersionCode("1.5"), /whole number/);
	assert.match(validateVersionCode("1e3"), /whole number/);
	assert.match(validateVersionCode("2100000001"), /between 1 and 2100000000/);
});

test("validateConfig normalizes a valid config", () => {
	const result = validateConfig({
		appName: "  Demo App ",
		packageId: " com.example.demo ",
		versionName: " 2.0.0 ",
		versionCode: " 12 ",
		buildFolder: { url: "/build/demo" },
		repo: { owner: "o", name: "r", private: false },
	});
	assert.equal(result.valid, true);
	assert.deepEqual(result.errors, {
		appName: "",
		packageId: "",
		versionName: "",
		versionCode: "",
		buildFolder: "",
	});
	assert.deepEqual(result.config, {
		appName: "Demo App",
		packageId: "com.example.demo",
		versionName: "2.0.0",
		versionCode: 12,
		buildFolder: { url: "/build/demo", name: "/build/demo" },
		repo: {
			owner: "o",
			name: "r",
			fullName: "o/r",
			defaultBranch: "main",
			private: true,
			htmlUrl: "",
		},
	});
});

test("validateConfig reports errors and returns null config", () => {
	const result = validateConfig({
		appName: "",
		packageId: "bad",
		versionName: "1",
		versionCode: "0",
		buildFolder: null,
		repo: { owner: "o", name: "r" },
	});
	assert.equal(result.valid, false);
	assert.equal(result.config, null);
	assert.match(result.errors.appName, /required/i);
	assert.match(result.errors.packageId, /dot-separated/);
	assert.match(result.errors.versionName, /numbers and dots/);
	assert.match(result.errors.versionCode, /between/);
	assert.equal(result.errors.buildFolder, "Pick a build folder");

	const empty = validateConfig(null);
	assert.equal(empty.valid, false);
	assert.equal(empty.config, null);
	assert.equal(Object.values(empty.errors).every(Boolean), true);
});

test("saveConfig and loadConfig round-trip", () => {
	const config = {
		...DEFAULT_CONFIG,
		appName: "Demo",
		packageId: "com.example.demo",
		versionCode: 3,
		buildFolder: { url: "/build/demo", name: "demo" },
		repo: { owner: "o", name: "r", fullName: "o/r", defaultBranch: "main" },
	};
	saveConfig(config);
	const loaded = loadConfig();
	assert.equal(loaded.appName, "Demo");
	assert.equal(loaded.packageId, "com.example.demo");
	assert.equal(loaded.versionCode, 3);
	assert.deepEqual(loaded.buildFolder, { url: "/build/demo", name: "demo" });
	assert.equal(loaded.repo.private, true);
	assert.equal(storage.getItem(STORAGE_KEY), JSON.stringify(config));
});

test("loadConfig merges defaults and sanitizes stored fields", () => {
	storage.setItem(
		STORAGE_KEY,
		JSON.stringify({
			appName: "Stored",
			buildFolder: { url: "/b" },
			repo: { owner: "o", name: "r" },
		}),
	);
	const loaded = loadConfig();
	assert.equal(loaded.appName, "Stored");
	assert.equal(loaded.versionName, DEFAULT_CONFIG.versionName);
	assert.equal(loaded.versionCode, DEFAULT_CONFIG.versionCode);
	assert.deepEqual(loaded.buildFolder, { url: "/b", name: "/b" });
	assert.equal(loaded.repo.fullName, "o/r");

	storage.setItem(
		STORAGE_KEY,
		JSON.stringify({ buildFolder: { name: "no url" }, repo: { owner: "" } }),
	);
	const sanitized = loadConfig();
	assert.equal(sanitized.buildFolder, null);
	assert.equal(sanitized.repo, null);
});

test("loadConfig falls back to defaults on corrupt storage", () => {
	storage.setItem(STORAGE_KEY, "{not json");
	assert.deepEqual(loadConfig(), DEFAULT_CONFIG);
});

test("storage functions are safe when localStorage is unavailable", () => {
	const original = globalThis.localStorage;
	try {
		delete globalThis.localStorage;
		assert.deepEqual(loadConfig(), DEFAULT_CONFIG);
		assert.doesNotThrow(() => saveConfig({ appName: "x" }));
	} finally {
		globalThis.localStorage = original;
	}
});
