// Connexions (sessions) : création, lecture, expiration, cookie.
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Role } from "../../db/schema";
import { jetonAleatoire, sha256 } from "./crypto";

/** Déconnexion automatique après 30 minutes d'inactivité (décision du 30/11/2026). */
export const INACTIVITE_MAX_MS = 30 * 60 * 1000;
/** Durée maximale d'une connexion, même active : 12 heures. */
export const DUREE_MAX_MS = 12 * 60 * 60 * 1000;
/** Délai pour saisir le code de double authentification après le mot de passe : 10 minutes. */
export const DELAI_DEUX_FACTEURS_MS = 10 * 60 * 1000;

/** Préfixe « __Host- » : le navigateur exige HTTPS et interdit tout partage avec un autre site. */
export const NOM_COOKIE = "__Host-gem_session";

/**
 * MODE ESSAI : désactive la double authentification, UNIQUEMENT sur la version de test
 * qui ne contient que des données fictives (décision du 30/11/2026).
 * Il faut cette valeur exacte : une faute de frappe ou une absence laisse la sécurité complète.
 * La version réelle (production) ne doit JAMAIS définir MODE_ESSAI.
 */
export const VALEUR_MODE_ESSAI = "oui-donnees-fictives-uniquement";

export function modeEssaiActif(env: { MODE_ESSAI?: string }): boolean {
  return env.MODE_ESSAI === VALEUR_MODE_ESSAI;
}

/** Rôles pour lesquels la double authentification est obligatoire. */
export const ROLES_DEUX_FACTEURS: readonly Role[] = ["super_admin", "admin", "coordinateur"];

type AvecDB = { Bindings: { DB: D1Database } };

export type SessionChargee = {
  id: string;
  userId: string;
  gemId: string | null;
  role: Role;
  nomAffiche: string;
  deuxFacteursValide: boolean;
  deuxFacteursActive: boolean;
  /** Mode essai (version de test, données fictives) : double authentification désactivée. */
  modeEssai: boolean;
  doitChangerMotDePasse: boolean;
};

export async function creerSession<E extends AvecDB>(c: Context<E>, userId: string, gemId: string | null) {
  const jeton = jetonAleatoire();
  const id = await sha256(jeton);
  const maintenant = Date.now();
  await c.env.DB.prepare(
    "INSERT INTO session (id, user_id, gem_id, deux_facteurs_valide, cree_le, derniere_activite, expire_le) VALUES (?, ?, ?, 0, ?, ?, ?)",
  )
    .bind(
      id,
      userId,
      gemId,
      new Date(maintenant).toISOString(),
      new Date(maintenant).toISOString(),
      new Date(maintenant + DUREE_MAX_MS).toISOString(),
    )
    .run();
  setCookie(c, NOM_COOKIE, jeton, {
    httpOnly: true,
    secure: true,
    sameSite: "Strict",
    path: "/",
    maxAge: DUREE_MAX_MS / 1000,
  });
  return id;
}

/** Lit la connexion à partir du cookie. Renvoie null si absente, expirée ou inactive depuis trop longtemps. */
export async function chargerSession<E extends AvecDB>(c: Context<E>): Promise<SessionChargee | null> {
  const jeton = getCookie(c, NOM_COOKIE);
  if (!jeton) return null;
  const id = await sha256(jeton);
  const r = await c.env.DB.prepare(
    `SELECT s.id, s.user_id, s.gem_id, s.deux_facteurs_valide, s.cree_le, s.derniere_activite, s.expire_le,
            u.role, u.nom_affiche, u.actif, u.deux_facteurs_active, u.doit_changer_mot_de_passe, u.gem_id AS user_gem_id
       FROM session s JOIN user u ON u.id = s.user_id
      WHERE s.id = ?`,
  )
    .bind(id)
    .first<Record<string, unknown>>();
  if (!r) return null;

  const maintenant = Date.now();
  const inactif = maintenant - Date.parse(String(r.derniere_activite)) > INACTIVITE_MAX_MS;
  const expire = maintenant > Date.parse(String(r.expire_le));
  const deuxFacteursTropTard =
    !r.deux_facteurs_valide && maintenant - Date.parse(String(r.cree_le)) > DELAI_DEUX_FACTEURS_MS;
  // Sécurité : la session doit correspondre au GEM actuel du compte, et le compte doit être actif.
  const incoherent = !r.actif || r.gem_id !== r.user_gem_id;
  if (inactif || expire || deuxFacteursTropTard || incoherent) {
    await c.env.DB.prepare("DELETE FROM session WHERE id = ?").bind(id).run();
    deleteCookie(c, NOM_COOKIE, { path: "/", secure: true });
    return null;
  }

  await c.env.DB.prepare("UPDATE session SET derniere_activite = ? WHERE id = ?")
    .bind(new Date(maintenant).toISOString(), id)
    .run();

  return {
    id,
    userId: String(r.user_id),
    gemId: (r.gem_id as string | null) ?? null,
    role: r.role as Role,
    nomAffiche: String(r.nom_affiche),
    deuxFacteursValide: Boolean(r.deux_facteurs_valide),
    deuxFacteursActive: Boolean(r.deux_facteurs_active),
    modeEssai: modeEssaiActif(c.env as { MODE_ESSAI?: string }),
    doitChangerMotDePasse: Boolean(r.doit_changer_mot_de_passe),
  };
}

export async function supprimerSession<E extends AvecDB>(c: Context<E>, id: string) {
  await c.env.DB.prepare("DELETE FROM session WHERE id = ?").bind(id).run();
  deleteCookie(c, NOM_COOKIE, { path: "/", secure: true });
}

/**
 * Ce que l'utilisateur doit encore faire avant d'accéder à l'application.
 * « ok » : connexion complète.
 */
export function etapeSuivante(s: SessionChargee): "ok" | "deux_facteurs" | "configurer_deux_facteurs" | "changer_mot_de_passe" {
  const exigeDeuxFacteurs = !s.modeEssai && (ROLES_DEUX_FACTEURS.includes(s.role) || s.deuxFacteursActive);
  if (exigeDeuxFacteurs && !s.deuxFacteursValide) {
    return s.deuxFacteursActive ? "deux_facteurs" : "configurer_deux_facteurs";
  }
  if (s.doitChangerMotDePasse) return "changer_mot_de_passe";
  return "ok";
}
