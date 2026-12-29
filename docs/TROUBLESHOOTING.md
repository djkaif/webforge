# Troubleshooting

Quick fixes for common WebForge problems. Setup steps are in the [plugin README](../PLUGIN_README.md); token steps are in [Get a GitHub token](GITHUB_TOKEN.md).

## Plugin and sidebar

**WebForge does not show in Acode**
Build `plugin.zip` with `npm run build`, install it from Acode → **Extensions** → **Local**, then reload or restart Acode.

**The sidebar icon is missing**
1. Reinstall the latest `plugin.zip` and restart Acode.
2. The icon sits **after the built-in sidebar icons**. Scroll the sidebar if needed.
3. Try the command **WebForge: Open**. If that works, reinstall the plugin and report the issue with your Acode version.

**The "WebForge: Open" command is missing**
The plugin is not loaded. Enable it in Acode or restart the app.

## Token and repository problems

**401 — GitHub rejected the token**
The token is invalid, expired or revoked. Create a new one using [Get a GitHub token](GITHUB_TOKEN.md).

**403 — permission or rate limit**
Check the token permissions:
- Fine-grained: **Contents**, **Actions**, **Workflows** = Read and write. Add **Administration** = Read and write only if WebForge creates the repo.
- Classic: `repo` and `workflow` scopes.

For fine-grained tokens, make sure the repository is in the token's access list. If permissions are correct, wait a few minutes for a rate limit reset.

**404 — not found or no access**
The token cannot see the repository. Add the repository to the token's access list, or select/create the repo again.

**No repositories are listed**
WebForge shows **private** repositories only. Check the token's repository access; create a private repo if needed.

**Creating a repository fails**
- Names must start with a letter or number and use only letters, numbers, dots, hyphens or underscores (no `..`).
- Fine-grained tokens need **Administration: Read and write** and **All repositories** to create a repo. Otherwise create the private repo on GitHub first.
- A `422` error usually means the name is taken or not allowed.

**The token is forgotten after restarting Acode**
Your Acode build does not offer plugin secret storage, so WebForge keeps the token in memory only. Paste it again. The token is never stored in localStorage.

**"Network error: could not reach api.github.com"**
Check the phone's internet connection. If GitHub opens in the browser, a VPN, proxy or firewall may be blocking WebForge.

## Upload problems

**Validation errors on app details**
Use an app name, a dot-separated package ID (like `com.example.app`), a version name like `1.0.0`, and a version code from `1` to `2100000000`. Tap **Validate & save**.

**"Build folder is not a readable directory" / empty folder / missing `index.html`**
Pick the build output folder itself (`dist`, `build`, `out`), not its parent. `index.html` must be at the root of that folder.

**`.webforge` folder in the build output**
WebForge reserves `.webforge/` for its upload manifest. Any `.webforge/` folder in your build output is skipped and is never added to the APK.

**Upload or trigger is blocked**
A GitHub Actions run is queued or running (`queued`, `in_progress`, `waiting`, `requested` or `pending`). Wait for it to finish, or cancel it in the repo's **Actions** tab. Failed and cancelled runs do not block a rebuild.

**"No changes" appears instead of uploading**
Your build files, app config and generated workflow match the last successful build. Change a file or the app version and upload again. Failed or cancelled runs are never skipped.

To rebuild without changing files, tap **Trigger build**. It builds the files already in the repository (not local edits) and always starts a run when no build is active. After a successful manual trigger, the next upload runs once even if local files are unchanged.

**Stale files are not removed**
WebForge tracks uploads in `.webforge/manifest.json`. Files in that manifest that are no longer in your build folder are deleted on the next upload. Other repo files are kept.

Files uploaded before the manifest existed are not tracked. After one upload with the manifest, future removals are cleaned up. Files already missing from your build folder before then must be deleted from the repo by hand once.

**Upload is slow**
Files upload one at a time to avoid GitHub rate limits. Builds with many files take longer. Keep Acode open until the upload finishes.

**Upload finishes but no build starts**
1. Open the repo's **Actions** tab and make sure Actions are enabled.
2. Confirm `.github/workflows/webforge-build.yml` is in the repo.
3. Check that the token has **Workflows** (fine-grained) or `workflow` (classic) permission.
4. Tap **Trigger build** to start the workflow manually.

## GitHub Actions failures

Open the build log link in WebForge or the failed run in the repo's **Actions** tab. The log shows the exact failing command.

**"index.html was not found at the root of the uploaded build files"**
Choose the folder that directly contains `index.html` and upload again.

**"Prepare Capacitor project" failed**
This step installs Capacitor `9.2.1` and creates the Android project. Check the log for the failing command (often a network or package error). Valid app name and package ID are required. Re-run the job if it was a temporary runner error.

**"Build debug APK with Gradle" failed**
Open the stack trace in the build log. WebForge supports static web files only — no custom native Android code, Gradle plugins or native changes. If it keeps failing, open an issue with the failed step and log lines.

**Build succeeded but no APK release is found**
The last workflow step creates a GitHub Release with the APK. Check that step in the log, or look in the repo's **Releases** page. If the release appears late, wait and check again or tap **Trigger build**.

## APK download and install

**APK link asks for GitHub sign-in**
The repository is private. Sign in with an account that has access, then download the `.apk` asset from the release. In-app authenticated download is not implemented yet.

**The APK will not install**
- Allow installing unknown apps for your browser or file manager.
- Uninstall any older copy with a different debug signature first.
- Make sure the download finished and your Android version meets Capacitor's minimum requirement.

**The APK link shows an old build**
That is the "No changes" behavior. Change a build file or app version and upload again for a new release.

## Still stuck

Open an issue at [github.com/djkaif/webforge/issues](https://github.com/djkaif/webforge/issues) with:

- Acode version and WebForge version (`1.2.0`)
- What you did and the exact error text
- The failing GitHub Actions step and relevant log lines
- Fine-grained or classic token (never the token itself)

Never post your token, private repo contents or build files.
