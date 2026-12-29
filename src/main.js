import plugin from "../plugin.json";
import {
	loadConfig,
	saveConfig,
	validateConfig,
	validateAppName,
	validatePackageId,
	validateVersionName,
	validateVersionCode,
} from "./config.js";
import {
	verifyToken,
	listPrivateRepos,
	createPrivateRepo,
	validatePat,
	validateRepoName,
} from "./github.js";
import {
	collectBuildFiles,
	uploadFilesToRepo,
	findSensitiveBuildFiles,
} from "./upload.js";
import { WORKFLOW_PATH, buildWorkflowYaml } from "./workflow.js";
import {
	triggerWorkflow,
	getWorkflowRun,
	listWorkflowRuns,
	findRunForCommit,
	findActiveRun,
	isActiveRunStatus,
	getRunJobs,
	collectFailureSummary,
	getReleaseForRun,
	describeRunStatus,
} from "./actions.js";
import {
	loadBuildState,
	saveBuildState,
	getActiveRun,
	saveActiveRun,
	clearActiveRun,
	getLastSuccess,
	saveLastSuccess,
	saveLastRun,
	shouldSkipAsUnchanged,
	computeBuildFingerprint,
} from "./buildState.js";

const STYLE_ID = "webforge-style";
const SECRET_KEY = "github_pat";
const OPEN_COMMAND = "WebForge: Open";
const SIDEBAR_ID = "webforge";
const SIDEBAR_ICON_ID = "webforge-logo";
const TOKEN_DOCS_URL =
	"https://github.com/djkaif/webforge/blob/main/docs/GITHUB_TOKEN.md";
const BUILD_POLL_MS = 5000;
const BUILD_MAX_MS = 30 * 60 * 1000;
const BUILD_DISCOVERY_MS = 2000;
const BUILD_DISCOVERY_ATTEMPTS = 8;

function delay(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatSize(bytes) {
	const value = Number(bytes);
	if (!Number.isFinite(value) || value <= 0) return "";
	if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
	return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

const CSS = `
#webforge-page {
	--wf-primary: #F97316;
	--wf-primary-soft: rgba(249, 115, 22, 0.14);
	--wf-secondary: #C0262B;
	--wf-bg: var(--secondary-color, #1e1e1e);
	--wf-text: var(--primary-text-color, #e8e8e8);
	--wf-muted: var(--secondary-text-color, #9a9a9a);
	--wf-border: var(--border-color, #3a3a3a);
	--wf-input: var(--input-bg, #2a2a2a);
	--wf-ok: #6fcf97;
	--wf-danger: #ff8a8f;
	--wf-warn: #f0b35a;
}
#webforge-page,
#webforge-page * {
	box-sizing: border-box;
}
#webforge-page .webforge-page {
	padding: 14px 14px calc(22px + env(safe-area-inset-bottom, 0px));
	color: var(--wf-text);
	font-size: 14px;
	line-height: 1.45;
	max-width: 680px;
	margin: 0 auto;
	-webkit-tap-highlight-color: transparent;
}
#webforge-page .wf-header {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 16px;
	margin-bottom: 14px;
	border-radius: 16px;
	border: 1px solid rgba(249, 115, 22, 0.28);
	background: linear-gradient(135deg, rgba(249, 115, 22, 0.18), rgba(192, 38, 43, 0.1));
}
#webforge-page .wf-mark {
	flex: 0 0 auto;
	width: 44px;
	height: 44px;
	border-radius: 13px;
	overflow: hidden;
	display: flex;
	align-items: center;
	justify-content: center;
	background: linear-gradient(135deg, var(--wf-primary), var(--wf-secondary));
	box-shadow: 0 4px 12px rgba(192, 38, 43, 0.28);
}
#webforge-page .wf-logo {
	display: block;
	width: 100%;
	height: 100%;
	object-fit: contain;
}
#webforge-page h2 {
	margin: 0;
	font-size: 21px;
	line-height: 1.2;
	letter-spacing: -0.01em;
}
#webforge-page p.wf-sub {
	margin: 3px 0 0;
	color: var(--wf-muted);
	font-size: 12.5px;
	line-height: 1.45;
}
#webforge-page p.wf-sub.wf-spaced {
	margin: 0 0 10px;
}
#webforge-page .wf-card > p.wf-sub:not(.wf-spaced) {
	margin-top: 8px;
}
#webforge-page .wf-folder + .wf-sub {
	margin-top: 8px;
}
#webforge-page .wf-card {
	background: var(--wf-bg);
	border: 1px solid var(--wf-border);
	border-radius: 16px;
	padding: 16px;
	margin-bottom: 12px;
	box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}
#webforge-page .wf-card-head {
	display: flex;
	align-items: center;
	gap: 10px;
	margin-bottom: 12px;
}
#webforge-page .wf-step {
	flex: 0 0 auto;
	width: 24px;
	height: 24px;
	border-radius: 8px;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 12px;
	font-weight: 700;
	color: var(--wf-primary);
	background: var(--wf-primary-soft);
	border: 1px solid rgba(249, 115, 22, 0.25);
}
#webforge-page .wf-card h3 {
	margin: 0;
	font-size: 15px;
	font-weight: 700;
	line-height: 1.3;
	color: var(--wf-text);
}
#webforge-page label {
	display: block;
	margin-bottom: 12px;
}
#webforge-page label > span:first-child {
	display: block;
	margin-bottom: 5px;
	font-size: 12.5px;
	font-weight: 600;
	color: var(--wf-muted);
}
#webforge-page .wf-hint {
	display: block;
	margin-top: 5px;
	font-size: 11.5px;
	line-height: 1.4;
	color: var(--wf-muted);
	opacity: 0.88;
}
#webforge-page input[type="text"],
#webforge-page input[type="number"],
#webforge-page input[type="password"],
#webforge-page select {
	width: 100%;
	min-height: 44px;
	padding: 10px 12px;
	border: 1px solid var(--wf-border);
	border-radius: 10px;
	background: var(--wf-input);
	color: var(--wf-text);
	font-family: inherit;
	font-size: 15px;
	line-height: 1.3;
	outline: none;
	transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
#webforge-page input::placeholder {
	color: var(--wf-muted);
	opacity: 0.72;
}
#webforge-page input:focus,
#webforge-page select:focus {
	border-color: var(--wf-primary);
	box-shadow: 0 0 0 3px rgba(249, 115, 22, 0.18);
}
#webforge-page input.wf-invalid,
#webforge-page select.wf-invalid {
	border-color: var(--wf-danger);
	box-shadow: 0 0 0 3px rgba(255, 138, 143, 0.14);
}
#webforge-page .wf-row {
	display: grid;
	grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
	gap: 10px;
}
#webforge-page .wf-row label {
	margin-bottom: 0;
}
#webforge-page .wf-folder {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto auto;
	align-items: center;
	gap: 8px;
}
#webforge-page .wf-folder-path {
	min-width: 0;
	padding: 10px 12px;
	border: 1px dashed var(--wf-border);
	border-radius: 10px;
	background: var(--wf-input);
	overflow-wrap: anywhere;
	font-size: 12.5px;
	line-height: 1.45;
}
#webforge-page .wf-folder-path.wf-empty {
	color: var(--wf-muted);
	font-style: italic;
}
#webforge-page .wf-folder-path.wf-invalid {
	border-color: var(--wf-danger);
}
#webforge-page .wf-inline {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
}
#webforge-page .wf-inline input {
	flex: 1 1 200px;
	min-width: 0;
}
#webforge-page .wf-inline button {
	flex: 0 0 auto;
}
#webforge-page button {
	min-height: 42px;
	padding: 9px 15px;
	border: 1px solid var(--wf-border);
	border-radius: 10px;
	font-family: inherit;
	font-size: 14px;
	font-weight: 600;
	line-height: 1.2;
	cursor: pointer;
	background: var(--wf-input);
	color: var(--wf-text);
	transition: filter 0.15s ease, transform 0.1s ease, border-color 0.15s ease, background 0.15s ease, color 0.15s ease;
}
#webforge-page button:not(:disabled):active {
	transform: scale(0.98);
}
#webforge-page button:focus-visible {
	outline: 2px solid var(--wf-primary);
	outline-offset: 2px;
}
#webforge-page button.wf-primary {
	border-color: transparent;
	color: #fff;
	background: linear-gradient(135deg, var(--wf-primary), #ea580c);
	box-shadow: 0 2px 8px rgba(249, 115, 22, 0.25);
}
#webforge-page button.wf-primary:not(:disabled):hover {
	filter: brightness(1.06);
}
#webforge-page button.wf-danger {
	border-color: transparent;
	background: var(--wf-secondary);
	color: #fff;
}
#webforge-page button.wf-ghost {
	background: transparent;
	border-color: var(--wf-border);
	color: var(--wf-text);
}
#webforge-page button.wf-ghost:not(:disabled):hover {
	border-color: var(--wf-primary);
	color: var(--wf-primary);
}
#webforge-page button:disabled {
	opacity: 0.5;
	cursor: not-allowed;
}
#webforge-page .wf-actions {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
}
#webforge-page .wf-github-connected .wf-actions {
	margin-bottom: 10px;
}
#webforge-page .wf-github-connected .wf-actions > button {
	flex: 1 1 0;
}
#webforge-page .wf-github-status {
	margin: 8px 0 10px;
	padding: 9px 12px;
	border: 1px solid var(--wf-border);
	border-radius: 10px;
	background: var(--wf-input);
	font-size: 12.5px;
	line-height: 1.45;
	color: var(--wf-muted);
	overflow-wrap: anywhere;
	display: flex;
	align-items: flex-start;
	gap: 8px;
}
#webforge-page .wf-github-status::before {
	content: "";
	flex: 0 0 auto;
	width: 8px;
	height: 8px;
	margin-top: 4px;
	border-radius: 50%;
	background: var(--wf-muted);
}
#webforge-page .wf-github-status.wf-ok {
	color: var(--wf-ok);
	border-color: rgba(111, 207, 151, 0.35);
	background: rgba(111, 207, 151, 0.08);
}
#webforge-page .wf-github-status.wf-ok::before {
	background: var(--wf-ok);
}
#webforge-page .wf-repo-selected {
	margin: 8px 0 0;
	font-size: 12.5px;
	line-height: 1.45;
	color: var(--wf-muted);
	overflow-wrap: anywhere;
}
#webforge-page .wf-repo-selected.wf-ok {
	color: var(--wf-ok);
}
#webforge-page .wf-error {
	display: block;
	margin-top: 5px;
	color: var(--wf-danger);
	font-size: 12px;
	line-height: 1.4;
	overflow-wrap: anywhere;
}
#webforge-page .wf-error:empty {
	display: none;
}
#webforge-page .wf-help-link {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	margin: 0 0 8px;
	font-size: 12.5px;
	font-weight: 600;
	color: var(--wf-primary);
	text-decoration: none;
	overflow-wrap: anywhere;
}
#webforge-page .wf-help-link::after {
	content: "\\2197";
	font-size: 12px;
}
#webforge-page .wf-help-link:hover {
	text-decoration: underline;
}
#webforge-page .wf-help-link:focus-visible {
	outline: 2px solid var(--wf-primary);
	outline-offset: 2px;
	border-radius: 4px;
}
#webforge-page .wf-status {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	font-size: 12px;
	line-height: 1.4;
	text-align: center;
	color: var(--wf-warn);
}
#webforge-page .wf-status::before {
	content: "";
	flex: 0 0 auto;
	width: 7px;
	height: 7px;
	border-radius: 50%;
	background: var(--wf-warn);
}
#webforge-page .wf-status.wf-ok {
	color: var(--wf-ok);
}
#webforge-page .wf-status.wf-ok::before {
	background: var(--wf-ok);
}
#webforge-page .wf-link {
	display: flex;
	flex-direction: column;
	gap: 2px;
	margin-top: 10px;
	padding: 11px 13px;
	border: 1px solid rgba(249, 115, 22, 0.35);
	border-radius: 11px;
	background: var(--wf-primary-soft);
	color: var(--wf-primary);
	font-size: 13.5px;
	font-weight: 700;
	line-height: 1.35;
	text-decoration: none;
	overflow-wrap: anywhere;
}
#webforge-page .wf-link:hover {
	border-color: var(--wf-primary);
}
#webforge-page .wf-link:focus-visible {
	outline: 2px solid var(--wf-primary);
	outline-offset: 2px;
}
#webforge-page .wf-link-title::after {
	content: " \\2197";
	font-weight: 400;
}
#webforge-page .wf-link-url {
	display: block;
	font-size: 11px;
	font-weight: 400;
	color: var(--wf-muted);
	text-decoration: underline;
	overflow-wrap: anywhere;
}
#webforge-page #wf-apk-link {
	border-color: rgba(111, 207, 151, 0.4);
	background: rgba(111, 207, 151, 0.1);
}
#webforge-page #wf-apk-link .wf-link-title {
	color: var(--wf-ok);
}
#webforge-page .wf-build-note {
	margin: 10px 0 0;
	padding: 9px 11px;
	border-radius: 9px;
	border-left: 3px solid var(--wf-primary);
	background: var(--wf-input);
	font-size: 11.5px;
	line-height: 1.5;
	color: var(--wf-muted);
}
#webforge-page .wf-footer {
	position: sticky;
	bottom: 8px;
	z-index: 2;
	display: flex;
	flex-direction: column;
	gap: 8px;
	margin-top: 4px;
	padding: 10px;
	border: 1px solid var(--wf-border);
	border-radius: 14px;
	background: var(--wf-bg);
	box-shadow: 0 4px 16px rgba(0, 0, 0, 0.18);
}
#webforge-page .wf-footer button {
	width: 100%;
}
#webforge-page [hidden] {
	display: none !important;
}
@media (max-width: 420px) {
	#webforge-page .wf-row {
		grid-template-columns: minmax(0, 1fr);
	}
	#webforge-page .wf-folder {
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
	}
	#webforge-page .wf-folder-path {
		grid-column: 1 / -1;
	}
}
@media (max-width: 340px) {
	#webforge-page .wf-inline {
		flex-direction: column;
		align-items: stretch;
	}
	#webforge-page .wf-inline button {
		width: 100%;
	}
}
`;

function ensureStyle() {
	let style = document.getElementById(STYLE_ID);
	if (!style) {
		style = document.createElement("style");
		style.id = STYLE_ID;
		document.head.appendChild(style);
	}
	style.textContent = CSS;
}

class WebForge {
	baseUrl = "";
	$page = null;
	els = {};
	config = loadConfig();
	savedConfig = null;
	ctx = null;
	token = "";
	tokenSource = "memory";
	githubUser = null;
	repos = [];
	uploading = false;
	triggeringBuild = false;
	buildDiscovery = false;
	monitoring = false;
	checkingBuildState = false;
	buildState = loadBuildState();
	activeRun = null;
	monitorToken = 0;
	monitorTimer = null;
	monitorStartedAt = 0;
	stateRequestSeq = 0;

	async init($page, _cacheFile, _cacheFileUrl, ctx = null) {
		this.stopBuildMonitor();
		this.triggeringBuild = false;
		this.uploading = false;
		this.buildDiscovery = false;
		this.monitoring = false;
		this.checkingBuildState = false;
		this.buildState = loadBuildState();
		this.activeRun = null;
		this.$page = $page;
		this.ctx = ctx || null;
		this.token = "";
		this.tokenSource = "memory";
		this.githubUser = null;
		this.repos = [];
		$page.id = "webforge-page";
		if (typeof $page.settitle === "function") $page.settitle("WebForge");
		ensureStyle();
		this.config = loadConfig();
		const pageBody = $page.body || $page;
		pageBody.innerHTML = "";
		pageBody.append(this.render());
		this.fillForm();
		this.bindEvents();
		this.savedConfig = JSON.stringify(this.formState());
		this.updateSavedStatus();
		this.renderGithubStatus();
		this.restoreSession();
	}

	async destroy() {
		this.stopBuildMonitor();
		this.$page = null;
		this.els = {};
		this.ctx = null;
		this.token = "";
		this.githubUser = null;
		this.repos = [];
		this.uploading = false;
		this.triggeringBuild = false;
		this.buildDiscovery = false;
		this.monitoring = false;
		this.checkingBuildState = false;
		this.activeRun = null;
	}

	toast(message, duration = 2000) {
		const toast =
			typeof acode !== "undefined" && typeof acode.require === "function"
				? acode.require("toast")
				: null;
		if (typeof toast === "function") toast(message, duration);
	}

	el(tagName, attrs = {}, children = []) {
		const el = document.createElement(tagName);
		for (const [key, value] of Object.entries(attrs)) {
			if (key === "className") el.className = value;
			else if (key === "text") el.textContent = value;
			else if (key.startsWith("on") && typeof value === "function") {
				el.addEventListener(key.slice(2).toLowerCase(), value);
			} else if (value === true) el.setAttribute(key, "");
			else if (value !== false && value != null) el.setAttribute(key, String(value));
		}
		for (const child of Array.isArray(children) ? children : [children]) {
			if (child == null) continue;
			el.append(child);
		}
		return el;
	}

	field(labelText, input, errorId, hintText = "") {
		const children = [
			this.el("span", { text: labelText }),
			input,
		];
		if (hintText) {
			children.push(this.el("span", { className: "wf-hint", text: hintText }));
		}
		children.push(
			this.el("span", { className: "wf-error", id: errorId, role: "alert" }),
		);
		return this.el("label", {}, children);
	}

	card(step, title, children) {
		return this.el("section", { className: "wf-card" }, [
			this.el("div", { className: "wf-card-head" }, [
				this.el("span", {
					className: "wf-step",
					text: String(step),
					"aria-hidden": "true",
				}),
				this.el("h3", { text: title }),
			]),
			...children,
		]);
	}

	render() {
		const appName = this.el("input", {
			id: "wf-app-name",
			type: "text",
			maxlength: "50",
			placeholder: "My App",
			autocomplete: "off",
			spellcheck: "false",
		});
		const packageId = this.el("input", {
			id: "wf-package-id",
			type: "text",
			placeholder: "com.example.myapp",
			autocomplete: "off",
			spellcheck: "false",
			autocapitalize: "none",
		});
		const versionName = this.el("input", {
			id: "wf-version-name",
			type: "text",
			placeholder: "1.0.0",
			autocomplete: "off",
			spellcheck: "false",
		});
		const versionCode = this.el("input", {
			id: "wf-version-code",
			type: "number",
			min: "1",
			max: "2100000000",
			step: "1",
			inputmode: "numeric",
		});

		const pickBtn = this.el("button", {
			id: "wf-pick-folder",
			type: "button",
			className: "wf-primary",
			text: "Choose folder",
		});
		const clearBtn = this.el("button", {
			id: "wf-clear-folder",
			type: "button",
			className: "wf-ghost",
			text: "Clear",
		});
		const folderPath = this.el("div", {
			id: "wf-folder-path",
			className: "wf-folder-path wf-empty",
			text: "No build folder selected",
		});
		const folderError = this.el("span", {
			id: "wf-folder-error",
			className: "wf-error",
			role: "alert",
		});

		const tokenHelp = this.el("a", {
			id: "wf-token-help",
			className: "wf-help-link",
			href: TOKEN_DOCS_URL,
			text: "How to get a token",
		});
		const patInput = this.el("input", {
			id: "wf-pat",
			type: "password",
			placeholder: "Paste your GitHub token",
			autocomplete: "off",
			autocapitalize: "none",
			spellcheck: "false",
		});
		const connectBtn = this.el("button", {
			id: "wf-connect",
			type: "button",
			className: "wf-primary",
			text: "Connect",
		});
		const patRow = this.el("div", { className: "wf-inline" }, [
			patInput,
			connectBtn,
		]);
		const patError = this.el("span", {
			id: "wf-pat-error",
			className: "wf-error",
			role: "alert",
		});
		const githubStatus = this.el("div", {
			id: "wf-github-status",
			className: "wf-github-status",
			role: "status",
			"aria-live": "polite",
			text: "Not connected",
		});
		const disconnectBtn = this.el("button", {
			id: "wf-disconnect",
			type: "button",
			className: "wf-ghost",
			text: "Disconnect",
		});
		const refreshBtn = this.el("button", {
			id: "wf-refresh-repos",
			type: "button",
			className: "wf-ghost",
			text: "Refresh repos",
		});
		const repoSelect = this.el("select", { id: "wf-repo-select" });
		const repoError = this.el("span", {
			id: "wf-repo-error",
			className: "wf-error",
			role: "alert",
		});
		const repoSelected = this.el("p", {
			id: "wf-repo-selected",
			className: "wf-repo-selected",
			role: "status",
			"aria-live": "polite",
			text: "No repository selected",
		});
		const newRepoInput = this.el("input", {
			id: "wf-new-repo",
			type: "text",
			placeholder: "new-private-repo",
			maxlength: "100",
			autocomplete: "off",
			spellcheck: "false",
			autocapitalize: "none",
		});
		const createRepoBtn = this.el("button", {
			id: "wf-create-repo",
			type: "button",
			className: "wf-primary",
			text: "Create private repo",
		});
		const connectedSection = this.el(
			"div",
			{ id: "wf-github-connected", className: "wf-github-connected", hidden: true },
			[
				this.el("div", { className: "wf-actions" }, [disconnectBtn, refreshBtn]),
				this.el("label", {}, [
					this.el("span", { text: "Private repository" }),
					repoSelect,
				]),
				repoError,
				repoSelected,
				this.el("p", {
					className: "wf-sub wf-spaced",
					text: "Or create a new private repository",
				}),
				this.el("div", { className: "wf-inline" }, [newRepoInput, createRepoBtn]),
			],
		);

		const uploadBtn = this.el("button", {
			id: "wf-upload",
			type: "button",
			className: "wf-primary",
			text: "Upload build files",
		});
		const uploadStatus = this.el("div", {
			id: "wf-upload-status",
			className: "wf-github-status",
			role: "status",
			"aria-live": "polite",
			text: "No build uploaded yet",
		});
		const uploadError = this.el("span", {
			id: "wf-upload-error",
			className: "wf-error",
			role: "alert",
		});

		const triggerBtn = this.el("button", {
			id: "wf-trigger-build",
			type: "button",
			className: "wf-primary",
			text: "Trigger build",
		});
		const buildStatus = this.el("div", {
			id: "wf-build-status",
			className: "wf-github-status",
			role: "status",
			"aria-live": "polite",
			text: "No build started yet",
		});
		const buildError = this.el("span", {
			id: "wf-build-error",
			className: "wf-error",
			role: "alert",
		});
		const runLink = this.el("a", {
			id: "wf-run-link",
			className: "wf-link",
			hidden: true,
		});
		const apkLink = this.el("a", {
			id: "wf-apk-link",
			className: "wf-link",
			hidden: true,
		});

		const saveBtn = this.el("button", {
			id: "wf-save",
			type: "button",
			className: "wf-primary",
			text: "Validate & save",
		});
		const status = this.el("span", {
			id: "wf-status",
			className: "wf-status",
			role: "status",
			"aria-live": "polite",
		});

		this.els = {
			appName,
			packageId,
			versionName,
			versionCode,
			pickBtn,
			clearBtn,
			folderPath,
			folderError,
			tokenHelp,
			patInput,
			connectBtn,
			patRow,
			patError,
			githubStatus,
			disconnectBtn,
			refreshBtn,
			repoSelect,
			repoError,
			repoSelected,
			newRepoInput,
			createRepoBtn,
			connectedSection,
			uploadBtn,
			uploadStatus,
			uploadError,
			triggerBtn,
			buildStatus,
			buildError,
			runLink,
			apkLink,
			saveBtn,
			status,
		};

		return this.el("div", { className: "webforge-page" }, [
			this.el("div", { className: "wf-header" }, [
				this.el("div", { className: "wf-mark", "aria-hidden": "true" }, [
					this.el("img", {
						className: "wf-logo",
						src: `${this.baseUrl || ""}icon.png`,
						alt: "",
					}),
				]),
				this.el("div", {}, [
					this.el("h2", { text: "WebForge" }),
					this.el("p", {
						className: "wf-sub",
						text: "Turn a static web build into an Android APK",
					}),
				]),
			]),
			this.card(1, "App configuration", [
				this.field(
					"App name",
					appName,
					"wf-app-name-error",
					"Shown under the app icon on Android.",
				),
				this.field(
					"Package ID (applicationId)",
					packageId,
					"wf-package-id-error",
					"Unique reverse-domain ID, e.g. com.example.myapp.",
				),
				this.el("div", { className: "wf-row" }, [
					this.field(
						"Version name",
						versionName,
						"wf-version-name-error",
						"Visible version, e.g. 1.0.0.",
					),
					this.field(
						"Version code",
						versionCode,
						"wf-version-code-error",
						"Increase for each release.",
					),
				]),
			]),
			this.card(2, "Build folder", [
				this.el("div", { className: "wf-folder" }, [
					folderPath,
					pickBtn,
					clearBtn,
				]),
				folderError,
				this.el("p", {
					className: "wf-sub",
					text: "Pick the static build output folder (for example dist, build or out).",
				}),
			]),
			this.card(3, "GitHub private repository", [
				this.el("p", {
					className: "wf-sub wf-spaced",
					text: "Paste your GitHub token",
				}),
				tokenHelp,
				patRow,
				patError,
				githubStatus,
				connectedSection,
			]),
			this.card(4, "Upload build files", [
				this.el("p", {
					className: "wf-sub wf-spaced",
					text: "Uploads the selected build folder and the GitHub Actions workflow (.github/workflows/webforge-build.yml) as one commit. Other repo files are kept, stale files from earlier WebForge uploads are removed, and the push starts the APK build.",
				}),
				this.el("div", { className: "wf-actions" }, [uploadBtn]),
				uploadStatus,
				uploadError,
			]),
			this.card(5, "Android build", [
				this.el("p", {
					className: "wf-sub wf-spaced",
					text: "Uploading build files starts a GitHub Actions build on push. Use Trigger build to run the workflow again. Status, failed steps and the APK link appear here.",
				}),
				this.el("div", { className: "wf-actions" }, [triggerBtn]),
				buildStatus,
				buildError,
				runLink,
				apkLink,
				this.el("p", {
					className: "wf-build-note",
					text: "The APK link opens the private GitHub Release in your browser. Sign in to GitHub if prompted.",
				}),
			]),
			this.el("div", { className: "wf-footer" }, [saveBtn, status]),
		]);
	}

	fillForm() {
		const { appName, packageId, versionName, versionCode } = this.els;
		appName.value = this.config.appName || "";
		packageId.value = this.config.packageId || "";
		versionName.value = this.config.versionName || "";
		versionCode.value =
			this.config.versionCode != null ? String(this.config.versionCode) : "";
		this.renderFolder();
	}

	renderFolder() {
		const { folderPath } = this.els;
		const folder = this.config.buildFolder;
		if (folder?.url) {
			folderPath.textContent = `${folder.name}\n${folder.url}`;
			folderPath.classList.remove("wf-empty");
			folderPath.style.whiteSpace = "pre-wrap";
		} else {
			folderPath.textContent = "No build folder selected";
			folderPath.classList.add("wf-empty");
			folderPath.style.whiteSpace = "";
		}
		folderPath.classList.remove("wf-invalid");
		this.els.folderError.textContent = "";
	}

	readForm() {
		return {
			appName: this.els.appName.value,
			packageId: this.els.packageId.value,
			versionName: this.els.versionName.value,
			versionCode: this.els.versionCode.value,
			buildFolder: this.config.buildFolder,
			repo: this.config.repo ?? null,
		};
	}

	formState() {
		const { repo: _repo, ...rest } = this.readForm();
		return rest;
	}

	markValid(errorId, message) {
		const errorEl = document.getElementById(errorId);
		if (errorEl) errorEl.textContent = message;
		const input = errorEl?.parentElement?.querySelector("input, select");
		if (input && input.classList) input.classList.toggle("wf-invalid", Boolean(message));
	}

	validateField(fieldName) {
		const value = this.readForm();
		const errors = {
			appName: validateAppName(value.appName),
			packageId: validatePackageId(value.packageId),
			versionName: validateVersionName(value.versionName),
			versionCode: validateVersionCode(value.versionCode),
			buildFolder: value.buildFolder?.url ? "" : "Pick a build folder",
		};
		this.markValid(`wf-${fieldName.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}-error`, errors[fieldName]);
		return errors[fieldName];
	}

	validateAll(showErrors = true) {
		const result = validateConfig(this.readForm());
		if (showErrors) {
			this.markValid("wf-app-name-error", result.errors.appName);
			this.markValid("wf-package-id-error", result.errors.packageId);
			this.markValid("wf-version-name-error", result.errors.versionName);
			this.markValid("wf-version-code-error", result.errors.versionCode);
			this.els.folderError.textContent = result.errors.buildFolder;
			this.els.folderPath.classList.toggle("wf-invalid", Boolean(result.errors.buildFolder));
		}
		return result;
	}

	updateSavedStatus() {
		const dirty = JSON.stringify(this.formState()) !== this.savedConfig;
		if (!this.els.status) return;
		if (dirty) {
			this.els.status.textContent = "Unsaved changes";
			this.els.status.classList.remove("wf-ok");
		} else {
			this.els.status.textContent = "Configuration saved";
			this.els.status.classList.add("wf-ok");
		}
	}

	async pickFolder() {
		const { pickBtn } = this.els;
		pickBtn.disabled = true;
		try {
			const fileBrowser =
				typeof acode !== "undefined" && typeof acode.require === "function"
					? acode.require("filebrowser")
					: null;
			const browser = fileBrowser || (typeof acode !== "undefined" ? acode.fileBrowser : null);
			if (typeof browser !== "function") {
				throw new Error("File browser is not available");
			}
			const selected = await browser("folder", "Select static build folder");
			if (!selected) return;
			if (selected.type !== "folder") {
				this.els.folderError.textContent = "Select a folder, not a file";
				return;
			}
			const url = selected.url;
			if (!url) {
				this.els.folderError.textContent = "Could not read the selected folder path";
				return;
			}
			if (typeof acode !== "undefined" && typeof acode.fsOperation === "function") {
				try {
					const stat = await acode.fsOperation(url).stat();
					if (!stat || stat.isDirectory === false) {
						this.els.folderError.textContent = "Selected path is not a readable folder";
						return;
					}
				} catch (err) {
					this.els.folderError.textContent =
						"Could not access that folder: " + (err?.message || "unknown error");
					return;
				}
			}
			this.config.buildFolder = { url, name: selected.name || url };
			this.renderFolder();
			this.updateSavedStatus();
		} catch (err) {
			this.els.folderError.textContent = "Folder picker failed: " + (err?.message || "unknown error");
		} finally {
			pickBtn.disabled = false;
		}
	}

	hasSecureStorage() {
		return Boolean(
			this.ctx &&
				typeof this.ctx.getSecret === "function" &&
				typeof this.ctx.setSecret === "function",
		);
	}

	renderGithubStatus() {
		const { githubStatus, patRow, connectedSection, patInput, connectBtn } = this.els;
		if (!githubStatus) return;
		if (this.token && this.githubUser) {
			const storage =
				this.tokenSource === "secure"
					? "token saved in Acode secure storage"
					: "token kept in memory only until Acode closes";
			githubStatus.textContent = `Connected as @${this.githubUser.login} · ${storage}`;
			githubStatus.classList.add("wf-ok");
			patRow.hidden = true;
			connectedSection.hidden = false;
		} else {
			githubStatus.textContent = this.hasSecureStorage()
				? "Not connected"
				: "Not connected · secure secret storage unavailable, token will be kept in memory only";
			githubStatus.classList.remove("wf-ok");
			patRow.hidden = false;
			connectedSection.hidden = true;
			connectBtn.textContent = "Connect";
			patInput.placeholder = "Paste your GitHub token";
		}
	}

	async readStoredToken() {
		if (!this.ctx || typeof this.ctx.getSecret !== "function") return "";
		try {
			const value = await this.ctx.getSecret(SECRET_KEY, "");
			return typeof value === "string" ? value : "";
		} catch {
			return "";
		}
	}

	async storeToken(token) {
		if (this.hasSecureStorage() && typeof this.ctx.setSecret === "function") {
			try {
				await this.ctx.setSecret(SECRET_KEY, token);
				this.tokenSource = "secure";
				return;
			} catch {
				this.tokenSource = "memory";
				return;
			}
		}
		this.tokenSource = "memory";
	}

	async clearStoredToken() {
		if (this.ctx && typeof this.ctx.deleteSecret === "function") {
			try {
				await this.ctx.deleteSecret(SECRET_KEY);
			} catch {
				// ignore storage errors
			}
		}
	}

	async expireSession(message) {
		await this.clearStoredToken();
		this.stopBuildMonitor();
		this.token = "";
		this.tokenSource = "memory";
		this.githubUser = null;
		this.repos = [];
		if (!this.$page) return;
		this.resetBuildPanel();
		this.els.repoSelect.innerHTML = "";
		this.els.repoError.textContent = "";
		this.renderGithubStatus();
		this.els.patError.textContent = message || "";
		this.renderRepoSelected();
	}

	async restoreSession() {
		if (!this.ctx || typeof this.ctx.getSecret !== "function") return;
		const token = await this.readStoredToken();
		if (!token || !this.$page) return;
		this.token = token;
		this.tokenSource = "secure";
		try {
			const user = await verifyToken(token);
			if (!this.$page) return;
			this.githubUser = user;
			this.renderGithubStatus();
			await this.loadRepos();
		} catch (err) {
			if (!this.$page) return;
			this.token = "";
			this.tokenSource = "memory";
			this.githubUser = null;
			this.renderGithubStatus();
			if (err?.status === 401) {
				await this.clearStoredToken();
				this.els.patError.textContent =
					"Saved token was rejected by GitHub. Enter a new token.";
			} else {
				this.els.patError.textContent = `Could not verify saved token: ${
					err?.message || "network error"
				}`;
			}
		}
	}

	async connect() {
		if (!this.els.connectBtn || this.els.connectBtn.disabled) return;
		const raw = this.els.patInput.value;
		const msg = validatePat(raw);
		this.els.patError.textContent = msg;
		this.els.patInput.classList.toggle("wf-invalid", Boolean(msg));
		if (msg) return;
		const token = raw.trim();
		this.els.connectBtn.disabled = true;
		this.els.connectBtn.textContent = "Connecting...";
		try {
			const user = await verifyToken(token);
			if (!this.$page) return;
			await this.storeToken(token);
			this.token = token;
			this.githubUser = user;
			this.els.patInput.value = "";
			this.els.patError.textContent = "";
			this.els.patInput.classList.remove("wf-invalid");
			this.renderGithubStatus();
			await this.loadRepos();
			if (this.$page) this.toast(`Connected as @${user.login}`, 2000);
		} catch (err) {
			if (!this.$page) return;
			this.els.patError.textContent = err?.message || "Connection failed";
			this.els.patInput.classList.add("wf-invalid");
		} finally {
			if (this.els.connectBtn) {
				this.els.connectBtn.disabled = false;
				this.els.connectBtn.textContent = "Connect";
			}
		}
	}

	async disconnect() {
		await this.clearStoredToken();
		this.token = "";
		this.tokenSource = "memory";
		this.githubUser = null;
		this.repos = [];
		this.config.repo = null;
		saveConfig(this.config);
		if (!this.$page) return;
		this.resetBuildPanel();
		this.els.patInput.value = "";
		this.els.patInput.classList.remove("wf-invalid");
		this.els.patError.textContent = "";
		this.els.repoError.textContent = "";
		this.els.repoSelect.innerHTML = "";
		this.els.newRepoInput.value = "";
		this.els.newRepoInput.classList.remove("wf-invalid");
		this.renderGithubStatus();
		this.renderRepoSelected();
		this.updateSavedStatus();
	}

	renderRepoOptions() {
		if (!this.els.repoSelect) return;
		const select = this.els.repoSelect;
		select.innerHTML = "";
		select.append(
			this.el("option", {
				value: "",
				text: this.repos.length
					? "Select a private repository"
					: "No private repositories found",
			}),
		);
		for (const repo of this.repos) {
			select.append(
				this.el("option", {
					value: repo.fullName,
					text: `${repo.fullName} · private`,
				}),
			);
		}
		select.disabled = this.repos.length === 0;
		const current = this.config.repo?.fullName || "";
		select.value = this.repos.some((r) => r.fullName === current) ? current : "";
		select.classList.remove("wf-invalid");
		this.renderRepoSelected();
	}

	renderRepoSelected() {
		if (!this.els.repoSelected) return;
		const repo = this.config.repo;
		if (repo?.fullName) {
			this.els.repoSelected.textContent = `Selected: ${repo.fullName} (private, default branch: ${
				repo.defaultBranch || "main"
			})`;
			this.els.repoSelected.classList.add("wf-ok");
		} else {
			this.els.repoSelected.textContent = "No repository selected";
			this.els.repoSelected.classList.remove("wf-ok");
		}
	}

	async loadRepos() {
		if (!this.token || !this.els.repoError) return;
		this.els.repoError.textContent = "";
		if (this.els.refreshBtn) this.els.refreshBtn.disabled = true;
		try {
			const repos = await listPrivateRepos(this.token);
			if (!this.$page) return;
			this.repos = repos;
			const selected = this.config.repo;
			if (selected) {
				const match = repos.find(
					(r) => r.fullName.toLowerCase() === selected.fullName.toLowerCase(),
				);
				if (match) {
					this.config.repo = match;
					saveConfig(this.config);
				} else {
					this.config.repo = null;
					saveConfig(this.config);
					this.resetBuildPanel();
					this.els.repoError.textContent = `Saved repository ${selected.fullName} was not found among your private repositories. Pick another or create one.`;
				}
			}
			this.renderRepoOptions();
			this.updateSavedStatus();
			if (this.config.repo) {
				await this.refreshBuildState(this.config.repo);
			} else {
				this.syncBuildButtons();
			}
		} catch (err) {
			if (!this.$page) return;
			if (err?.status === 401) {
				await this.expireSession("GitHub rejected the saved token (401). Enter a new token.");
				return;
			}
			this.els.repoError.textContent = err?.message || "Could not load repositories";
			this.renderRepoOptions();
		} finally {
			if (this.els.refreshBtn) this.els.refreshBtn.disabled = false;
		}
	}

	onRepoChange() {
		const select = this.els.repoSelect;
		this.els.repoError.textContent = "";
		this.resetBuildPanel();
		const found = this.repos.find((r) => r.fullName === select.value);
		if (!found || found.private !== true) {
			this.config.repo = null;
			saveConfig(this.config);
			this.renderRepoSelected();
			this.updateSavedStatus();
			return;
		}
		this.config.repo = found;
		saveConfig(this.config);
		this.renderRepoSelected();
		this.updateSavedStatus();
		this.refreshBuildState(this.config.repo);
	}

	async createRepo() {
		if (!this.token || !this.els.createRepoBtn || this.els.createRepoBtn.disabled) return;
		const raw = this.els.newRepoInput.value;
		const msg = validateRepoName(raw);
		this.els.repoError.textContent = msg;
		this.els.newRepoInput.classList.toggle("wf-invalid", Boolean(msg));
		if (msg) return;
		this.els.createRepoBtn.disabled = true;
		this.els.createRepoBtn.textContent = "Creating...";
		try {
			const repo = await createPrivateRepo(this.token, raw);
			if (!this.$page) return;
			this.repos = [
				repo,
				...this.repos.filter(
					(r) => r.fullName.toLowerCase() !== repo.fullName.toLowerCase(),
				),
			];
			this.config.repo = repo;
			saveConfig(this.config);
			this.resetBuildPanel();
			this.els.newRepoInput.value = "";
			this.els.newRepoInput.classList.remove("wf-invalid");
			this.els.repoError.textContent = "";
			this.renderRepoOptions();
			this.renderRepoSelected();
			this.updateSavedStatus();
			this.refreshBuildState(repo);
			this.toast(`Created ${repo.fullName} (private)`, 2500);
		} catch (err) {
			if (!this.$page) return;
			if (err?.status === 401) {
				await this.expireSession("GitHub rejected the token (401). Enter a new token.");
				return;
			}
			this.els.repoError.textContent = err?.message || "Could not create repository";
			this.els.newRepoInput.classList.add("wf-invalid");
		} finally {
			if (this.els.createRepoBtn) {
				this.els.createRepoBtn.disabled = false;
				this.els.createRepoBtn.textContent = "Create private repo";
			}
		}
	}

	syncBuildButtons() {
		const { uploadBtn, triggerBtn } = this.els;
		const blocked = Boolean(
			this.uploading ||
				this.triggeringBuild ||
				this.buildDiscovery ||
				this.monitoring ||
				this.checkingBuildState ||
				this.activeRun,
		);
		if (uploadBtn) uploadBtn.disabled = blocked;
		if (triggerBtn) triggerBtn.disabled = blocked;
	}

	async fetchActiveRun(repo) {
		let runs;
		try {
			runs = await listWorkflowRuns({
				token: this.token,
				repo,
				perPage: 30,
			});
		} catch (err) {
			if (err?.status === 404) return null;
			throw err;
		}
		return findActiveRun(runs);
	}

	handleActiveRunFound(repo, run, existingRecord = null) {
		const previous = existingRecord || getActiveRun(this.buildState, repo);
		const sameRun =
			previous &&
			(!previous.runId ||
				Number(previous.runId) === Number(run.id));
		const record = {
			runId: run.id,
			htmlUrl: run.htmlUrl || previous?.htmlUrl || "",
			status: run.status || previous?.status || "",
			fingerprint: sameRun ? previous.fingerprint || null : null,
			source: previous?.source || "observed",
			commitSha: previous?.commitSha || "",
			startedAt: previous?.startedAt || Date.now(),
		};
		saveActiveRun(this.buildState, repo, record);
		this.activeRun = record;
		this.buildDiscovery = false;
		this.checkingBuildState = false;
		if (this.els.uploadStatus) {
			this.els.uploadStatus.textContent = `Build already in progress (${describeRunStatus(run)}). Wait for it to finish before uploading again.`;
			this.els.uploadStatus.classList.remove("wf-ok");
		}
		this.syncBuildButtons();
		const token = this.beginMonitorSession();
		this.monitorRun(token, repo, run, record.fingerprint);
	}

	async refreshBuildState(repo = this.config.repo) {
		if (!this.token || !this.githubUser || !repo?.owner || !repo?.name) return;
		if (!this.$page || !this.els.buildStatus) return;
		const seq = ++this.stateRequestSeq;
		const repoKey = `${repo.owner}/${repo.name}`.toLowerCase();
		this.checkingBuildState = true;
		this.syncBuildButtons();
		try {
			const active = await this.fetchActiveRun(repo);
			if (
				!this.$page ||
				seq !== this.stateRequestSeq ||
				`${this.config.repo?.owner}/${this.config.repo?.name}`.toLowerCase() !== repoKey
			) {
				return;
			}
			if (active) {
				this.handleActiveRunFound(repo, active);
				return;
			}
			const stored = getActiveRun(this.buildState, repo);
			if (stored?.runId) {
				let run = null;
				try {
					run = await getWorkflowRun({
						token: this.token,
						repo,
						runId: stored.runId,
					});
				} catch (err) {
					if (err?.status === 401) throw err;
					if (err?.status !== 404) {
						this.checkingBuildState = false;
						this.activeRun = stored;
						this.setBuildStatus(
							`Build status unavailable (${describeRunStatus(stored)})`,
							{ error: err?.message || "Could not check the running build" },
						);
						this.syncBuildButtons();
						return;
					}
				}
				if (
					!this.$page ||
					seq !== this.stateRequestSeq ||
					`${this.config.repo?.owner}/${this.config.repo?.name}`.toLowerCase() !== repoKey
				) {
					return;
				}
				if (run && isActiveRunStatus(run.status)) {
					this.handleActiveRunFound(repo, run, stored);
					return;
				}
				clearActiveRun(this.buildState, repo);
				this.activeRun = null;
				this.checkingBuildState = false;
				if (run) {
					this.monitoring = true;
					this.syncBuildButtons();
					const token = this.beginMonitorSession();
					await this.finishBuildRun(token, repo, run, stored.fingerprint || null);
					return;
				}
				this.monitoring = false;
				this.syncBuildButtons();
				return;
			}
			clearActiveRun(this.buildState, repo);
			this.activeRun = null;
			this.checkingBuildState = false;
			this.monitoring = false;
			this.setBuildStatus("No build running");
			this.setLink(this.els.runLink, "", "");
			this.setLink(this.els.apkLink, "", "");
			this.syncBuildButtons();
		} catch (err) {
			if (!this.$page || seq !== this.stateRequestSeq) return;
			if (err?.status === 401) {
				await this.expireSession("GitHub rejected the token (401). Enter a new token.");
				return;
			}
			this.checkingBuildState = false;
			this.setBuildStatus("Could not check GitHub build status", {
				error: err?.message || "GitHub Actions request failed",
			});
			this.syncBuildButtons();
		}
	}

	async computeFingerprint(files, config, workflowYaml) {
		const contentFiles = files.filter((file) => file.path !== WORKFLOW_PATH);
		const readFile = async (url) => {
			if (typeof acode === "undefined" || typeof acode.fsOperation !== "function") {
				throw new Error("Filesystem is not available");
			}
			return acode.fsOperation(url).readFile();
		};
		return computeBuildFingerprint({
			files: contentFiles,
			config,
			workflowYaml,
			readFile,
		});
	}

	showNoChanges(repo) {
		const success = getLastSuccess(this.buildState, repo);
		const message = "No changes since the last successful build";
		if (this.els.uploadStatus) {
			this.els.uploadStatus.textContent = `No changes — matches the last successful build`;
			this.els.uploadStatus.classList.add("wf-ok");
		}
		if (this.els.uploadError) this.els.uploadError.textContent = "";
		this.setBuildStatus(message, { ok: true });
		this.setLink(this.els.runLink, "", "");
		if (success?.apkUrl) {
			const meta = success.apkName || "APK";
			this.setLink(
				this.els.apkLink,
				success.apkUrl,
				`${meta}: ${success.apkUrl}`,
			);
		}
	}

	async uploadBuildFiles() {
		if (
			this.uploading ||
			this.triggeringBuild ||
			this.buildDiscovery ||
			this.monitoring ||
			this.activeRun
		) {
			return;
		}
		const { uploadBtn, uploadError, uploadStatus } = this.els;
		if (!uploadBtn) return;
		const fail = (message) => {
			if (!this.els.uploadError) return;
			uploadError.textContent = message;
			uploadStatus.textContent = "Upload failed";
			uploadStatus.classList.remove("wf-ok");
		};
		uploadError.textContent = "";
		if (!this.token || !this.githubUser) {
			fail("Connect GitHub before uploading");
			return;
		}
		const repo = this.config.repo;
		if (!repo?.owner || !repo?.name) {
			fail("Select or create a private repository first");
			return;
		}
		if (repo.private !== true) {
			fail("Only private repositories are supported");
			return;
		}
		const folder = this.config.buildFolder;
		if (!folder?.url) {
			fail("Pick a build folder first");
			return;
		}
		const validation = this.validateAll(true);
		if (!validation.valid) {
			fail("Fix the highlighted app configuration fields before uploading");
			return;
		}
		const uploadConfig = validation.config;
		this.uploading = true;
		this.syncBuildButtons();
		uploadBtn.textContent = "Uploading...";
		uploadStatus.textContent = "Checking for running builds...";
		uploadStatus.classList.remove("wf-ok");
		try {
			const active = await this.fetchActiveRun(repo);
			if (!this.$page) return;
			if (active) {
				this.handleActiveRunFound(repo, active);
				return;
			}
			if (typeof acode === "undefined" || typeof acode.fsOperation !== "function") {
				throw new Error("Filesystem is not available");
			}
			uploadStatus.textContent = "Collecting build files...";
			const stat = await acode.fsOperation(folder.url).stat();
			if (!stat || stat.isDirectory === false) {
				throw new Error("Build folder is not a readable directory");
			}
			const files = await collectBuildFiles(
				(url) => acode.fsOperation(url),
				folder.url,
			);
			if (files.length === 0) throw new Error("Build folder is empty");
			const sensitiveFiles = findSensitiveBuildFiles(files);
			if (sensitiveFiles.length) {
				const preview =
					sensitiveFiles.slice(0, 5).join(", ") +
					(sensitiveFiles.length > 5
						? `, +${sensitiveFiles.length - 5} more`
						: "");
				const warning = `Warning: the build folder contains sensitive files (${preview}). Uploading will add them to the repository and APK.`;
				uploadError.textContent = warning;
				const proceed =
					typeof window !== "undefined" &&
					typeof window.confirm === "function"
						? window.confirm(`${warning}\n\nContinue upload?`)
						: false;
				if (!proceed) {
					uploadStatus.textContent = "Upload cancelled";
					uploadStatus.classList.remove("wf-ok");
					return;
				}
				uploadError.textContent = "";
			}
			const workflowYaml = buildWorkflowYaml(uploadConfig);
			const workflowFile = {
				path: WORKFLOW_PATH,
				content: workflowYaml,
			};
			const uploadFiles = [
				workflowFile,
				...files.filter((file) => file.path !== WORKFLOW_PATH),
			];
			const fingerprint = await this.computeFingerprint(
				files,
				uploadConfig,
				workflowYaml,
			);
			if (!this.$page) return;
			if (shouldSkipAsUnchanged(this.buildState, repo, fingerprint)) {
				this.showNoChanges(repo);
				return;
			}
			uploadStatus.textContent = "Uploading build files...";
			const result = await uploadFilesToRepo({
				token: this.token,
				repo,
				files: uploadFiles,
				readFile: (url) => acode.fsOperation(url).readFile(),
				onProgress: (p) => {
					if (this.els.uploadStatus) {
						this.els.uploadStatus.textContent = p.message || "Uploading...";
					}
				},
				message: `Upload build files and workflow (${uploadFiles.length} files)`,
			});
			if (!this.$page) return;
			const record = {
				runId: null,
				htmlUrl: "",
				status: "queued",
				fingerprint,
				source: "upload",
				commitSha: result.commitSha,
				startedAt: Date.now(),
			};
			saveActiveRun(this.buildState, repo, record);
			this.activeRun = record;
			this.buildDiscovery = true;
			const removedText = result.removedCount
				? ` · removed ${result.removedCount} stale`
				: "";
			uploadStatus.textContent = `Uploaded ${result.fileCount} files (including workflow)${removedText} · ${repo.fullName}@${result.branch} · commit ${result.commitSha.slice(0, 7)}`;
			uploadStatus.classList.add("wf-ok");
			uploadError.textContent = "";
			this.toast(`Uploaded ${result.fileCount} files`, 2500);
			this.watchUploadCommit(repo, result.commitSha, fingerprint);
		} catch (err) {
			if (!this.$page) return;
			if (err?.status === 401) {
				await this.expireSession("GitHub rejected the token (401). Enter a new token.");
				fail("GitHub rejected the token (401). Enter a new token.");
				return;
			}
			fail(err?.message || "Upload failed");
		} finally {
			this.uploading = false;
			if (this.els.uploadBtn) {
				this.els.uploadBtn.textContent = "Upload build files";
			}
			this.syncBuildButtons();
		}
	}

	openExternal(url) {
		const value = String(url ?? "").trim();
		if (!/^https?:\/\//i.test(value)) return;
		if (
			typeof window !== "undefined" &&
			window.system &&
			typeof window.system.openInBrowser === "function"
		) {
			window.system.openInBrowser(value);
			return;
		}
		window.open(value, "_blank", "noopener");
	}

	setLink(linkEl, url, text = "") {
		if (!linkEl) return;
		const value = String(url ?? "").trim();
		if (!/^https?:\/\//i.test(value)) {
			linkEl.hidden = true;
			linkEl.removeAttribute("href");
			linkEl.textContent = "";
			return;
		}
		let title = String(text ?? "").trim();
		let urlText = value;
		const urlIndex = title.lastIndexOf(value);
		if (urlIndex >= 0) {
			urlText = title.slice(urlIndex).trim();
			title = title
				.slice(0, urlIndex)
				.trim()
				.replace(/[:\-–—\s]+$/, "");
		}
		if (!title) title = "Open on GitHub";
		linkEl.href = value;
		linkEl.textContent = "";
		linkEl.append(
			this.el("span", { className: "wf-link-title", text: title }),
			this.el("span", { className: "wf-link-url", text: urlText }),
		);
		linkEl.hidden = false;
	}

	setBuildStatus(text, { ok = false, error = "" } = {}) {
		const { buildStatus, buildError } = this.els;
		if (!buildStatus || !buildError) return;
		buildStatus.textContent = text;
		buildStatus.classList.toggle("wf-ok", Boolean(ok));
		buildError.textContent = error || "";
	}

	stopBuildMonitor() {
		this.monitorToken += 1;
		if (this.monitorTimer) {
			clearTimeout(this.monitorTimer);
			this.monitorTimer = null;
		}
	}

	resetBuildPanel(statusText = "No build started yet") {
		this.stopBuildMonitor();
		this.stateRequestSeq += 1;
		this.monitorStartedAt = 0;
		this.monitoring = false;
		this.buildDiscovery = false;
		this.checkingBuildState = false;
		this.activeRun = null;
		this.setBuildStatus(statusText);
		this.setLink(this.els.runLink, "", "");
		this.setLink(this.els.apkLink, "", "");
		this.syncBuildButtons();
	}

	beginMonitorSession() {
		this.stopBuildMonitor();
		this.monitorStartedAt = Date.now();
		return this.monitorToken;
	}

	isMonitorCurrent(token) {
		return Boolean(this.$page) && token === this.monitorToken;
	}

	clearLocalActiveRun(repo) {
		clearActiveRun(this.buildState, repo);
		this.activeRun = null;
		this.buildDiscovery = false;
		this.monitoring = false;
		this.syncBuildButtons();
	}

	async watchUploadCommit(repo, commitSha, fingerprint = null) {
		const token = this.beginMonitorSession();
		this.buildDiscovery = true;
		this.syncBuildButtons();
		this.setLink(this.els.runLink, "", "");
		this.setLink(this.els.apkLink, "", "");
		this.setBuildStatus("Looking for the GitHub Actions build...");
		try {
			let run = null;
			for (let attempt = 0; attempt < BUILD_DISCOVERY_ATTEMPTS; attempt++) {
				if (!this.isMonitorCurrent(token)) return;
				if (attempt > 0) await delay(BUILD_DISCOVERY_MS);
				if (!this.isMonitorCurrent(token)) return;
				run = await findRunForCommit({
					token: this.token,
					repo,
					commitSha,
					event: "push",
				});
				if (run) break;
			}
			if (!this.isMonitorCurrent(token)) return;
			if (!run) {
				this.clearLocalActiveRun(repo);
				this.setBuildStatus("No GitHub Actions run found for this upload", {
					error:
						"The build did not start automatically. Press Trigger build, or check the Actions tab on GitHub.",
				});
				return;
			}
			this.monitorRun(token, repo, run, fingerprint);
		} catch (err) {
			if (!this.isMonitorCurrent(token)) return;
			if (err?.status === 401) {
				await this.expireSession("GitHub rejected the token (401). Enter a new token.");
				return;
			}
			this.clearLocalActiveRun(repo);
			this.setBuildStatus("Could not find the build run", {
				error: err?.message || "GitHub Actions request failed",
			});
			this.refreshBuildState(repo);
		}
	}

	monitorRun(token, repo, run, fingerprint = null) {
		if (!this.isMonitorCurrent(token)) return;
		this.monitoring = true;
		this.buildDiscovery = false;
		const existing = getActiveRun(this.buildState, repo);
		const record = {
			runId: run.id,
			htmlUrl: run.htmlUrl || existing?.htmlUrl || "",
			status: run.status || existing?.status || "",
			fingerprint: fingerprint ?? existing?.fingerprint ?? null,
			source: existing?.source || "observed",
			commitSha: existing?.commitSha || "",
			startedAt: existing?.startedAt || Date.now(),
		};
		saveActiveRun(this.buildState, repo, record);
		this.activeRun = record;
		this.syncBuildButtons();
		this.monitorStartedAt = Date.now();
		this.setLink(
			this.els.runLink,
			run.htmlUrl,
			run.htmlUrl ? `Build log: ${run.htmlUrl}` : "",
		);
		this.setLink(this.els.apkLink, "", "");
		this.setBuildStatus(describeRunStatus(run));
		this.pollBuildRun(token, repo, run.id, 0);
	}

	async pollBuildRun(token, repo, runId, failures) {
		if (!this.isMonitorCurrent(token)) return;
		if (this.monitorStartedAt && Date.now() - this.monitorStartedAt > BUILD_MAX_MS) {
			this.monitoring = false;
			this.syncBuildButtons();
			this.setBuildStatus("Build is still running on GitHub", {
				error: "Stopped checking after 30 minutes. Open the build log on GitHub.",
			});
			return;
		}
		let run;
		try {
			run = await getWorkflowRun({ token: this.token, repo, runId });
		} catch (err) {
			if (!this.isMonitorCurrent(token)) return;
			if (err?.status === 401) {
				await this.expireSession("GitHub rejected the token (401). Enter a new token.");
				return;
			}
			if (failures < 2) {
				this.setBuildStatus("Could not check build status. Retrying...", {
					error: err?.message || "GitHub Actions request failed",
				});
				this.monitorTimer = setTimeout(
					() => this.pollBuildRun(token, repo, runId, failures + 1),
					BUILD_POLL_MS,
				);
				return;
			}
			this.monitoring = false;
			this.syncBuildButtons();
			this.setBuildStatus("Could not check build status", {
				error: err?.message || "GitHub Actions request failed",
			});
			return;
		}
		if (!this.isMonitorCurrent(token)) return;
		if (run.htmlUrl) {
			this.setLink(this.els.runLink, run.htmlUrl, `Build log: ${run.htmlUrl}`);
		}
		if (run.status === "completed") {
			const record = getActiveRun(this.buildState, repo);
			await this.finishBuildRun(token, repo, run, record?.fingerprint || null);
			return;
		}
		this.setBuildStatus(describeRunStatus(run));
		this.monitorTimer = setTimeout(
			() => this.pollBuildRun(token, repo, runId, 0),
			BUILD_POLL_MS,
		);
	}

	async finishBuildRun(token, repo, run, fingerprint = null) {
		if (!this.isMonitorCurrent(token)) return;
		const updatedAt = new Date().toISOString();
		const finish = () => {
			this.clearLocalActiveRun(repo);
		};
		if (run.conclusion === "success") {
			this.setBuildStatus("Build succeeded. Looking for the APK release...");
			let release = null;
			let lastError = null;
			for (let attempt = 0; attempt < 5; attempt++) {
				if (!this.isMonitorCurrent(token)) return;
				if (attempt > 0) await delay(2000);
				if (!this.isMonitorCurrent(token)) return;
				try {
					release = await getReleaseForRun({
						token: this.token,
						repo,
						run,
					});
					lastError = null;
				} catch (err) {
					if (err?.status === 401) {
						await this.expireSession(
							"GitHub rejected the token (401). Enter a new token.",
						);
						return;
					}
					lastError = err;
					release = null;
				}
				if (release) break;
			}
			if (!this.isMonitorCurrent(token)) return;
			if (release?.apk) {
				saveLastSuccess(this.buildState, repo, {
					fingerprint: fingerprint || null,
					apkUrl: release.apk.downloadUrl,
					apkName: release.apk.name,
					apkSize: release.apk.size,
					releaseTag: release.tag,
					releaseHtmlUrl: release.htmlUrl,
					runId: run.id,
					updatedAt,
				});
				saveLastRun(this.buildState, repo, {
					conclusion: "success",
					fingerprint: fingerprint || null,
					runId: run.id,
					updatedAt,
				});
				finish();
				const size = formatSize(release.apk.size);
				const meta = size
					? `${release.apk.name}, ${size}`
					: release.apk.name;
				this.setLink(
					this.els.apkLink,
					release.apk.downloadUrl,
					`APK (${meta}): ${release.apk.downloadUrl}`,
				);
				this.setBuildStatus(`Build succeeded · release ${release.tag}`, {
					ok: true,
				});
				this.toast("APK build succeeded", 2500);
				return;
			}
			saveLastRun(this.buildState, repo, {
				conclusion: "success",
				fingerprint: fingerprint || null,
				runId: run.id,
				updatedAt,
			});
			finish();
			if (release) {
				this.setLink(
					this.els.apkLink,
					release.htmlUrl,
					`Release ${release.tag} (no APK asset found): ${release.htmlUrl}`,
				);
				this.setBuildStatus("Build succeeded, but no APK asset was found", {
					error: "Open the release on GitHub to check the build output.",
				});
				return;
			}
			this.setBuildStatus(
				"Build succeeded, but the APK release was not found",
				{
					error:
						lastError?.message ||
						"Open the build log on GitHub to find the release.",
				},
			);
			return;
		}
		const conclusion = run.conclusion || "failed";
		const label = conclusion === "failure" ? "failed" : conclusion;
		saveLastRun(this.buildState, repo, {
			conclusion,
			fingerprint: fingerprint || null,
			runId: run.id,
			updatedAt,
		});
		finish();
		this.setBuildStatus(`Build ${label}`);
		let jobs = [];
		try {
			jobs = await getRunJobs({
				token: this.token,
				repo,
				runId: run.id,
			});
		} catch (err) {
			if (err?.status === 401) {
				await this.expireSession("GitHub rejected the token (401). Enter a new token.");
				return;
			}
		}
		if (!this.isMonitorCurrent(token)) return;
		const failed = collectFailureSummary(jobs);
		const shown = failed.slice(0, 3);
		const more = failed.length > shown.length ? ` (+${failed.length - shown.length} more)` : "";
		const detail = failed.length ? `: ${shown.join("; ")}${more}` : "";
		this.setBuildStatus(`Build ${label}`, {
			error: `Build ${label}${detail}. Open the build log on GitHub for full logs.`,
		});
		this.toast(`Build ${label}`, 2500);
	}

	async triggerBuild() {
		if (
			this.triggeringBuild ||
			this.uploading ||
			this.buildDiscovery ||
			this.monitoring ||
			this.activeRun
		) {
			return;
		}
		const { triggerBtn } = this.els;
		const fail = (message) => {
			this.setBuildStatus("Build trigger failed", { error: message });
		};
		if (!this.token || !this.githubUser) {
			fail("Connect GitHub before triggering a build");
			return;
		}
		const repo = this.config.repo;
		if (!repo?.owner || !repo?.name) {
			fail("Select or create a private repository first");
			return;
		}
		if (repo.private !== true) {
			fail("Only private repositories are supported");
			return;
		}
		const branch = repo.defaultBranch || "main";
		this.triggeringBuild = true;
		this.syncBuildButtons();
		if (triggerBtn) {
			triggerBtn.textContent = "Triggering...";
		}
		const token = this.beginMonitorSession();
		this.setLink(this.els.runLink, "", "");
		this.setLink(this.els.apkLink, "", "");
		this.setBuildStatus("Checking for running builds...");
		let activeRecord = null;
		try {
			const active = await this.fetchActiveRun(repo);
			if (!this.isMonitorCurrent(token)) return;
			if (active) {
				this.handleActiveRunFound(repo, active);
				return;
			}
			this.setBuildStatus("Triggering build...");
			let previousMaxId = 0;
			try {
				const recent = await listWorkflowRuns({
					token: this.token,
					repo,
					event: "workflow_dispatch",
					branch,
					perPage: 10,
				});
				for (const item of recent) {
					if (item.id > previousMaxId) previousMaxId = item.id;
				}
			} catch (err) {
				if (err?.status === 401) throw err;
			}
			if (!this.isMonitorCurrent(token)) return;
			const dispatched = await triggerWorkflow({
				token: this.token,
				repo,
				ref: branch,
			});
			if (!this.isMonitorCurrent(token)) return;
			activeRecord = {
				runId: dispatched.runId || null,
				htmlUrl: dispatched.htmlUrl || "",
				status: "queued",
				fingerprint: null,
				source: "trigger",
				commitSha: "",
				startedAt: Date.now(),
			};
			saveActiveRun(this.buildState, repo, activeRecord);
			this.activeRun = activeRecord;
			this.buildDiscovery = true;
			this.syncBuildButtons();
			let run = null;
			if (dispatched.runId) {
				try {
					run = await getWorkflowRun({
						token: this.token,
						repo,
						runId: dispatched.runId,
					});
				} catch (err) {
					if (err?.status === 401) throw err;
				}
			}
			for (let attempt = 0; !run && attempt < BUILD_DISCOVERY_ATTEMPTS; attempt++) {
				if (!this.isMonitorCurrent(token)) return;
				if (attempt > 0) await delay(BUILD_DISCOVERY_MS);
				if (!this.isMonitorCurrent(token)) return;
				const runs = await listWorkflowRuns({
					token: this.token,
					repo,
					event: "workflow_dispatch",
					branch,
					perPage: 10,
				});
				const fresh = runs
					.filter((item) => item.id > previousMaxId)
					.sort((a, b) => b.id - a.id);
				run = fresh[0] || null;
			}
			if (!this.isMonitorCurrent(token)) return;
			if (!run) {
				this.clearLocalActiveRun(repo);
				this.setBuildStatus("Build was triggered, but the run was not found", {
					error:
						"Check the Actions tab on GitHub, or wait and press Trigger build again.",
				});
				return;
			}
			this.monitorRun(token, repo, run, null);
		} catch (err) {
			if (!this.isMonitorCurrent(token)) return;
			if (err?.status === 401) {
				await this.expireSession("GitHub rejected the token (401). Enter a new token.");
				return;
			}
			if (activeRecord) this.clearLocalActiveRun(repo);
			this.setBuildStatus("Build trigger failed", {
				error: err?.message || "Could not trigger the workflow",
			});
		} finally {
			this.triggeringBuild = false;
			if (this.els.triggerBtn) {
				this.els.triggerBtn.textContent = "Trigger build";
			}
			this.syncBuildButtons();
		}
	}

	bindEvents() {
		const {
			appName,
			packageId,
			versionName,
			versionCode,
			pickBtn,
			clearBtn,
			patInput,
			connectBtn,
			disconnectBtn,
			refreshBtn,
			repoSelect,
			newRepoInput,
			createRepoBtn,
			uploadBtn,
			triggerBtn,
			runLink,
			apkLink,
			saveBtn,
		} = this.els;

		const live = [
			[appName, "appName"],
			[packageId, "packageId"],
			[versionName, "versionName"],
			[versionCode, "versionCode"],
		];
		for (const [input, fieldName] of live) {
			input.addEventListener("input", () => {
				if (input.classList.contains("wf-invalid")) this.validateField(fieldName);
				this.updateSavedStatus();
			});
			input.addEventListener("blur", () => this.validateField(fieldName));
		}

		pickBtn.addEventListener("click", () => this.pickFolder());

		clearBtn.addEventListener("click", () => {
			this.config.buildFolder = null;
			this.renderFolder();
			this.updateSavedStatus();
		});

		this.els.tokenHelp.addEventListener("click", (ev) => {
			ev.preventDefault();
			this.openExternal(TOKEN_DOCS_URL);
		});
		patInput.addEventListener("input", () => {
			this.els.patError.textContent = "";
			patInput.classList.remove("wf-invalid");
		});
		patInput.addEventListener("keydown", (ev) => {
			if (ev.key === "Enter") {
				ev.preventDefault();
				this.connect();
			}
		});
		connectBtn.addEventListener("click", () => this.connect());
		disconnectBtn.addEventListener("click", () => this.disconnect());
		refreshBtn.addEventListener("click", () => this.loadRepos());
		repoSelect.addEventListener("change", () => this.onRepoChange());
		createRepoBtn.addEventListener("click", () => this.createRepo());
		newRepoInput.addEventListener("input", () => {
			this.els.repoError.textContent = "";
			newRepoInput.classList.remove("wf-invalid");
		});
		newRepoInput.addEventListener("keydown", (ev) => {
			if (ev.key === "Enter") {
				ev.preventDefault();
				this.createRepo();
			}
		});
		uploadBtn.addEventListener("click", () => this.uploadBuildFiles());
		triggerBtn.addEventListener("click", () => this.triggerBuild());
		runLink.addEventListener("click", (ev) => {
			ev.preventDefault();
			this.openExternal(runLink.getAttribute("href"));
		});
		apkLink.addEventListener("click", (ev) => {
			ev.preventDefault();
			this.openExternal(apkLink.getAttribute("href"));
		});

		saveBtn.addEventListener("click", () => {
			const result = this.validateAll(true);
			if (!result.valid) {
				this.els.status.textContent = "Fix the highlighted fields";
				this.els.status.classList.remove("wf-ok");
				const firstInvalid =
					this.$page?.querySelector?.("input.wf-invalid") ||
					(this.els.folderError.textContent ? this.els.pickBtn : null);
				if (firstInvalid?.focus) firstInvalid.focus();
				return;
			}
			this.config = result.config;
			saveConfig(this.config);
			this.fillForm();
			this.savedConfig = JSON.stringify(this.formState());
			this.updateSavedStatus();
			this.toast("Configuration saved", 2000);
		});
	}
}

if (window.acode) {
	const webforge = new WebForge();
	let sidebarApps = null;
	let sidebarRegistered = false;
	const openWebForge = () => {
		if (!webforge.$page) return false;
		webforge.$page.show();
		return true;
	};

	const registerSidebar = () => {
		const iconUrl = `${webforge.baseUrl}icon.png`;
		try {
			const styleId = "webforge-sidebar-icon-style";
			let style = document.getElementById(styleId);
			if (!style) {
				style = document.createElement("style");
				style.id = styleId;
				document.head.appendChild(style);
			}
			const safeUrl = iconUrl.replace(/["\\]/g, "\\$&");
			style.textContent = `.icon.${SIDEBAR_ICON_ID} { background: url("${safeUrl}") no-repeat center / 24px; --sidebar-icon: original; }`;
		} catch {
			// CSS fallback is best-effort; addIcon below is the documented path.
		}
		try {
			if (typeof acode.addIcon === "function") {
				acode.addIcon(SIDEBAR_ICON_ID, iconUrl, { monochrome: false });
			}
		} catch {
			// Fallback style above still provides the icon.
		}
		try {
			sidebarApps = acode.require("sidebarApps");
		} catch {
			sidebarApps = null;
		}
		if (!sidebarApps || typeof sidebarApps.add !== "function") return;
		try {
			if (typeof sidebarApps.remove === "function") {
				sidebarApps.remove(SIDEBAR_ID);
			}
		} catch {
			// No existing WebForge sidebar item to remove.
		}
		try {
			sidebarApps.add(
				SIDEBAR_ICON_ID,
				SIDEBAR_ID,
				"WebForge",
				() => {},
				false,
				() => {
					openWebForge();
				},
			);
			sidebarRegistered = true;
		} catch {
			sidebarApps = null;
			sidebarRegistered = false;
		}
	};

	acode.addCommand({
		name: OPEN_COMMAND,
		description: "Open the WebForge page",
		exec: openWebForge,
	});

	acode.setPluginInit(plugin.id, async (baseUrl, $page, { cacheFileUrl, cacheFile, ctx }) => {
		webforge.baseUrl = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
		registerSidebar();
		await webforge.init($page, cacheFile, cacheFileUrl, ctx || null);
	});

	acode.setPluginUnmount(plugin.id, () => {
		acode.removeCommand(OPEN_COMMAND);
		if (sidebarRegistered && sidebarApps && typeof sidebarApps.remove === "function") {
			sidebarApps.remove(SIDEBAR_ID);
		}
		sidebarRegistered = false;
		const style = document.getElementById("webforge-sidebar-icon-style");
		if (style) style.remove();
		webforge.destroy();
	});
}
