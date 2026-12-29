# WebForge

<p align="center">
  <img src="assets/banner.png" alt="WebForge: turn your web project into an Android APK" width="100%">
</p>

Turn a static web project into an Android APK using your own private GitHub repository and GitHub Actions. No Android SDK or Gradle on your phone.

<p align="center">
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-1.2.0-F97316?style=flat-square" alt="Version 1.2.0"></a>
  <a href="https://acode.app"><img src="https://img.shields.io/badge/Acode-plugin-C0262B?style=flat-square" alt="Acode plugin"></a>
  <a href="PLUGIN_README.md"><img src="https://img.shields.io/badge/Android-APK-F97316?style=flat-square" alt="Android APK"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-C0262B?style=flat-square" alt="MIT license"></a>
</p>

[Plugin README](PLUGIN_README.md) · [Get a GitHub token](docs/GITHUB_TOKEN.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Changelog](CHANGELOG.md) · [MIT License](LICENSE)

## Install in Acode

Build `plugin.zip` on a computer:

```sh
npm install
npm run build
```

Copy `plugin.zip` to your phone, then:

1. Open Acode → **Extensions** (or **Settings → Plugins**).
2. Install from **Local** and pick `plugin.zip`.
3. Open WebForge from the sidebar icon (after the built-in icons) or run **WebForge: Open**.

`plugin.zip` is not committed to the repo. `npm run dev` starts a dev server for live plugin development.

## Use WebForge

1. **Create a GitHub token.** Follow [docs/GITHUB_TOKEN.md](docs/GITHUB_TOKEN.md). Use a fine-grained token with **Contents**, **Actions** and **Workflows** read/write access (add **Administration** if you want WebForge to create a repository), or a classic token with `repo` and `workflow` scopes.
2. **Save app details.** Enter the app name, package ID (for example `com.example.app`), version name (`1.0.0`) and version code (`1`), then tap **Validate & save**.
3. **Pick your build folder.** Choose the static output folder that has `index.html` at its root (`dist`, `build`, `out`, etc.).
4. **Connect GitHub.** Paste the token, tap **Connect**, then select a private repository or create a new one.
5. **Tap Upload build files.** WebForge commits your build files, `.github/workflows/webforge-build.yml` and `.webforge/manifest.json`, and the push starts the Android build.
6. **Wait for the APK.** The **Android build** section shows live status. On success, tap the APK link, sign in to GitHub in the browser, and download the APK from the release. On failure, open the build log link to see what broke.
7. **Rebuild if needed.** **Trigger build** reruns the workflow on the files already in the repository. It does not upload local changes; upload again if you changed files locally.

## What happens when you upload

- Files are sent in one commit, including the generated workflow and an upload manifest.
- GitHub Actions uses Capacitor `9.2.1`, Node 24, JDK 21 and Gradle on `ubuntu-latest` to build a debug APK and attach it to a GitHub Release.
- Files that WebForge uploaded before but that are no longer in your build folder are removed on the next upload. Other repo files stay.
- `.github` and `.webforge` are left out of the APK's web assets.
- A queued or running build blocks another upload or trigger. Failed and cancelled builds can be rebuilt.
- Uploading the same files, config and workflow as the last successful build shows **No changes** and reuses the last APK link.

## Good to know

- **Static output only.** Your build folder needs `index.html` at its root. SSR projects must be exported to static files first.
- **Private repositories only.** Public repositories are not listed.
- **Debug APK only.** It is for testing, not a Play Store release.
- **APK link opens GitHub.** Sign in to the private repository's account to download the release asset. In-app authenticated download is not implemented yet.
- **Uploads run one file at a time.** Large builds take longer; this avoids GitHub rate limits.
- **Token storage depends on Acode.** The token is saved only if Acode provides plugin `ctx` secret storage; otherwise it stays in memory until Acode closes. It is never logged or committed.
- **"No changes" uses local Acode state.** Clearing Acode data or using another phone loses the comparison, so the next upload runs normally.
- **Stale cleanup needs the manifest.** Files already removed from your build folder before `.webforge/manifest.json` existed are not tracked; delete those from the repo once by hand.
- **Testing status:** GitHub API and workflow logic are tested with mocks. End-to-end testing on a real phone with a real repository is still in progress.

## Troubleshooting

Find fixes for sidebar, token, upload, build and APK problems in [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

If you open an issue, include your Acode version, WebForge version (`1.2.0`), the exact error and the failing workflow step. Never post your token or private repo contents.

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
- `src/upload.js` — file collection, manifest and commit upload
- `src/workflow.js` — generated Actions workflow
- `src/actions.js` — workflow runs, jobs and releases
- `src/buildState.js` — active run and "No changes" state
- `pack-zip.js`, `esbuild.config.mjs` — build and packaging

Internal working files are excluded from the public repo by `.gitignore`.

## License

MIT — see [LICENSE](LICENSE).
