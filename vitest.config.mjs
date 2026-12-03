import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.mjs"],
    coverage: {
      include: ["api/_lib/core.mjs", "api/_lib/router.mjs", "api/_lib/auth.mjs"],
      thresholds: { lines: 80, functions: 80, branches: 70 },
    },
  },
});
