export const GITHUB_API = "https://api.github.com";
export const GITHUB_API_VERSION = "2026-03-10";

export class GitHubError extends Error {
	constructor(status, message, details = null) {
		super(message);
		this.name = "GitHubError";
		this.status = status;
		this.details = details;
	}
}

export function validatePat(value) {
	const v = String(value ?? "").trim();
	if (!v) return "Personal access token is required";
	if (/\s/.test(v)) return "Token must not contain spaces";
	if (v.length < 20) return "That token looks too short";
	return "";
}

export function validateRepoName(value) {
	const v = String(value ?? "").trim();
	if (!v) return "Repository name is required";
	if (v.length > 100) return "Repository name must be 100 characters or fewer";
	if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v))
		return "Use letters, numbers, dots, hyphens or underscores (must start with a letter or number)";
	if (v === "." || v === ".." || v.includes("..")) return "Repository name cannot contain '..'";
	return "";
}

function apiMessage(data) {
	if (!data || typeof data !== "object") return "";
	const parts = [];
	if (typeof data.message === "string" && data.message.trim()) {
		parts.push(data.message.trim());
	}
	if (Array.isArray(data.errors)) {
		for (const item of data.errors) {
			if (typeof item === "string") parts.push(item);
			else if (item && typeof item === "object") {
				const text = item.message || item.field || item.code;
				if (typeof text === "string") parts.push(text);
			}
		}
	}
	return parts.join(": ").slice(0, 240);
}

function friendlyError(status, data) {
	const detail = apiMessage(data);
	const suffix = detail ? ` (${detail})` : "";
	if (status === 401) return "GitHub rejected the token (401). Check it is valid and not expired.";
	if (status === 403)
		return `Token lacks permission or the rate limit was reached (403)${suffix}`;
	if (status === 404) return `Not found or token has no access (404)${suffix}`;
	if (status === 422) return `GitHub validation failed (422)${suffix}`;
	if (status === 0) return "Network error: could not reach api.github.com";
	return `GitHub request failed (${status})${suffix}`;
}

export async function githubRequest(
	path,
	{ token, method = "GET", body, fetchImpl = fetch } = {},
) {
	if (!token) throw new GitHubError(401, "Not signed in to GitHub");
	const headers = {
		Accept: "application/vnd.github+json",
		Authorization: `Bearer ${token}`,
		"X-GitHub-Api-Version": GITHUB_API_VERSION,
	};
	const init = { method, headers };
	if (body !== undefined) {
		headers["Content-Type"] = "application/json";
		init.body = JSON.stringify(body);
	}

	let res;
	try {
		res = await fetchImpl(`${GITHUB_API}${path}`, init);
	} catch {
		throw new GitHubError(0, friendlyError(0));
	}

	let text = "";
	try {
		text = await res.text();
	} catch {
		text = "";
	}
	let data = null;
	if (text) {
		try {
			data = JSON.parse(text);
		} catch {
			data = null;
		}
	}

	if (!res.ok) {
		throw new GitHubError(res.status, friendlyError(res.status, data), data);
	}
	return data;
}

export function mapRepo(r) {
	if (!r || typeof r !== "object" || r.private !== true) return null;
	const owner = r.owner?.login;
	const name = r.name;
	if (typeof owner !== "string" || typeof name !== "string" || !owner || !name) {
		return null;
	}
	return {
		owner,
		name,
		fullName: typeof r.full_name === "string" && r.full_name ? r.full_name : `${owner}/${name}`,
		defaultBranch:
			typeof r.default_branch === "string" && r.default_branch ? r.default_branch : "main",
		private: true,
		htmlUrl: typeof r.html_url === "string" ? r.html_url : "",
		updatedAt: typeof r.updated_at === "string" ? r.updated_at : "",
	};
}

export async function verifyToken(token, fetchImpl = fetch) {
	const data = await githubRequest("/user", { token, fetchImpl });
	if (!data || typeof data.login !== "string") {
		throw new GitHubError(0, "Unexpected response from GitHub");
	}
	return {
		login: data.login,
		id: data.id,
		name: typeof data.name === "string" ? data.name : "",
		avatarUrl: typeof data.avatar_url === "string" ? data.avatar_url : "",
	};
}

export async function listPrivateRepos(token, fetchImpl = fetch) {
	const path =
		"/user/repos?visibility=private&affiliation=owner,collaborator,organization_member&sort=updated&per_page=100";
	const data = await githubRequest(path, { token, fetchImpl });
	if (!Array.isArray(data)) {
		throw new GitHubError(0, "Unexpected repository list from GitHub");
	}
	return data.filter((r) => r && r.private === true).map(mapRepo).filter(Boolean);
}

export async function createPrivateRepo(token, name, fetchImpl = fetch) {
	const error = validateRepoName(name);
	if (error) throw new GitHubError(422, error);
	const data = await githubRequest("/user/repos", {
		token,
		method: "POST",
		body: {
			name: String(name).trim(),
			description: "Android app build workspace managed by WebForge",
			private: true,
			auto_init: true,
		},
		fetchImpl,
	});
	const repo = mapRepo(data);
	if (!repo) throw new GitHubError(0, "GitHub did not return a private repository");
	return repo;
}
