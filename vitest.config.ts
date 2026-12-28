import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

if (existsSync(".env")) process.loadEnvFile(".env");

const alias = { "@": fileURLToPath(new URL("./src", import.meta.url)) };

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: {
          name: "node",
          environment: "node",
          include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
          // One copy of graphql: without this Vite loads its development build for our imports
          // while Node loads the other one for Yoga and Pothos, and graphql refuses the mix.
          server: { deps: { inline: [/node_modules\/(graphql|@graphql-|@pothos|@envelop)/] } },
        },
      },
      {
        plugins: [react()],
        resolve: { alias },
        test: { name: "jsdom", environment: "jsdom", include: ["src/**/*.test.tsx"] },
      },
    ],
  },
});
