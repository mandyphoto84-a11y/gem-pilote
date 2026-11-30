import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => {
      // Les tests utilisent une base locale temporaire, jamais la base en ligne.
      const migrations = await readD1Migrations(path.join(__dirname, "migrations"));
      return {
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            // Clé de chiffrement FICTIVE, réservée aux tests.
            CLE_CHIFFREMENT: "dGVzdC10ZXN0LXRlc3QtdGVzdC10ZXN0LXRlc3QtMDE",
            // Les tests vérifient la sécurité COMPLÈTE : le mode essai y est désactivé.
            MODE_ESSAI: "",
          },
        },
      };
    }),
  ],
  test: {
    include: ["test/**/*.test.ts"],
    setupFiles: ["./test/appliquer-migrations.ts"],
  },
});
