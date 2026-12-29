# WebForge

<p align="center">
  <img src="https://raw.githubusercontent.com/djkaif/webforge/main/assets/banner.png" alt="WebForge: turn your web project into an Android APK" width="100%">
</p>

Turn a static web project into an Android APK using your own private GitHub repository and GitHub Actions. No Android SDK or Gradle on your phone.

<p align="center">
  <a href="https://github.com/djkaif/webforge/blob/main/CHANGELOG.md"><img src="https://img.shields.io/badge/version-1.2.1-F97316?style=flat-square" alt="Version 1.2.1"></a>
  <a href="https://acode.app"><img src="https://img.shields.io/badge/Acode-plugin-C0262B?style=flat-square" alt="Acode plugin"></a>
  <a href="https://github.com/djkaif/webforge"><img src="https://img.shields.io/badge/Android-APK-F97316?style=flat-square" alt="Android APK"></a>
  <a href="https://github.com/djkaif/webforge/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-C0262B?style=flat-square" alt="MIT license"></a>
</p>

**Links:** [Source and docs](https://github.com/djkaif/webforge) · [Get a GitHub token](https://github.com/djkaif/webforge/blob/main/docs/GITHUB_TOKEN.md) · [Troubleshooting](https://github.com/djkaif/webforge/blob/main/docs/TROUBLESHOOTING.md)

## Install in Acode

1. Open Acode → **Settings → Plugins** (or the **Extensions** tab / **Plugins** in the sidebar).
2. Find **WebForge** and tap **Install**.
3. Open WebForge from the sidebar icon (after the built-in icons) or run **WebForge: Open**.

## Before you start

You need:

- A static web build folder with `index.html` at its root
- A GitHub Personal Access Token — see [How to get a GitHub token](https://github.com/djkaif/webforge/blob/main/docs/GITHUB_TOKEN.md)
- A private GitHub repository (select an existing one or create one in WebForge)

## Steps

1. **Save app details.** Enter the app name, package ID, version name and version code, then tap **Validate & save**.
2. **Pick the build folder.** Choose the folder containing `index.html`.
3. **Connect GitHub.** Paste your token, tap **Connect**, then select or create a private repository.
4. **Tap Upload build files.** If the folder contains `.env` files, keystore files or `node_modules`, WebForge asks you to confirm first. This commits your build files, the GitHub Actions workflow and an upload manifest, and starts the APK build.
5. **Wait for the build.** The **Android build** section shows live status.
   - **Success:** tap the APK link, sign in to GitHub in the browser and download the APK from the release.
   - **Failure:** open the build log link and check the failed step.
6. **Rebuild if needed.** **Trigger build** reruns the workflow on the files already in the repository. It does not upload local changes; upload again if you changed files.

## Good to know

- **APK contents.** The APK's web assets contain only files listed in `.webforge/manifest.json`. Extra repo files such as `.github`, `.webforge`, `.env` files, keystores and `node_modules` are not copied in. The build fails if the manifest is missing or a listed file is missing.
- **Sensitive build files.** WebForge warns before upload about `.env` and `.env.*`, keystore files (`.keystore`, `.jks`, `.p12`, `.pfx`) and `node_modules`. If you confirm, those files are committed to your private repo and can be included in the APK.
- **Stable debug key.** The first build creates `.webforge/debug.keystore` in your repo with `[skip ci]` and signs with it. Later builds and re-runs reuse the same key, checking the latest branch head first. An existing keystore is never overwritten; if generating, committing or pushing it fails, the build fails instead of using a temporary key.
- **Who can read the keystore.** Anyone with read access to your private repo (you, collaborators and GitHub Actions runners), anyone with a repo-reading token, and anyone who later gets the repo or its history (for example if the repo becomes public or a token leaks). The keystore passwords and alias are in `.github/workflows/webforge-build.yml`. It is a debug signing key, not a Play Store release key.
- **Current install needs one uninstall.** APKs built before this change used a temporary runner key that was discarded. Back up app data if needed, uninstall the current installed APK once, then install the next APK. After that, builds from the same repo share the key. If the keystore is deleted or the repo is recreated, the next build generates a new key and you must uninstall once again (or restore the old keystore from git history or a backup).
- **No duplicate uploads.** Uploading the same build files, config and workflow as the last successful build shows **No changes** and reuses the last APK link. Failed or cancelled builds can be rebuilt.
- **Active builds block new ones.** Wait for a queued or running build to finish, or cancel it on GitHub. Reopening Acode still shows the active run.
- **Old files are cleaned up.** On the next upload, files from earlier WebForge uploads that are no longer in your build folder are removed. Other repo files are kept, including `.webforge/debug.keystore`. Files removed before the upload manifest existed must be deleted from the repo once by hand.
- **Private repos only.** Public repositories are not listed.
- **Static web only.** SSR projects must be exported to static files first.
- **Debug APK only.** Builds are for testing, not Play Store release.
- **APK link opens GitHub.** Sign in to GitHub and download the APK from the release. In-app authenticated download is not implemented.
- **Large builds upload slowly.** Files upload one at a time to avoid GitHub rate limits.
- **Local state matters.** "No changes" and active-build tracking live in Acode's storage. Clearing Acode data or using another device loses them.

## Testing status

`npm test` (66 tests) and `npm run build` pass locally. The updated workflow, including the manifest-only copy and stable debug keystore steps, has not yet run on real GitHub Actions, and end-to-end testing on a real phone with a real repository is still in progress.

## Privacy

- Your files, workflow and manifest go only to the private GitHub repository you choose. The debug keystore is committed only to that private repository.
- Your token is sent only to `api.github.com` and is never logged or committed.
- The token is saved only if Acode provides plugin `ctx` secret storage; otherwise it stays in memory until Acode closes.
- App config and build tracking are stored in Acode WebView `localStorage`.

## If something goes wrong

Read [Troubleshooting](https://github.com/djkaif/webforge/blob/main/docs/TROUBLESHOOTING.md). If it is not covered, open an issue at [github.com/djkaif/webforge/issues](https://github.com/djkaif/webforge/issues) with your Acode version, WebForge version (`1.2.1`), the error text and the failing step. Never post your token or private repo contents.

## License

MIT — see [LICENSE](https://github.com/djkaif/webforge/blob/main/LICENSE).
