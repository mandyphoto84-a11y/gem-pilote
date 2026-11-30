import { Hono } from "hono";
import { enTetesSecurite } from "./securite";

export type Env = Record<string, never>;

const app = new Hono<{ Bindings: Env }>().basePath("/api");

app.use("*", enTetesSecurite);

/** Vérification simple que le moteur répond. */
app.get("/sante", (c) => c.json({ ok: true, application: "GEM Pilote" }));

/** Toute autre adresse de l'API : introuvable, sans détail technique. */
app.notFound((c) => c.json({ erreur: "Introuvable" }, 404));
app.onError((_err, c) => c.json({ erreur: "Erreur interne" }, 500));

export default app;
