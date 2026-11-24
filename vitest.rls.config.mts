import { defineConfig } from "vitest/config";

/** Integration tests against the hosted Supabase project. Run through `npm run test:rls`. */
export default defineConfig({
  test: {
    environment: "node",
    include: ["supabase/tests/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
