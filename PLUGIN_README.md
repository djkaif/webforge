# WebForge

<p align="center">
  <img src="https://raw.githubusercontent.com/djkaif/webforge/main/assets/banner.png" alt="WebForge: turn your web project into an Android APK" width="100%">
</p>

Turn a static web project into an Android APK using your own private GitHub repository and GitHub Actions. No Android SDK or Gradle on your phone.

<p align="center">
  <a href="https://github.com/djkaif/webforge/blob/main/CHANGELOG.md"><img src="https://img.shields.io/badge/version-1.2.0-F97316?style=flat-square" alt="Version 1.2.0"></a>
  <a href="https://acode.app"><img src="https://img.shields.io/badge/Acode-plugin-C0262B?style=flat-square" alt="Acode plugin"></a>
  <a href="https://github.com/djkaif/webforge"><img src="https://img.shields.io/badge/Android-APK-F97316?style=flat-square" alt="Android APK"></a>
  <a href="https://github.com/djkaif/webforge/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-C0262B?style=flat-square" alt="MIT license"></a>
</p>

**Links:** [Source and docs](https://github.com/djkaif/webforge) · [Get a GitHub token](https://github.com/djkaif/webforge/blob/main/docs/GITHUB_TOKEN.md) · [Troubleshooting](https://github.com/djkaif/webforge/blob/main/docs/TROUBLESHOOTING.md)

## Before you start

You need:

- A static web build folder with `index.html` at its root
- A GitHub Personal Access Token — see [How to get a GitHub token](https://github.com/djkaif/webforge/blob/main/docs/GITHUB_TOKEN.md)
- A private GitHub repository (select an existing one or create one in WebForge)

## Steps

1. **Save app details.** Enter the app name, package ID, version name and version code, then tap **Validate & save**.
2. **Pick the build folder.** Choose the folder containing `index.html`.
3. **Connect GitHub.** Paste your token, tap **Connect**, then select or create a private repository.
4. **Tap Upload build files.** This commits your build files, the GitHub Actions workflow and an upload manifest, and starts the APK build.
5. **Wait for the build.** The **Android build** section shows live status.
   - **Success:** tap the APK link, sign in to GitHub in the browser and download the APK from the release.
   - **Failure:** open the build log link and check the failed step.
6. **Rebuild if needed.** **Trigger build** reruns the workflow on the files already in the repository. It does not upload local changes; upload again if you changed files.

## Good to know

- **No duplicate uploads.** Uploading the same build files, config and workflow as the last successful build shows **No changes** and reuses the last APK link. Failed or cancelled builds can be rebuilt.
- **Active builds block new ones.** Wait for a queued or running build to finish, or cancel it on GitHub. Reopening Acode still shows the active run.
- **Old files are cleaned up.** On the next upload, files from earlier WebForge uploads that are no longer in your build folder are removed. Other repo files are kept. Files removed before the upload manifest existed must be deleted from the repo once by hand.
- **Private repos only.** Public repositories are not listed.
- **Static web only.** SSR projects must be exported to static files first.
- **Debug APK only.** Builds are for testing, not Play Store release.
- **APK link opens GitHub.** Sign in to GitHub and download the APK from the release. In-app authenticated download is not implemented.
- **Large builds upload slowly.** Files upload one at a time to avoid GitHub rate limits.
- **Local state matters.** "No changes" and active-build tracking live in Acode's storage. Clearing Acode data or using another device loses them.

## Privacy

- Your files, workflow and manifest go only to the private GitHub repository you choose.
- Your token is sent only to `api.github.com` and is never logged or committed.
- The token is saved only if Acode provides plugin `ctx` secret storage; otherwise it stays in memory until Acode closes.
- App config and build tracking are stored in Acode WebView `localStorage`.

## If something goes wrong

Read [Troubleshooting](https://github.com/djkaif/webforge/blob/main/docs/TROUBLESHOOTING.md). If it is not covered, open an issue at [github.com/djkaif/webforge/issues](https://github.com/djkaif/webforge/issues) with your Acode version, WebForge version (`1.2.0`), the error text and the failing step. Never post your token or private repo contents.

## License

MIT — see [LICENSE](https://github.com/djkaif/webforge/blob/main/LICENSE).
