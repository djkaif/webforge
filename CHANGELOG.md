# Changelog

All notable changes to WebForge are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [1.2.2] - 2026-12-29

### Fixed

- `Copy manifest build files` now skips `.github/` and `.webforge/` entries in the upload manifest, including the uploaded `.github/workflows/webforge-build.yml`, instead of failing the build; unsafe and missing build paths still fail
- Added a regression test that generates the manifest with the real `uploadFilesToRepo` (mocked fetch) and runs the real copy-step script on it

### Testing

- `npm test` passes 67/67 tests locally and `npm run build` succeeds locally
- The updated workflow has not yet been re-run on real GitHub Actions

## [1.2.1] - 2026-12-29

### Added

- Install WebForge directly from Acode's **Plugins** section (`Settings → Plugins`, or the **Extensions** tab / **Plugins** in the sidebar)
- Stable per-repo debug signing key at `.webforge/debug.keystore`: the first build generates it with `keytool`, commits it with `[skip ci]` and pushes it to the private repo; later builds reuse it so APKs from the same repo can install over each other
- The workflow checks the latest branch head for `.webforge/debug.keystore` before generating a key, so re-running an old workflow run restores the latest key
- Upload warning before uploading build folders containing `.env`/`.env.*`, keystore files (`.keystore`, `.jks`, `.p12`, `.pfx`) or `node_modules`

### Changed

- APK web assets now contain only files listed in `.webforge/manifest.json`; other repo files such as `.github`, `.webforge`, `.env` files, keystores and `node_modules` are never copied in
- Build fails clearly if `.webforge/manifest.json` is missing, lists no files, contains unsafe/reserved paths or references missing files
- Never overwrite an existing `.webforge/debug.keystore`; if generating, committing or pushing the key fails, the build fails instead of signing with a temporary key
- Cleanup: deleted internal `.README.md`, removed unused `html-tag-js`, moved `acode-plugin-types` to `devDependencies`, and moved plugin CSS from `src/main.js` to `src/styles.js`

### Fixed

- Sensitive-file warning now uses Acode's documented `acode.confirm` dialog instead of `window.confirm`

### Notes

- Anyone with read access to the private repo (you, collaborators and GitHub Actions runners), anyone with a repo-reading token, or anyone who later gets the repo/history can read `.webforge/debug.keystore`; the keystore passwords and alias are in `.github/workflows/webforge-build.yml`. It is a debug key, not a Play Store release key.
- The current install from before this change was signed with a temporary key that was discarded, so uninstall it once (back up app data first if needed) before installing the next APK. After that, builds from the same repo share the key.

### Testing

- `npm test` passes 66/66 tests locally and `npm run build` succeeds locally
- The updated workflow, including the manifest-only copy and stable debug keystore steps, has not yet been run on real GitHub Actions

## [1.2.0] - 2026-12-29

### Changed

- Redesigned the plugin UI/UX: numbered step cards, field hints, status pills, prominent build-log and APK download cards, a sticky save bar, responsive mobile layout and improved accessibility

## [1.0.1] - 2026-12-29

### Changed

- Moved the banner below the main heading in `README.md` and `PLUGIN_README.md`
- Added README badges for version, Acode plugin, Android APK and MIT license
- Updated version references in the docs and rebuilt `plugin.zip` with the updated plugin README

## [1.0.0] - 2026-12-29

### Added

- App configuration form with validation for app name, package ID, version name and version code, saved in localStorage
- Build folder picker for static web builds
- GitHub PAT connection with secure storage via Acode plugin `ctx` secrets when available, otherwise memory only
- Private repository listing and creation
- Recursive build folder upload using the Git Data API as one atomic commit, preserving unrelated repo files
- Upload manifest (`.webforge/manifest.json`) and stale-file cleanup for files removed from the build folder; the generated workflow excludes `.webforge` from the APK's web assets
- Generated GitHub Actions workflow (`.github/workflows/webforge-build.yml`) with Capacitor 9.2.1, Node 24, JDK 21 and Gradle debug APK attached to a GitHub Release
- Build trigger (`workflow_dispatch`), automatic monitoring of push-triggered runs, live status, failed-step summary, build log link and APK release link
- Duplicate-build guard: active workflow runs block upload/trigger and are restored after reopening Acode; failed or cancelled runs allow a rebuild
- "No changes" check: matching build files, app config and workflow skip a duplicate upload and show the last successful APK link
- "WebForge: Open" command and sidebar icon placed after the built-in Acode sidebar icons
- Public repository README and separate plugin README, both with banner, plus GitHub token guide and troubleshooting guide
- README, MIT license and changelog

### Fixed

- Sidebar icon registration no longer fails before `sidebarApps.add` because of an existence check that threw for unknown ids
- Sidebar icon now appears after the built-in icons instead of first
- Manual **Trigger build** is no longer skipped as "No changes" and no longer records an unverified local fingerprint after building the repository contents
- Fine-grained token docs now list the required repository permissions and when **Administration** is needed
