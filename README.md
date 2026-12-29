# WebForge

<p align="center">
  <img src="assets/banner.png" alt="WebForge: turn your web project into an Android APK" width="100%">
</p>

Turn a static web project into an Android APK using your own private GitHub repository and GitHub Actions. No Android SDK or Gradle on your phone.

<p align="center">
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-1.2.2-F97316?style=flat-square" alt="Version 1.2.2"></a>
  <a href="https://acode.app"><img src="https://img.shields.io/badge/Acode-plugin-C0262B?style=flat-square" alt="Acode plugin"></a>
  <a href="PLUGIN_README.md"><img src="https://img.shields.io/badge/Android-APK-F97316?style=flat-square" alt="Android APK"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-C0262B?style=flat-square" alt="MIT license"></a>
</p>

[Plugin README](PLUGIN_README.md) · [Get a GitHub token](docs/GITHUB_TOKEN.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Changelog](CHANGELOG.md) · [MIT License](LICENSE)

## Install in Acode

### Install from Acode Plugins

1. Open Acode → **Settings → Plugins** (or the **Extensions** tab / **Plugins** in the sidebar).
2. Find **WebForge** and tap **Install**.
3. Open WebForge from the sidebar icon (after the built-in icons) or run **WebForge: Open** in command pallet (access it by **CTRL + SHFT + P**)

### Install from a local `plugin.zip`

Build `plugin.zip` on a computer:

```sh
npm install
npm run build
```

Copy `plugin.zip` to your phone, then:

1. Open Acode → **Extensions** (or **Settings → Plugins**).
2. Tap **+**, choose **LOCAL**, and pick `plugin.zip`.
3. Open WebForge from the sidebar icon (after the built-in icons) or run **WebForge: Open**.

`plugin.zip` is not committed to the repo. `npm run dev` starts a dev server for live plugin development.

## Use WebForge

1. **Create a GitHub token.** Follow [docs/GITHUB_TOKEN.md](docs/GITHUB_TOKEN.md). Use a fine-grained token with **Contents**, **Actions** and **Workflows** read/write access (add **Administration** if you want WebForge to create a repository), or a classic token with `repo` and `workflow` scopes.
2. **Save app details.** Enter the app name, package ID (for example `com.example.app`), version name (`1.0.0`) and version code (`1`), then tap **Validate & save**.
3. **Pick your build folder.** Choose the static output folder that has `index.html` at its root (`dist`, `build`, `out`, etc.).
4. **Connect GitHub.** Paste the token, tap **Connect**, then select a private repository or create a new one.
5. **Tap Upload build files.** If the folder contains `.env` files, keystore files or `node_modules`, WebForge asks you to confirm first. WebForge commits your build files, `.github/workflows/webforge-build.yml` and `.webforge/manifest.json`, and the push starts the Android build.
6. **Wait for the APK.** The **Android build** section shows live status. On success, tap the APK link, sign in to GitHub in the browser, and download the APK from the release. On failure, open the build log link to see what broke.
7. **Rebuild if needed.** **Trigger build** reruns the workflow on the files already in the repository. It does not upload local changes; upload again if you changed files locally.

## What happens when you upload

- Files are sent in one commit, including the generated workflow and an upload manifest.
- Before upload, WebForge warns about `.env` and `.env.*` files, keystore files (`.keystore`, `.jks`, `.p12`, `.pfx`) and `node_modules`.
- GitHub Actions uses Capacitor `9.2.1`, Node 24, JDK 21 and Gradle on `ubuntu-latest` to build a debug APK and attach it to a GitHub Release.
- The APK's web assets contain only files listed in `.webforge/manifest.json`. Other repo files, including `.github`, `.webforge`, README files, `.env` files, keystores and `node_modules`, are not copied in. The build fails if the manifest is missing or a listed file is missing.
- On the first build, the workflow creates `.webforge/debug.keystore` in your repo with `[skip ci]` and uses it to sign the APK. Later builds reuse that key.
- Files that WebForge uploaded before but that are no longer in your build folder are removed on the next upload. Other repo files stay, including `.webforge/debug.keystore`.
- A queued or running build blocks another upload or trigger. Failed and cancelled builds can be rebuilt.
- Uploading the same files, config and workflow as the last successful build shows **No changes** and reuses the last APK link.

## Debug keystore and signing

- The workflow checks the **latest branch head** for `.webforge/debug.keystore` before generating a key. If the key is missing, it generates one with `keytool`, commits it with `[skip ci]`, and pushes it to your private repo. Re-running an old workflow run restores the key from the latest branch head.
- An existing keystore is never overwritten. If generating, committing or pushing the key fails, the build fails instead of signing with a temporary key.
- If `.webforge/debug.keystore` is deleted or the repo is recreated, the next build generates a new key. Restore the old file from git history or a backup to keep updating without uninstalling.
- **Who can read it:** anyone with read access to your private repository (you, collaborators and GitHub Actions runners), anyone with a token that can read the repo, and anyone who later gets the repo or its history (for example if the repo is made public or a token leaks). The keystore passwords and alias are also in `.github/workflows/webforge-build.yml`. This is a debug signing key, not a Play Store release key.
- **Current install needs one uninstall:** APKs built before this change used a temporary runner key that was discarded. Back up app data if needed, uninstall the current installed APK once, then install the next APK. After that, builds from the same repo share the key and install over each other.

## Good to know

- **Static output only.** Your build folder needs `index.html` at its root. SSR projects must be exported to static files first.
- **Private repositories only.** Public repositories are not listed.
- **Debug APK only.** It is for testing, not a Play Store release.
- **APK link opens GitHub.** Sign in to the private repository's account to download the release asset. In-app authenticated download is not implemented yet.
- **Uploads run one file at a time.** Large builds take longer; this avoids GitHub rate limits.
- **Token storage depends on Acode.** The token is saved only if Acode provides plugin `ctx` secret storage; otherwise it stays in memory until Acode closes. It is never logged or committed.
- **"No changes" uses local Acode state.** Clearing Acode data or using another phone loses the comparison, so the next upload runs normally.
- **Stale cleanup needs the manifest.** Files already removed from your build folder before `.webforge/manifest.json` existed are not tracked; delete those from the repo once by hand.
- **Testing status:** `npm test` (66 tests) and `npm run build` pass locally, with GitHub API calls and fs access mocked in tests. The updated workflow, including the manifest-only copy and stable debug keystore steps, has not yet run on real GitHub Actions, and end-to-end testing on a real phone with a real repository is still in progress.

## Troubleshooting

Find fixes for sidebar, token, upload, build and APK problems in [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

If you open an issue, include your Acode version, WebForge version (`1.2.2`), the exact error and the failing workflow step. Never post your token or private repo contents.

## Development

```sh
npm install
npm run build   # bundles plugin and writes plugin.zip
npm run dev     # dev server for Acode Remote install
```

Main files:

- `src/main.js` — plugin UI and build flow
- `src/config.js` — app config validation and storage
- `src/github.js` — GitHub API client
- `src/upload.js` — file collection, sensitive-file detection, manifest and commit upload
- `src/workflow.js` — generated Actions workflow (manifest-only copy and stable debug keystore)
- `src/styles.js` — plugin CSS
- `src/actions.js` — workflow runs, jobs and releases
- `src/buildState.js` — active run and "No changes" state
- `pack-zip.js`, `esbuild.config.mjs` — build and packaging

Internal working files are excluded from the public repo by `.gitignore`.

## License

MIT — see [LICENSE](LICENSE).
