import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@fic/domain": fileURLToPath(new URL("./packages/domain/src/index.ts", import.meta.url)),
      "@fic/providers": fileURLToPath(new URL("./packages/providers/src/index.ts", import.meta.url)),
      "@fic/workflow": fileURLToPath(new URL("./packages/workflow/src/index.ts", import.meta.url)),
    },
  },
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
});
