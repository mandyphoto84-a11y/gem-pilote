import { Hono } from "hono";
import { enTetesSecurite } from "./securite";
import { servirInterface } from "./interface";

export type Env = {
  /** Base de données D1 (verrouillée UE). */
  DB: D1Database;
  /** Stockage de fichiers R2 (verrouillé UE). */
  FICHIERS: R2Bucket;
};

/** L'API : toutes les adresses commencent par /api. */
const api = new Hono<{ Bindings: Env }>();
api.use("*", enTetesSecurite);

/** Vérification simple que le moteur répond. */
api.get("/sante", (c) => c.json({ ok: true, application: "GEM Pilote" }));

/** Vérifie que la base de données répond (aucune donnée renvoyée). */
api.get("/sante/base", async (c) => {
  const r = await c.env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
  return c.json({ base: r?.ok === 1 });
});

/** Toute autre adresse de l'API : introuvable, sans détail technique. */
api.all("*", (c) => c.json({ erreur: "Introuvable" }, 404));

const app = new Hono<{ Bindings: Env }>();
app.route("/api", api);
app.get("*", servirInterface);
app.onError((_err, c) => c.json({ erreur: "Erreur interne" }, 500));

export default app;
