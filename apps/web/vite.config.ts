import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const workspaceRoot = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, workspaceRoot, "");
  return {
    envDir: workspaceRoot,
    plugins: [react()],
    server: {
      port: 5173,
      proxy: { "/api": env.VITE_API_TARGET || "http://localhost:3001" },
    },
  };
});
