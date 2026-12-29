# Changelog

All notable changes to WebForge are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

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
