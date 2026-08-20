import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import { fileURLToPath } from "node:url";

const workspaceRoot = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, workspaceRoot, "");
  const release = env.VITE_SENTRY_RELEASE || "demo-shop@local";
  const sentryPlugin = env.SENTRY_AUTH_TOKEN && env.SENTRY_ORG && env.SENTRY_PROJECT
    ? sentryVitePlugin({
        authToken: env.SENTRY_AUTH_TOKEN,
        org: env.SENTRY_ORG,
        project: env.SENTRY_PROJECT,
        release: { name: release },
        sourcemaps: { filesToDeleteAfterUpload: ["dist/**/*.map"] },
      })
    : null;
  return {
    envDir: workspaceRoot,
    plugins: [react(), ...(sentryPlugin ? [sentryPlugin] : [])],
    build: { sourcemap: sentryPlugin ? "hidden" : true },
  };
});
