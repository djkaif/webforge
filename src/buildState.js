export const BUILD_STATE_KEY = "webforge.build.v1";

function emptyState() {
	return { activeRuns: {}, lastSuccess: {}, lastRun: {} };
}

function asObject(value) {
	return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function buildRepoKey(repo) {
	const owner = String(repo?.owner ?? "").trim().toLowerCase();
	const name = String(repo?.name ?? "").trim().toLowerCase();
	return owner && name ? `${owner}/${name}` : "";
}

export function loadBuildState() {
	try {
		if (typeof localStorage === "undefined") return emptyState();
		const raw = localStorage.getItem(BUILD_STATE_KEY);
		if (!raw) return emptyState();
		const stored = JSON.parse(raw);
		return {
			activeRuns: { ...asObject(stored?.activeRuns) },
			lastSuccess: { ...asObject(stored?.lastSuccess) },
			lastRun: { ...asObject(stored?.lastRun) },
		};
	} catch {
		return emptyState();
	}
}

export function saveBuildState(state) {
	if (typeof localStorage === "undefined") return;
	try {
		localStorage.setItem(BUILD_STATE_KEY, JSON.stringify(state));
	} catch {
		// ignore storage errors
	}
}

export function getActiveRun(state, repo) {
	const key = buildRepoKey(repo);
	if (!key) return null;
	const record = state?.activeRuns?.[key];
	return record && typeof record === "object" ? record : null;
}

export function saveActiveRun(state, repo, record) {
	const key = buildRepoKey(repo);
	if (!key || !record) return;
	if (!state.activeRuns || typeof state.activeRuns !== "object") state.activeRuns = {};
	state.activeRuns[key] = record;
	saveBuildState(state);
}

export function clearActiveRun(state, repo) {
	const key = buildRepoKey(repo);
	if (!key || !state?.activeRuns?.[key]) return;
	delete state.activeRuns[key];
	saveBuildState(state);
}

export function getLastSuccess(state, repo) {
	const key = buildRepoKey(repo);
	if (!key) return null;
	const record = state?.lastSuccess?.[key];
	return record && typeof record === "object" ? record : null;
}

export function saveLastSuccess(state, repo, record) {
	const key = buildRepoKey(repo);
	if (!key || !record) return;
	if (!state.lastSuccess || typeof state.lastSuccess !== "object") state.lastSuccess = {};
	state.lastSuccess[key] = record;
	saveBuildState(state);
}

export function getLastRun(state, repo) {
	const key = buildRepoKey(repo);
	if (!key) return null;
	const record = state?.lastRun?.[key];
	return record && typeof record === "object" ? record : null;
}

export function saveLastRun(state, repo, record) {
	const key = buildRepoKey(repo);
	if (!key || !record) return;
	if (!state.lastRun || typeof state.lastRun !== "object") state.lastRun = {};
	state.lastRun[key] = record;
	saveBuildState(state);
}

export function shouldSkipAsUnchanged(state, repo, fingerprint) {
	if (!fingerprint) return false;
	const success = getLastSuccess(state, repo);
	if (!success || success.fingerprint !== fingerprint || !success.apkUrl) return false;
	const lastRun = getLastRun(state, repo);
	if (lastRun && lastRun.conclusion && lastRun.conclusion !== "success") {
		return false;
	}
	return true;
}

function createHasher() {
	const states = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35].map(
		(value) => value >>> 0,
	);
	const primes = [0x01000193, 0x85ebca6b, 0xc2b2ae35, 0x27d4eb2f];
	let length = 0;
	return {
		update(bytes) {
			for (let i = 0; i < bytes.length; i++) {
				const value = bytes[i];
				for (let lane = 0; lane < 4; lane++) {
					states[lane] = Math.imul(states[lane] ^ value, primes[lane]) >>> 0;
				}
			}
			length += bytes.length;
		},
		digest() {
			return (
				states.map((value) => value.toString(16).padStart(8, "0")).join("") +
				"-" +
				length.toString(16)
			);
		},
	};
}

function toBytes(input) {
	if (typeof input === "string") return new TextEncoder().encode(input);
	if (input instanceof Uint8Array) return input;
	if (input instanceof ArrayBuffer) return new Uint8Array(input);
	if (ArrayBuffer.isView(input)) {
		return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
	}
	throw new Error("Unsupported file content");
}

export async function computeBuildFingerprint({
	files,
	config,
	workflowYaml = "",
	readFile,
}) {
	if (!Array.isArray(files)) throw new Error("No build files to fingerprint");
	if (typeof readFile !== "function") throw new Error("File reader is not available");
	const encoder = new TextEncoder();
	const hasher = createHasher();
	const canonicalConfig = {
		appName: String(config?.appName ?? "").trim(),
		packageId: String(config?.packageId ?? "").trim(),
		versionName: String(config?.versionName ?? "").trim(),
		versionCode: Number(config?.versionCode),
	};
	hasher.update(
		encoder.encode(
			JSON.stringify({
				version: 1,
				config: canonicalConfig,
				workflow: String(workflowYaml ?? ""),
			}),
		),
	);
	const sorted = files
		.slice()
		.sort((a, b) => String(a?.path ?? "").localeCompare(String(b?.path ?? "")));
	for (const file of sorted) {
		const path = String(file?.path ?? "");
		if (!path) throw new Error("Empty file path");
		let data;
		if (file.content != null) {
			data = file.content;
		} else {
			try {
				data = await readFile(file.url);
			} catch (err) {
				throw new Error(
					`Could not read ${path}: ${err?.message || "unknown error"}`,
				);
			}
		}
		const bytes = toBytes(data);
		hasher.update(encoder.encode(`\n${path}\0${bytes.length}\0`));
		hasher.update(bytes);
	}
	return hasher.digest();
}
