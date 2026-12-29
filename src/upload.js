import { githubRequest, GitHubError } from "./github.js";

export const MANIFEST_PATH = ".webforge/manifest.json";

function isReservedPath(path) {
	return path === ".webforge" || String(path).startsWith(".webforge/");
}

export function bytesToBase64(input) {
	let bytes;
	if (typeof input === "string") {
		bytes = new TextEncoder().encode(input);
	} else if (input instanceof Uint8Array) {
		bytes = input;
	} else if (input instanceof ArrayBuffer) {
		bytes = new Uint8Array(input);
	} else if (ArrayBuffer.isView(input)) {
		bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
	} else {
		throw new Error("Unsupported file content");
	}
	const chunkSize = 0x8000;
	let binary = "";
	for (let i = 0; i < bytes.length; i += chunkSize) {
		const chunk = bytes.subarray(i, i + chunkSize);
		binary += String.fromCharCode.apply(null, chunk);
	}
	return btoa(binary);
}

export function assertSafeRepoPath(path) {
	const p = String(path ?? "");
	if (!p) throw new Error("Empty file path");
	if (p.startsWith("/") || p.includes("\\")) {
		throw new Error(`Unsafe file path: ${p}`);
	}
	const parts = p.split("/");
	if (parts.some((part) => !part || part === "." || part === "..")) {
		throw new Error(`Unsafe file path: ${p}`);
	}
	if (p.length > 400) throw new Error("File path is too long");
	return p;
}

export function joinRelativePath(base, name) {
	return base ? `${base}/${name}` : name;
}

const SENSITIVE_EXTENSIONS = [".keystore", ".jks", ".p12", ".pfx"];

export function findSensitiveBuildFiles(files) {
	if (!Array.isArray(files)) return [];
	const found = [];
	const seen = new Set();
	for (const file of files) {
		const path = String(file?.path || "");
		if (!path || seen.has(path)) continue;
		const parts = path.split("/");
		const base = parts[parts.length - 1].toLowerCase();
		const isEnv = base === ".env" || base.startsWith(".env.");
		const isKeystore = SENSITIVE_EXTENSIONS.some((ext) => base.endsWith(ext));
		const isNodeModules = parts.some((part) => part === "node_modules");
		if (isEnv || isKeystore || isNodeModules) {
			seen.add(path);
			found.push(path);
		}
	}
	return found;
}

function base64ToUtf8(value) {
	const binary = atob(String(value).replace(/\s+/g, ""));
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return new TextDecoder().decode(bytes);
}

export async function collectBuildFiles(fsOperation, rootUrl) {
	if (typeof fsOperation !== "function") throw new Error("Filesystem is not available");
	const files = [];

	async function walk(folderUrl, relative) {
		const fs = fsOperation(folderUrl);
		const entries = await fs.lsDir();
		if (!Array.isArray(entries)) return;
		const sorted = entries
			.slice()
			.sort((a, b) => String(a?.name || "").localeCompare(String(b?.name || "")));
		for (const entry of sorted) {
			if (!entry || entry.isLink) continue;
			const name = String(entry.name || "");
			if (!name || name === "." || name === "..") continue;
			const rel = joinRelativePath(relative, name);
			if (isReservedPath(rel)) continue;
			if (entry.isDirectory) {
				await walk(entry.url, rel);
			} else if (entry.isFile) {
				files.push({ path: assertSafeRepoPath(rel), url: entry.url, name });
			}
		}
	}

	await walk(rootUrl, "");
	return files;
}

function encodeBranch(branch) {
	const value = String(branch || "main");
	return value
		.split("/")
		.map((part) => encodeURIComponent(part))
		.join("/");
}

async function fetchBranchHead(token, repo, branch, fetchImpl) {
	const enc = encodeBranch(branch);
	try {
		const ref = await githubRequest(
			`/repos/${repo.owner}/${repo.name}/git/ref/heads/${enc}`,
			{ token, fetchImpl },
		);
		const sha = ref?.object?.sha;
		if (typeof sha !== "string" || !sha) {
			throw new GitHubError(0, "GitHub returned an invalid branch reference");
		}
		return sha;
	} catch (err) {
		if (err instanceof GitHubError && (err.status === 404 || err.status === 409)) {
			return null;
		}
		throw err;
	}
}

async function initializeEmptyRepo(token, repo, fetchImpl) {
	const content = bytesToBase64(
		`# ${repo.name}\n\nAndroid app build workspace managed by WebForge.\n`,
	);
	await githubRequest(`/repos/${repo.owner}/${repo.name}/contents/README.md`, {
		token,
		method: "PUT",
		body: {
			message: "Initialize repository for WebForge",
			content,
		},
		fetchImpl,
	});
}

async function readManifestPaths({ token, repo, branch, fetchImpl }) {
	try {
		const data = await githubRequest(
			`/repos/${repo.owner}/${repo.name}/contents/${MANIFEST_PATH}?ref=${encodeURIComponent(branch)}`,
			{ token, fetchImpl },
		);
		if (!data || typeof data.content !== "string" || !data.content) return [];
		const parsed = JSON.parse(base64ToUtf8(data.content));
		if (!Array.isArray(parsed?.files)) return [];
		const seen = new Set();
		const paths = [];
		for (const item of parsed.files) {
			if (typeof item !== "string") continue;
			let safe;
			try {
				safe = assertSafeRepoPath(item);
			} catch {
				continue;
			}
			if (isReservedPath(safe) || seen.has(safe)) continue;
			seen.add(safe);
			paths.push(safe);
		}
		return paths;
	} catch (err) {
		if (err instanceof GitHubError && err.status === 404) return [];
		if (err instanceof SyntaxError) return [];
		throw err;
	}
}

async function listTreeBlobPaths({ token, repo, treeSha, fetchImpl }) {
	const data = await githubRequest(
		`/repos/${repo.owner}/${repo.name}/git/trees/${treeSha}?recursive=1`,
		{ token, fetchImpl },
	);
	const paths = new Set();
	if (!data || !Array.isArray(data.tree)) return paths;
	for (const entry of data.tree) {
		if (entry?.type === "blob" && typeof entry.path === "string") {
			paths.add(entry.path);
		}
	}
	return paths;
}

function serializeManifest(paths) {
	const files = [...new Set(paths)].sort();
	return `${JSON.stringify({ version: 1, files }, null, 2)}\n`;
}

export async function uploadFilesToRepo({
	token,
	repo,
	files,
	readFile,
	fetchImpl = fetch,
	onProgress = () => {},
	message,
}) {
	if (!token) throw new GitHubError(401, "Not signed in to GitHub");
	if (!repo || !repo.owner || !repo.name) throw new GitHubError(422, "No repository selected");
	if (!Array.isArray(files) || files.length === 0) {
		throw new GitHubError(422, "No build files to upload");
	}
	if (typeof readFile !== "function") throw new Error("File reader is not available");

	const branch = repo.defaultBranch || "main";
	const base = `/repos/${repo.owner}/${repo.name}`;
	const total = files.length;
	onProgress({ phase: "prepare", done: 0, total, message: "Checking repository branch" });

	let parentSha = await fetchBranchHead(token, repo, branch, fetchImpl);
	if (!parentSha) {
		onProgress({
			phase: "prepare",
			done: 0,
			total,
			message: "Initializing empty repository",
		});
		await initializeEmptyRepo(token, repo, fetchImpl);
		parentSha = await fetchBranchHead(token, repo, branch, fetchImpl);
		if (!parentSha) {
			throw new GitHubError(
				409,
				`Branch "${branch}" was not found after initializing the repository`,
			);
		}
	}

	const commitData = await githubRequest(`${base}/git/commits/${parentSha}`, {
		token,
		fetchImpl,
	});
	const baseTreeSha = commitData?.tree?.sha;
	if (typeof baseTreeSha !== "string" || !baseTreeSha) {
		throw new GitHubError(0, "GitHub returned an invalid base tree");
	}

	const previousPaths = await readManifestPaths({ token, repo, branch, fetchImpl });

	const entries = [];
	const uploadedPaths = [];
	for (let i = 0; i < files.length; i++) {
		const file = files[i];
		const safePath = assertSafeRepoPath(file.path);
		if (isReservedPath(safePath)) {
			throw new GitHubError(422, `Reserved path cannot be uploaded: ${safePath}`);
		}
		onProgress({
			phase: "upload",
			done: i,
			total,
			path: safePath,
			message: `Uploading ${i + 1}/${total}: ${safePath}`,
		});
		let content;
		if (typeof file.content === "string") {
			content = bytesToBase64(file.content);
		} else {
			try {
				const data = await readFile(file.url);
				content = bytesToBase64(data);
			} catch (err) {
				throw new Error(`Could not read ${safePath}: ${err?.message || "unknown error"}`);
			}
		}
		const blob = await githubRequest(`${base}/git/blobs`, {
			token,
			method: "POST",
			body: { content, encoding: "base64" },
			fetchImpl,
		});
		if (typeof blob?.sha !== "string" || !blob.sha) {
			throw new GitHubError(0, `GitHub did not return a blob SHA for ${safePath}`);
		}
		entries.push({
			path: safePath,
			mode: "100644",
			type: "blob",
			sha: blob.sha,
		});
		uploadedPaths.push(safePath);
		onProgress({
			phase: "upload",
			done: i + 1,
			total,
			path: safePath,
			message: `Uploaded ${i + 1}/${total}: ${safePath}`,
		});
	}

	onProgress({ phase: "commit", done: total, total, message: "Checking removed files" });
	const newPaths = new Set(uploadedPaths);
	const staleCandidates = previousPaths.filter(
		(path) => !newPaths.has(path) && !isReservedPath(path),
	);
	let removedPaths = [];
	if (staleCandidates.length) {
		const existingPaths = await listTreeBlobPaths({
			token,
			repo,
			treeSha: baseTreeSha,
			fetchImpl,
		});
		removedPaths = staleCandidates.filter((path) => existingPaths.has(path));
	}

	onProgress({ phase: "commit", done: total, total, message: "Saving build manifest" });
	const manifestContent = bytesToBase64(serializeManifest(uploadedPaths));
	const manifestBlob = await githubRequest(`${base}/git/blobs`, {
		token,
		method: "POST",
		body: { content: manifestContent, encoding: "base64" },
		fetchImpl,
	});
	if (typeof manifestBlob?.sha !== "string" || !manifestBlob.sha) {
		throw new GitHubError(0, "GitHub did not return a blob SHA for the upload manifest");
	}
	entries.push({
		path: MANIFEST_PATH,
		mode: "100644",
		type: "blob",
		sha: manifestBlob.sha,
	});
	for (const path of removedPaths) {
		entries.push({ path, mode: "100644", type: "blob", sha: null });
	}

	onProgress({ phase: "commit", done: total, total, message: "Creating tree" });
	const tree = await githubRequest(`${base}/git/trees`, {
		token,
		method: "POST",
		body: { base_tree: baseTreeSha, tree: entries },
		fetchImpl,
	});
	if (typeof tree?.sha !== "string" || !tree.sha) {
		throw new GitHubError(0, "GitHub did not return a tree SHA");
	}

	onProgress({ phase: "commit", done: total, total, message: "Creating commit" });
	const commit = await githubRequest(`${base}/git/commits`, {
		token,
		method: "POST",
		body: {
			message: message || `Upload build files (${total} files)`,
			tree: tree.sha,
			parents: [parentSha],
		},
		fetchImpl,
	});
	if (typeof commit?.sha !== "string" || !commit.sha) {
		throw new GitHubError(0, "GitHub did not return a commit SHA");
	}

	onProgress({ phase: "commit", done: total, total, message: "Updating branch" });
	await githubRequest(`${base}/git/refs/heads/${encodeBranch(branch)}`, {
		token,
		method: "PATCH",
		body: { sha: commit.sha, force: false },
		fetchImpl,
	});

	onProgress({ phase: "done", done: total, total, message: "Upload complete" });
	return {
		commitSha: commit.sha,
		treeSha: tree.sha,
		fileCount: total,
		removedCount: removedPaths.length,
		branch,
		commitUrl: `https://github.com/${repo.owner}/${repo.name}/commit/${commit.sha}`,
	};
}
