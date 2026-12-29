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

      - name: Prepare Capacitor project
        shell: bash
        run: |
          set -euo pipefail
          APP_DIR="$RUNNER_TEMP/webforge-app"
          rm -rf "$APP_DIR"
          mkdir -p "$APP_DIR/www"
          rsync -a --exclude='.git' --exclude='.github' --exclude='.webforge' ./ "$APP_DIR/www/"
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
