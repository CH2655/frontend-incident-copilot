import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const workspaceRoot = fileURLToPath(new URL("../../", import.meta.url));

function currentCommit(explicitCommit?: string) {
  if (explicitCommit) return explicitCommit;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { cwd: workspaceRoot, encoding: "utf8" }).trim();
  } catch {
    return undefined;
  }
}

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, workspaceRoot, ""), ...process.env };
  const release = env.VITE_SENTRY_RELEASE || "demo-shop@local";
  const releaseCommit = currentCommit(env.VITE_RELEASE_COMMIT || env.GITHUB_SHA || env.COMMIT_SHA);
  const uploadRequested = env.SENTRY_UPLOAD_SOURCEMAPS === "true";
  if (uploadRequested && (!env.SENTRY_AUTH_TOKEN || !env.SENTRY_ORG || !env.SENTRY_PROJECT)) {
    throw new Error("Source Map上传需要SENTRY_AUTH_TOKEN、SENTRY_ORG和SENTRY_PROJECT");
  }
  if (uploadRequested && release.endsWith("@local")) {
    throw new Error("Source Map上传必须使用非local的VITE_SENTRY_RELEASE");
  }
  const sentryPlugin = uploadRequested
    ? sentryVitePlugin({
        authToken: env.SENTRY_AUTH_TOKEN,
        org: env.SENTRY_ORG,
        project: env.SENTRY_PROJECT,
        release: {
          name: release,
          finalize: true,
          setCommits: releaseCommit && env.GITHUB_REPOSITORY
            ? { repo: env.GITHUB_REPOSITORY, commit: releaseCommit, ignoreMissing: true, ignoreEmpty: true }
            : { auto: true, ignoreMissing: true, ignoreEmpty: true },
        },
        sourcemaps: { filesToDeleteAfterUpload: ["dist/**/*.map"] },
      })
    : null;
  return {
    envDir: workspaceRoot,
    plugins: [react(), ...(sentryPlugin ? [sentryPlugin] : [])],
    define: {
      "import.meta.env.VITE_RELEASE_COMMIT": JSON.stringify(releaseCommit ?? "unknown"),
    },
    build: { sourcemap: sentryPlugin ? "hidden" : false },
  };
});
