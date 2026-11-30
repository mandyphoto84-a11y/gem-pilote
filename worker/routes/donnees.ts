// Adresses de l'application qui exigent une connexion complète.
// Elles ne touchent jamais la base de données directement : tout passe par la Porte.
import { Hono } from "hono";
import type { Env } from "../index";
import { exigerConnexion } from "../auth/routes";
import type { SessionChargee } from "../auth/session";
import { Porte, SaisieInvalide } from "../acces/porte";
import { ROLES } from "../../db/schema";
import { identifiantEmail, lireCorps, texteFacultatif, texteObligatoire } from "../validation";

type Vars = { session: SessionChargee; porte: Porte };

export const routesDonnees = new Hono<{ Bindings: Env; Variables: Vars }>();

routesDonnees.use("*", exigerConnexion);
routesDonnees.use("*", async (c, next) => {
  const s = c.get("session");
  c.set("porte", new Porte(c.env.DB, { userId: s.userId, gemId: s.gemId, role: s.role }));
  await next();
});

// ---------- Personnes ----------

routesDonnees.get("/personnes", async (c) => c.json(await c.get("porte").personnes.lister()));

routesDonnees.get("/personnes/:id", async (c) => c.json(await c.get("porte").personnes.lire(c.req.param("id"))));

routesDonnees.post("/personnes", async (c) => {
  const corps = await lireCorps(c);
  // Seuls prénom et nom sont lus : tout autre champ envoyé (dont un gem_id) est ignoré.
  const r = await c.get("porte").personnes.creer({
    prenom: texteObligatoire(corps.prenom, "prénom"),
    nom: texteFacultatif(corps.nom, "nom"),
  });
  return c.json(r, 201);
});

// ---------- Comptes du GEM ----------

routesDonnees.get("/comptes", async (c) => c.json(await c.get("porte").comptes.lister()));

routesDonnees.post("/comptes", async (c) => {
  const corps = await lireCorps(c);
  const role = corps.role;
  if (typeof role !== "string" || !(ROLES as readonly string[]).includes(role)) throw new SaisieInvalide("Rôle inconnu.");
  const r = await c.get("porte").comptes.creer({
    identifiant: identifiantEmail(corps.identifiant),
    nomAffiche: texteObligatoire(corps.nomAffiche, "nom affiché"),
    role: role as (typeof ROLES)[number],
  });
  return c.json(r, 201);
});

routesDonnees.post("/comptes/:id/reinitialiser-mot-de-passe", async (c) =>
  c.json(await c.get("porte").comptes.reinitialiserMotDePasse(c.req.param("id"))),
);

routesDonnees.post("/comptes/:id/reinitialiser-deux-facteurs", async (c) => {
  await c.get("porte").comptes.reinitialiserDeuxFacteurs(c.req.param("id"));
  return c.json({ ok: true });
});

routesDonnees.post("/comptes/:id/desactiver", async (c) => {
  await c.get("porte").comptes.changerActivation(c.req.param("id"), false);
  return c.json({ ok: true });
});

routesDonnees.post("/comptes/:id/reactiver", async (c) => {
  await c.get("porte").comptes.changerActivation(c.req.param("id"), true);
  return c.json({ ok: true });
});

// ---------- Plateforme (super-administrateur) ----------

routesDonnees.get("/plateforme/gems", async (c) => c.json(await c.get("porte").plateforme.listerGems()));

routesDonnees.post("/plateforme/gems", async (c) => {
  const corps = await lireCorps(c);
  const admin = (corps.admin ?? {}) as Record<string, unknown>;
  const r = await c.get("porte").plateforme.creerGem({
    nom: texteObligatoire(corps.nom, "nom du GEM", 120),
    adresse: texteFacultatif(corps.adresse, "adresse", 200),
    admin: { identifiant: identifiantEmail(admin.identifiant), nomAffiche: texteObligatoire(admin.nomAffiche, "nom affiché") },
  });
  return c.json(r, 201);
});
