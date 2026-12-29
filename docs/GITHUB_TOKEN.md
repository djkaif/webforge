# Get a GitHub token

WebForge needs a GitHub Personal Access Token (PAT) to upload build files, run GitHub Actions and read the finished APK release. The token is sent only to `api.github.com` and is never logged or committed.

[Plugin README](../PLUGIN_README.md) · [Troubleshooting](TROUBLESHOOTING.md) · [Repository README](../README.md)

## 1. Create the token

Recommended: a **fine-grained token**.

1. In GitHub, open **Settings → Developer settings → Personal access tokens → Fine-grained tokens**.
2. Tap **Generate new token**.
3. Under **Repository access**, choose:
   - **Only select repositories** → pick your private build repository, or
   - **All repositories** → required only if you want WebForge to create a new repository for you.
4. Under **Repository permissions**, set these to **Read and write**:
   - **Contents** — upload files and the manifest
   - **Actions** — trigger and read workflow runs
   - **Workflows** — create or update the build workflow file
   - **Administration** — only needed to create a new repository from WebForge
5. Pick an expiration date, tap **Generate token**, and copy it. It starts with `github_pat_`.

Or use a **classic token**:

1. Open **Settings → Developer settings → Personal access tokens → Tokens (classic)**.
2. Tap **Generate new token (classic)**.
3. Select the **`repo`** and **`workflow`** scopes.
4. Generate and copy the token. It starts with `ghp_`.

## 2. Connect in WebForge

1. Open WebForge in Acode from the sidebar icon or **WebForge: Open**.
2. In the **GitHub private repository** card, paste the token and tap **Connect**.
3. Select an existing private repository or create a new one.

Only **private** repositories are listed and accepted.

## 3. Keep it safe

- Never share the token, paste it into a repository or put it in an issue. WebForge never logs or uploads it.
- Revoke a leaked token right away in GitHub token settings, then create a new one.
- If Acode provides plugin `ctx` secret storage, WebForge saves the token there. Otherwise it stays in memory until Acode closes and you must paste it again next time.

## If it does not work

- **401** — token is invalid, expired or revoked. Create a new one.
- **403** — token is missing a permission above or hit a rate limit.
- **404** — token cannot access that repository. Add the repo to the token's access list.
- **No repositories listed** — WebForge lists only private repositories; public ones are hidden.
- **Create repository fails** — check the name rules and add **Administration: Read and write** with **All repositories**, or create the private repo on GitHub first.

More help: [Troubleshooting](TROUBLESHOOTING.md#token-and-repository-problems).
