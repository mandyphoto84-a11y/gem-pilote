import { applyD1Migrations, env } from "cloudflare:test";

// Avant les tests : crée les tableaux dans la base locale temporaire.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
