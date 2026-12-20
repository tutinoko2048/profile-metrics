import { defineConfig } from "vite-plus";

export default defineConfig({
  lint: {
    ignorePatterns: ["test/fixtures/**", "test/__snapshots__/**"],
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
  fmt: {
    ignorePatterns: ["test/fixtures/**", "test/__snapshots__/**", "pnpm-lock.yaml"],
  },
});
