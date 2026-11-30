// Adresses de connexion : /api/auth/...
import { Hono, type Context, type MiddlewareHandler } from "hono";
import type { Env } from "../index";
import {
  EMPREINTE_FACTICE,
  brouillerMotDePasse,
  chiffrer,
  dechiffrer,
  nouveauSecretTotp,
  nouveauxCodesSecours,
  normaliserCodeSecours,
  sha256,
  verifierMotDePasse,
  verifierTotp,
} from "./crypto";
import { chargerSession, creerSession, etapeSuivante, modeEssaiActif, supprimerSession, type SessionChargee } from "./session";
import { journaliser } from "../audit";

type Vars = { session: SessionChargee };
type Ctx = Context<{ Bindings: Env; Variables: Vars }>;

/** Verrouillage temporaire : 5 échecs en 15 minutes bloquent le compte pendant 15 minutes. */
const ECHECS_MAX = 5;
const FENETRE_ECHECS_MS = 15 * 60 * 1000;
const LONGUEUR_MIN_MOT_DE_PASSE = 12;

const MSG_IDENTIFIANTS = "Identifiant ou mot de passe incorrect.";
const MSG_TROP_TENTATIVES = "Trop de tentatives. Réessayez dans 15 minutes.";

async function lireJson(c: Ctx): Promise<Record<string, unknown> | null> {
  try {
    const corps = await c.req.json();
    return corps && typeof corps === "object" && !Array.isArray(corps) ? (corps as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function texte(v: unknown, max: number): string | null {
  return typeof v === "string" && v.length > 0 && v.length <= max ? v : null;
}

async function tropDEchecs(c: Ctx, userId: string, action: string): Promise<boolean> {
  const depuis = new Date(Date.now() - FENETRE_ECHECS_MS).toISOString();
  const r = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE user_id = ? AND action = ? AND quand > ?")
    .bind(userId, action, depuis)
    .first<{ n: number }>();
  return (r?.n ?? 0) >= ECHECS_MAX;
}

/** Charge la connexion en cours (même incomplète). Refuse si aucune. */
const exigerSessionPartielle: MiddlewareHandler<{ Bindings: Env; Variables: Vars }> = async (c, next) => {
  const s = await chargerSession(c);
  if (!s) return c.json({ erreur: "Non connecté" }, 401);
  c.set("session", s);
  await next();
};

export const routesAuth = new Hono<{ Bindings: Env; Variables: Vars }>();

/** État de la connexion : utilisé par l'écran pour savoir quoi afficher. */
routesAuth.get("/etat", async (c) => {
  const s = await chargerSession(c);
  if (!s) return c.json({ connecte: false, modeEssai: modeEssaiActif(c.env) });
  const etape = etapeSuivante(s);
  if (etape !== "ok") return c.json({ connecte: true, etape, modeEssai: s.modeEssai });
  const g = s.gemId
    ? await c.env.DB.prepare("SELECT nom FROM gem WHERE id = ?").bind(s.gemId).first<{ nom: string }>()
    : null;
  return c.json({
    connecte: true,
    etape,
    modeEssai: s.modeEssai,
    utilisateur: { id: s.userId, nomAffiche: s.nomAffiche, role: s.role, gemId: s.gemId, gemNom: g?.nom ?? null },
  });
});

/** Étape 1 : identifiant et mot de passe. */
routesAuth.post("/connexion", async (c) => {
  const corps = await lireJson(c);
  const identifiant = texte(corps?.identifiant, 254)?.trim().toLowerCase();
  const motDePasse = texte(corps?.motDePasse, 200);
  if (!identifiant || !motDePasse) return c.json({ erreur: MSG_IDENTIFIANTS }, 400);

  const u = await c.env.DB.prepare(
    "SELECT id, gem_id, mot_de_passe_hash, actif FROM user WHERE identifiant = ?",
  )
    .bind(identifiant)
    .first<{ id: string; gem_id: string | null; mot_de_passe_hash: string; actif: number }>();

  if (!u) {
    // Même durée de calcul que pour un vrai compte : on ne révèle pas si le compte existe.
    await verifierMotDePasse(motDePasse, EMPREINTE_FACTICE);
    return c.json({ erreur: MSG_IDENTIFIANTS }, 401);
  }
  if (await tropDEchecs(c, u.id, "connexion_echec")) return c.json({ erreur: MSG_TROP_TENTATIVES }, 429);

  const ok = await verifierMotDePasse(motDePasse, u.mot_de_passe_hash);
  if (!ok || !u.actif) {
    await journaliser(c.env.DB, { gemId: u.gem_id, userId: u.id, action: "connexion_echec" });
    return c.json({ erreur: MSG_IDENTIFIANTS }, 401);
  }

  await creerSession(c, u.id, u.gem_id);
  await journaliser(c.env.DB, { gemId: u.gem_id, userId: u.id, action: "connexion" });
  const s = (await c.env.DB.prepare(
    "SELECT role, deux_facteurs_active, doit_changer_mot_de_passe, nom_affiche FROM user WHERE id = ?",
  )
    .bind(u.id)
    .first<{ role: SessionChargee["role"]; deux_facteurs_active: number; doit_changer_mot_de_passe: number; nom_affiche: string }>())!;
  const etape = etapeSuivante({
    id: "",
    userId: u.id,
    gemId: u.gem_id,
    role: s.role,
    nomAffiche: s.nom_affiche,
    deuxFacteursValide: false,
    deuxFacteursActive: Boolean(s.deux_facteurs_active),
    modeEssai: modeEssaiActif(c.env),
    doitChangerMotDePasse: Boolean(s.doit_changer_mot_de_passe),
  });
  return c.json({ etape });
});

/** Étape 2 : code à 6 chiffres, ou code de secours. */
routesAuth.post("/deux-facteurs", exigerSessionPartielle, async (c) => {
  const s = c.get("session");
  if (!s.deuxFacteursActive) return c.json({ erreur: "Double authentification non configurée" }, 409);
  if (s.deuxFacteursValide) return c.json({ etape: etapeSuivante(s) });
  if (await tropDEchecs(c, s.userId, "deux_facteurs_echec")) {
    await supprimerSession(c, s.id);
    return c.json({ erreur: MSG_TROP_TENTATIVES }, 429);
  }

  const corps = await lireJson(c);
  const code = texte(corps?.code, 20)?.replace(/\s/g, "");
  const codeSecours = texte(corps?.codeSecours, 20);
  const u = (await c.env.DB.prepare(
    "SELECT deux_facteurs_secret, deux_facteurs_dernier_pas, codes_secours FROM user WHERE id = ?",
  )
    .bind(s.userId)
    .first<{ deux_facteurs_secret: string; deux_facteurs_dernier_pas: number | null; codes_secours: string | null }>())!;

  let valide = false;
  if (code) {
    const secret = await dechiffrer(u.deux_facteurs_secret, c.env.CLE_CHIFFREMENT);
    const pas = await verifierTotp(secret, code, u.deux_facteurs_dernier_pas);
    if (pas !== null) {
      valide = true;
      await c.env.DB.prepare("UPDATE user SET deux_facteurs_dernier_pas = ? WHERE id = ?").bind(pas, s.userId).run();
    }
  } else if (codeSecours) {
    const empreinte = await sha256(normaliserCodeSecours(codeSecours));
    const restants: string[] = JSON.parse(u.codes_secours ?? "[]");
    if (restants.includes(empreinte)) {
      valide = true;
      // Un code de secours ne sert qu'une fois.
      await c.env.DB.prepare("UPDATE user SET codes_secours = ? WHERE id = ?")
        .bind(JSON.stringify(restants.filter((e) => e !== empreinte)), s.userId)
        .run();
      await journaliser(c.env.DB, { gemId: s.gemId, userId: s.userId, action: "code_secours_utilise" });
    }
  }

  if (!valide) {
    await journaliser(c.env.DB, { gemId: s.gemId, userId: s.userId, action: "deux_facteurs_echec" });
    return c.json({ erreur: "Code incorrect." }, 401);
  }
  await c.env.DB.prepare("UPDATE session SET deux_facteurs_valide = 1 WHERE id = ?").bind(s.id).run();
  return c.json({ etape: etapeSuivante({ ...s, deuxFacteursValide: true }) });
});

/** Première configuration de la double authentification : fournit le secret à scanner. */
routesAuth.post("/deux-facteurs/configurer", exigerSessionPartielle, async (c) => {
  const s = c.get("session");
  if (s.deuxFacteursActive) return c.json({ erreur: "Double authentification déjà configurée" }, 409);
  const secret = nouveauSecretTotp();
  await c.env.DB.prepare("UPDATE user SET deux_facteurs_secret = ? WHERE id = ?")
    .bind(await chiffrer(secret, c.env.CLE_CHIFFREMENT), s.userId)
    .run();
  const etiquette = encodeURIComponent(`GEM Pilote:${s.nomAffiche}`);
  return c.json({
    secret,
    uri: `otpauth://totp/${etiquette}?secret=${secret}&issuer=${encodeURIComponent("GEM Pilote")}&period=30&digits=6`,
  });
});

/** Activation : l'utilisateur saisit un premier code pour prouver que son téléphone est prêt. */
routesAuth.post("/deux-facteurs/activer", exigerSessionPartielle, async (c) => {
  const s = c.get("session");
  if (s.deuxFacteursActive) return c.json({ erreur: "Double authentification déjà configurée" }, 409);
  if (await tropDEchecs(c, s.userId, "deux_facteurs_echec")) return c.json({ erreur: MSG_TROP_TENTATIVES }, 429);
  const corps = await lireJson(c);
  const code = texte(corps?.code, 20)?.replace(/\s/g, "");
  const u = await c.env.DB.prepare("SELECT deux_facteurs_secret FROM user WHERE id = ?")
    .bind(s.userId)
    .first<{ deux_facteurs_secret: string | null }>();
  if (!u?.deux_facteurs_secret || !code) return c.json({ erreur: "Code incorrect." }, 400);

  const secret = await dechiffrer(u.deux_facteurs_secret, c.env.CLE_CHIFFREMENT);
  const pas = await verifierTotp(secret, code, null);
  if (pas === null) {
    await journaliser(c.env.DB, { gemId: s.gemId, userId: s.userId, action: "deux_facteurs_echec" });
    return c.json({ erreur: "Code incorrect." }, 401);
  }

  const codes = nouveauxCodesSecours();
  const empreintes = await Promise.all(codes.map((x) => sha256(normaliserCodeSecours(x))));
  await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE user SET deux_facteurs_active = 1, deux_facteurs_dernier_pas = ?, codes_secours = ? WHERE id = ?",
    ).bind(pas, JSON.stringify(empreintes), s.userId),
    c.env.DB.prepare("UPDATE session SET deux_facteurs_valide = 1 WHERE id = ?").bind(s.id),
  ]);
  await journaliser(c.env.DB, { gemId: s.gemId, userId: s.userId, action: "deux_facteurs_active" });
  // Les codes de secours ne sont montrés qu'une seule fois.
  return c.json({
    codesSecours: codes,
    etape: etapeSuivante({ ...s, deuxFacteursActive: true, deuxFacteursValide: true }),
  });
});

/** Changement de mot de passe (obligatoire après une réinitialisation par l'administrateur). */
routesAuth.post("/mot-de-passe", exigerSessionPartielle, async (c) => {
  const s = c.get("session");
  const etape = etapeSuivante(s);
  if (etape !== "ok" && etape !== "changer_mot_de_passe") return c.json({ erreur: "Connexion incomplète" }, 403);

  const corps = await lireJson(c);
  const actuel = texte(corps?.actuel, 200);
  const nouveau = texte(corps?.nouveau, 200);
  if (!actuel || !nouveau) return c.json({ erreur: "Champs manquants." }, 400);
  if (nouveau.length < LONGUEUR_MIN_MOT_DE_PASSE) {
    return c.json({ erreur: `Le mot de passe doit contenir au moins ${LONGUEUR_MIN_MOT_DE_PASSE} caractères.` }, 400);
  }
  if (nouveau === actuel) return c.json({ erreur: "Le nouveau mot de passe doit être différent." }, 400);

  const u = (await c.env.DB.prepare("SELECT mot_de_passe_hash FROM user WHERE id = ?")
    .bind(s.userId)
    .first<{ mot_de_passe_hash: string }>())!;
  if (!(await verifierMotDePasse(actuel, u.mot_de_passe_hash))) {
    return c.json({ erreur: "Mot de passe actuel incorrect." }, 401);
  }

  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE user SET mot_de_passe_hash = ?, doit_changer_mot_de_passe = 0 WHERE id = ?").bind(
      await brouillerMotDePasse(nouveau),
      s.userId,
    ),
    // Par sécurité, les autres connexions de ce compte sont fermées.
    c.env.DB.prepare("DELETE FROM session WHERE user_id = ? AND id <> ?").bind(s.userId, s.id),
  ]);
  await journaliser(c.env.DB, { gemId: s.gemId, userId: s.userId, action: "mot_de_passe_change" });
  return c.json({ etape: etapeSuivante({ ...s, doitChangerMotDePasse: false }) });
});

routesAuth.post("/deconnexion", async (c) => {
  const s = await chargerSession(c);
  if (s) await supprimerSession(c, s.id);
  return c.json({ ok: true });
});

/**
 * Protection des adresses de l'application : exige une connexion complète
 * (mot de passe + double authentification si nécessaire + mot de passe à jour).
 */
export const exigerConnexion: MiddlewareHandler<{ Bindings: Env; Variables: Vars }> = async (c, next) => {
  const s = await chargerSession(c);
  if (!s) return c.json({ erreur: "Non connecté" }, 401);
  if (etapeSuivante(s) !== "ok") return c.json({ erreur: "Connexion incomplète" }, 403);
  c.set("session", s);
  await next();
};
