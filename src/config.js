export const STORAGE_KEY = "webforge.config.v1";

export const DEFAULT_CONFIG = {
	appName: "",
	packageId: "",
	versionName: "1.0.0",
	versionCode: 1,
	buildFolder: null, // { url, name }
	repo: null, // { owner, name, fullName, defaultBranch, private, htmlUrl }
};

export function normalizeRepo(repo) {
	if (!repo || typeof repo !== "object") return null;
	const owner = String(repo.owner ?? "").trim();
	const name = String(repo.name ?? "").trim();
	if (!owner || !name) return null;
	return {
		owner,
		name,
		fullName: String(repo.fullName || `${owner}/${name}`),
		defaultBranch: String(repo.defaultBranch || "main"),
		private: true,
		htmlUrl: String(repo.htmlUrl || ""),
	};
}

const APP_NAME_RE = /^[^\u0000-\u001f\u007f]{1,50}$/;
const PACKAGE_ID_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;
const VERSION_NAME_RE = /^\d+(\.\d+){1,3}([-+][0-9A-Za-z.-]+)?$/;
const VERSION_CODE_MAX = 2100000000;

export function validateAppName(value) {
	const v = String(value ?? "").trim();
	if (!v) return "App name is required";
	if (!APP_NAME_RE.test(v)) return "Use 1-50 characters, no control characters";
	if (/[\\/:*?"<>|]/.test(v)) return 'Avoid \\ / : * ? " < > |';
	return "";
}

export function validatePackageId(value) {
	const v = String(value ?? "").trim();
	if (!v) return "Package ID is required";
	if (v.length > 255) return "Package ID must be 255 characters or fewer";
	if (!PACKAGE_ID_RE.test(v))
		return "Use dot-separated segments like com.example.app (each starts with a letter)";
	return "";
}

export function validateVersionName(value) {
	const v = String(value ?? "").trim();
	if (!v) return "Version name is required";
	if (!VERSION_NAME_RE.test(v))
		return "Use numbers and dots like 1.0.0 (optional -suffix)";
	return "";
}

export function validateVersionCode(value) {
	const v = String(value ?? "").trim();
	if (!v) return "Version code is required";
	if (!/^\d+$/.test(v)) return "Version code must be a whole number";
	const n = Number(v);
	if (!Number.isSafeInteger(n) || n < 1 || n > VERSION_CODE_MAX)
		return `Version code must be between 1 and ${VERSION_CODE_MAX}`;
	return "";
}

export function validateConfig(config) {
	const errors = {
		appName: validateAppName(config?.appName),
		packageId: validatePackageId(config?.packageId),
		versionName: validateVersionName(config?.versionName),
		versionCode: validateVersionCode(config?.versionCode),
		buildFolder: config?.buildFolder?.url ? "" : "Pick a build folder",
	};
	const valid = Object.values(errors).every((msg) => !msg);
	return {
		valid,
		errors,
		config: valid
			? {
					appName: String(config.appName).trim(),
					packageId: String(config.packageId).trim(),
					versionName: String(config.versionName).trim(),
					versionCode: Number(String(config.versionCode).trim()),
					buildFolder: {
						url: config.buildFolder.url,
						name: config.buildFolder.name || config.buildFolder.url,
					},
					repo: normalizeRepo(config.repo),
				}
			: null,
	};
}

export function loadConfig() {
	try {
		if (typeof localStorage === "undefined") return { ...DEFAULT_CONFIG };
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return { ...DEFAULT_CONFIG };
		const stored = JSON.parse(raw);
		return {
			...DEFAULT_CONFIG,
			...stored,
			buildFolder:
				stored?.buildFolder?.url != null
					? {
							url: String(stored.buildFolder.url),
							name: String(stored.buildFolder.name || stored.buildFolder.url),
						}
					: null,
			repo: normalizeRepo(stored?.repo),
		};
	} catch {
		return { ...DEFAULT_CONFIG };
	}
}

export function saveConfig(config) {
	if (typeof localStorage === "undefined") return;
	localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}
