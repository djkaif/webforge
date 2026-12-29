export const WORKFLOW_PATH = ".github/workflows/webforge-build.yml";
export const CAPACITOR_VERSION = "9.2.1";

function utf8ToBase64(text) {
	const bytes = new TextEncoder().encode(text);
	const chunkSize = 0x8000;
	let binary = "";
	for (let i = 0; i < bytes.length; i += chunkSize) {
		const chunk = bytes.subarray(i, i + chunkSize);
		binary += String.fromCharCode.apply(null, chunk);
	}
	return btoa(binary);
}

export function encodeWorkflowConfig(config) {
	const payload = {
		appName: String(config?.appName ?? "").trim(),
		packageId: String(config?.packageId ?? "").trim(),
		versionName: String(config?.versionName ?? "").trim(),
		versionCode: Number(config?.versionCode),
	};
	if (
		!payload.appName ||
		!payload.packageId ||
		!payload.versionName ||
		!Number.isSafeInteger(payload.versionCode) ||
		payload.versionCode < 1
	) {
		throw new Error("Invalid app configuration for workflow");
	}
	return utf8ToBase64(JSON.stringify(payload));
}

const WORKFLOW_TEMPLATE = `name: WebForge Android APK

on:
  push:
  workflow_dispatch:

permissions:
  contents: write

concurrency:
  group: webforge-\${{ github.ref }}
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    env:
      WEBFORGE_CONFIG_B64: "__WEBFORGE_CONFIG_B64__"
    steps:
      - name: Checkout repository
        uses: actions/checkout@v5

      - name: Set up Node.js
        uses: actions/setup-node@v5
        with:
          node-version: "24"

      - name: Set up JDK 21
        uses: actions/setup-java@v5
        with:
          distribution: temurin
          java-version: "21"

      - name: Ensure debug keystore
        shell: bash
        run: |
          set -euo pipefail
          KEYSTORE_PATH=".webforge/debug.keystore"
          KEYSTORE_DIR=".webforge"
          BRANCH="\${GITHUB_REF_NAME:?Missing branch name}"
          TMP_WORKTREE=""
          TMP_KEYSTORE=""
          cleanup() {
            if [ -n "$TMP_WORKTREE" ] && [ -d "$TMP_WORKTREE" ]; then
              rm -rf "$TMP_WORKTREE"
            fi
            if [ -n "$TMP_KEYSTORE" ] && [ -e "$TMP_KEYSTORE" ]; then
              rm -f "$TMP_KEYSTORE"
            fi
          }
          trap cleanup EXIT
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git fetch --no-tags --depth=1 origin "refs/heads/$BRANCH"
          LATEST_SHA="$(git rev-parse FETCH_HEAD)"
          echo "Latest branch head: $LATEST_SHA"
          if git cat-file -e "$LATEST_SHA:$KEYSTORE_PATH" 2>/dev/null; then
            if [ -e "$KEYSTORE_PATH" ]; then
              if ! cmp -s "$KEYSTORE_PATH" <(git show "$LATEST_SHA:$KEYSTORE_PATH"); then
                echo "::error::Local .webforge/debug.keystore differs from the latest branch head. Refusing to overwrite an existing keystore."
                exit 1
              fi
            else
              mkdir -p "$KEYSTORE_DIR"
              git show "$LATEST_SHA:$KEYSTORE_PATH" > "$KEYSTORE_PATH"
            fi
            echo "Using existing .webforge/debug.keystore from latest branch head $LATEST_SHA."
            exit 0
          fi
          if [ -e "$KEYSTORE_PATH" ]; then
            echo "::error::An existing .webforge/debug.keystore is present in the checkout but not at the latest branch head. Refusing to overwrite it."
            exit 1
          fi
          mkdir -p "$KEYSTORE_DIR"
          TMP_KEYSTORE="$(mktemp "$KEYSTORE_DIR/.debug.keystore.XXXXXX")"
          rm -f "$TMP_KEYSTORE"
          if ! keytool -genkeypair -v -keystore "$TMP_KEYSTORE" -storepass android -keypass android -alias webforge-debug -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=WebForge Debug, OU=WebForge, O=WebForge, L=Unknown, ST=Unknown, C=US"; then
            echo "::error::Could not generate the debug keystore. Failing the build."
            exit 1
          fi
          if [ ! -s "$TMP_KEYSTORE" ]; then
            echo "::error::keytool did not create a debug keystore. Failing the build."
            exit 1
          fi
          if ! ln "$TMP_KEYSTORE" "$KEYSTORE_PATH"; then
            echo "::error::Refusing to overwrite existing .webforge/debug.keystore."
            exit 1
          fi
          TMP_WORKTREE="$(mktemp -d)"
          if ! git worktree add --detach "$TMP_WORKTREE" "$LATEST_SHA" >/dev/null 2>&1; then
            echo "::error::Could not check out the latest branch head to commit the debug keystore. Failing the build."
            exit 1
          fi
          if [ -e "$TMP_WORKTREE/$KEYSTORE_PATH" ]; then
            echo "::error::Refusing to overwrite an existing keystore at the latest branch head."
            exit 1
          fi
          mkdir -p "$TMP_WORKTREE/$KEYSTORE_DIR"
          cp "$KEYSTORE_PATH" "$TMP_WORKTREE/$KEYSTORE_PATH"
          if ! git -C "$TMP_WORKTREE" add -f -- "$KEYSTORE_PATH"; then
            echo "::error::Could not stage the debug keystore. Failing the build."
            exit 1
          fi
          if ! git -C "$TMP_WORKTREE" commit -m "Add WebForge debug keystore [skip ci]"; then
            echo "::error::Could not commit the debug keystore. Failing the build."
            exit 1
          fi
          if ! git -C "$TMP_WORKTREE" push origin "HEAD:refs/heads/$BRANCH"; then
            echo "::error::Could not push the debug keystore to the repository. Failing the build."
            exit 1
          fi
          echo "Generated and committed a new .webforge/debug.keystore."

      - name: Copy manifest build files
        shell: bash
        run: |
          set -euo pipefail
          APP_DIR="$RUNNER_TEMP/webforge-app"
          rm -rf "$APP_DIR"
          mkdir -p "$APP_DIR/www"
          if [ ! -f ".webforge/manifest.json" ]; then
            echo "::error::.webforge/manifest.json is missing. Upload build files with WebForge before running the build."
            exit 1
          fi
          APP_DIR="$APP_DIR" node - <<'EOF'
          const fs = require("fs");
          const path = require("path");
          const manifestFile = path.resolve(".webforge/manifest.json");
          let manifest;
          try {
            manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
          } catch (err) {
            console.error("::error::Could not read .webforge/manifest.json: " + err.message);
            process.exit(1);
          }
          if (!manifest || !Array.isArray(manifest.files)) {
            console.error("::error::.webforge/manifest.json is invalid: missing files array.");
            process.exit(1);
          }
          const root = process.cwd();
          const out = path.join(process.env.APP_DIR, "www");
          const copied = [];
          for (const entry of manifest.files) {
            if (typeof entry !== "string" || !entry) {
              console.error("::error::.webforge/manifest.json contains an invalid file path.");
              process.exit(1);
            }
            const parts = entry.split("/");
            if (
              entry.startsWith("/") ||
              entry.includes("\\\\") ||
              parts.some((part) => !part || part === "." || part === "..")
            ) {
              console.error("::error::Unsafe path in manifest: " + entry);
              process.exit(1);
            }
            if (parts[0] === ".github" || parts[0] === ".webforge") {
              console.error("::error::Reserved path in manifest: " + entry);
              process.exit(1);
            }
            const src = path.join(root, ...parts);
            let stat;
            try {
              stat = fs.statSync(src);
            } catch {
              console.error("::error::File listed in .webforge/manifest.json is missing: " + entry);
              process.exit(1);
            }
            if (!stat.isFile()) {
              console.error("::error::Manifest entry is not a file: " + entry);
              process.exit(1);
            }
            const dest = path.join(out, ...parts);
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            fs.copyFileSync(src, dest);
            copied.push(entry);
          }
          if (!copied.length) {
            console.error("::error::.webforge/manifest.json lists no build files.");
            process.exit(1);
          }
          console.log("Copied " + copied.length + " manifest files into the APK web assets.");
          EOF

      - name: Prepare Capacitor project
        shell: bash
        run: |
          set -euo pipefail
          APP_DIR="$RUNNER_TEMP/webforge-app"
          if [ ! -f "$APP_DIR/www/index.html" ]; then
            echo "::error::index.html was not found at the root of the uploaded build files."
            exit 1
          fi
          cd "$APP_DIR"
          cat > package.json <<'EOF'
          {
            "name": "webforge-app",
            "private": true,
            "version": "1.0.0",
            "dependencies": {
              "@capacitor/android": "${CAPACITOR_VERSION}",
              "@capacitor/cli": "${CAPACITOR_VERSION}",
              "@capacitor/core": "${CAPACITOR_VERSION}"
            }
          }
          EOF
          node - <<'EOF'
          const fs = require("fs");
          const cfg = JSON.parse(Buffer.from(process.env.WEBFORGE_CONFIG_B64, "base64").toString("utf8"));
          fs.writeFileSync(
            "capacitor.config.json",
            JSON.stringify(
              {
                appId: cfg.packageId,
                appName: cfg.appName,
                webDir: "www",
                server: { androidScheme: "https" },
              },
              null,
              2
            ) + "\\n"
          );
          console.log(
            "Preparing " + cfg.appName + " (" + cfg.packageId + ") " + cfg.versionName + " (" + cfg.versionCode + ")"
          );
          EOF
          npm install --no-audit --no-fund
          npx cap add android
          npx cap sync android
          if [ ! -s "$GITHUB_WORKSPACE/.webforge/debug.keystore" ]; then
            echo "::error::.webforge/debug.keystore is missing or empty. Failing the build."
            exit 1
          fi
          cp "$GITHUB_WORKSPACE/.webforge/debug.keystore" android/app/webforge-debug.keystore
          node - <<'EOF'
          const fs = require("fs");
          const cfg = JSON.parse(Buffer.from(process.env.WEBFORGE_CONFIG_B64, "base64").toString("utf8"));
          const file = "android/app/build.gradle";
          const source = fs.readFileSync(file, "utf8");
          let patched = source.replace(/versionCode\\s+\\d+/, "versionCode " + cfg.versionCode);
          patched = patched.replace(/versionName\\s+"[^"]*"/, 'versionName "' + cfg.versionName + '"');
          if (patched === source) {
            console.error("Could not set versionCode/versionName in " + file);
            process.exit(1);
          }
          const androidMatch = patched.match(/android\\s*\\{/);
          if (!androidMatch) {
            console.error("Could not find android block in " + file);
            process.exit(1);
          }
          const signingConfig = [
            "",
            "    signingConfigs {",
            "        debug {",
            '            storeFile file("webforge-debug.keystore")',
            '            storePassword "android"',
            '            keyAlias "webforge-debug"',
            '            keyPassword "android"',
            "        }",
            "    }",
          ].join("\\n");
          const signingAt = androidMatch.index + androidMatch[0].length;
          patched = patched.slice(0, signingAt) + signingConfig + patched.slice(signingAt);
          const buildTypesMatch = patched.match(/buildTypes\\s*\\{/);
          if (!buildTypesMatch) {
            console.error("Could not find buildTypes block in " + file);
            process.exit(1);
          }
          const debugConfig = [
            "",
            "        debug {",
            "            signingConfig signingConfigs.debug",
            "        }",
          ].join("\\n");
          const debugAt = buildTypesMatch.index + buildTypesMatch[0].length;
          patched = patched.slice(0, debugAt) + debugConfig + patched.slice(debugAt);
          fs.writeFileSync(file, patched);
          EOF

      - name: Build debug APK with Gradle
        working-directory: \${{ runner.temp }}/webforge-app/android
        run: |
          chmod +x ./gradlew
          ./gradlew assembleDebug --no-daemon --stacktrace

      - name: Collect APK and metadata
        id: apk
        shell: bash
        run: |
          set -euo pipefail
          node - <<'EOF' >> "$GITHUB_OUTPUT"
          const fs = require("fs");
          const path = require("path");
          const cfg = JSON.parse(Buffer.from(process.env.WEBFORGE_CONFIG_B64, "base64").toString("utf8"));
          const src = path.join(
            process.env.RUNNER_TEMP,
            "webforge-app/android/app/build/outputs/apk/debug/app-debug.apk"
          );
          const dir = path.join(process.env.RUNNER_TEMP, "webforge-apk");
          fs.mkdirSync(dir, { recursive: true });
          const file = "webforge-" + cfg.versionName + "-" + cfg.versionCode + ".apk";
          const dest = path.join(dir, file);
          fs.copyFileSync(src, dest);
          const stat = fs.statSync(dest);
          console.log("path=" + dest);
          console.log("file=" + file);
          console.log("tag=v" + cfg.versionName + "-" + process.env.GITHUB_RUN_NUMBER + "." + process.env.GITHUB_RUN_ATTEMPT);
          console.log("version=" + cfg.versionName + " (" + cfg.versionCode + ")");
          console.log("size=" + Math.round(stat.size / 1024) + " KB");
          EOF

      - name: Create GitHub Release
        env:
          GH_TOKEN: \${{ github.token }}
        shell: bash
        run: |
          set -euo pipefail
          gh release create "\${{ steps.apk.outputs.tag }}" "\${{ steps.apk.outputs.path }}" \\
            --title "WebForge APK \${{ steps.apk.outputs.version }}" \\
            --notes "Automated build from commit \${{ github.sha }} using WebForge."
`;

export function buildWorkflowYaml(config) {
	const encoded = encodeWorkflowConfig(config);
	return WORKFLOW_TEMPLATE.replace("__WEBFORGE_CONFIG_B64__", encoded);
}
