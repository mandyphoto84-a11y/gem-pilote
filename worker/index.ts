import { Hono } from "hono";
import { enTetesSecurite, verifierOrigine } from "./securite";
import { routesAuth } from "./auth/routes";
import { routesDonnees } from "./routes/donnees";
import { AccesRefuse, SaisieInvalide } from "./acces/porte";
import { servirInterface } from "./interface";

export type Env = {
  /** Base de données D1 (verrouillée UE). */
  DB: D1Database;
  /** Stockage de fichiers R2 (verrouillé UE). */
  FICHIERS: R2Bucket;
  /** Clé secrète (32 octets, base64url) pour chiffrer les secrets de double authentification. */
  CLE_CHIFFREMENT: string;
  /** Version de test uniquement : voir worker/auth/session.ts (modeEssaiActif). */
  MODE_ESSAI?: string;
};

/** L'API : toutes les adresses commencent par /api. */
const api = new Hono<{ Bindings: Env }>();
api.use("*", enTetesSecurite);
api.use("*", verifierOrigine);

/** Connexion, double authentification, mot de passe, déconnexion. */
api.route("/auth", routesAuth);

/** Vérification simple que le moteur répond. */
api.get("/sante", (c) => c.json({ ok: true, application: "GEM Pilote" }));

/** Vérifie que la base de données répond (aucune donnée renvoyée). */
api.get("/sante/base", async (c) => {
  const r = await c.env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
  return c.json({ base: r?.ok === 1 });
});

/** Données de l'application : connexion complète obligatoire, accès par la porte unique. */
api.route("/", routesDonnees);

/** Toute autre adresse de l'API : introuvable, sans détail technique. */
api.all("*", (c) => c.json({ erreur: "Introuvable" }, 404));

const app = new Hono<{ Bindings: Env }>();
app.route("/api", api);
app.get("*", servirInterface);
app.onError((err, c) => {
  if (err instanceof AccesRefuse) {
    return c.json({ erreur: err.statut === 404 ? "Introuvable" : "Accès refusé" }, err.statut);
  }
  if (err instanceof SaisieInvalide) return c.json({ erreur: err.message }, 400);
  // Aucune information technique n'est renvoyée à l'utilisateur.
  console.error(err);
  return c.json({ erreur: "Erreur interne" }, 500);
});

export default app;
