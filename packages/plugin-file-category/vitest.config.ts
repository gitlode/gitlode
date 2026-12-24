import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "@gitlode/plugin-file-category",
    environment: "node",
    include: ["test/**/*.test.ts"],
  },
});
