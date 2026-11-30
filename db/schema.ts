// Schéma de la base de données (Drizzle) – jalon 1.
//
// Règles (cahier des charges, sections 2 et 4) :
// - toute table de données porte une colonne gem_id ;
// - aucun champ de santé, de situation sociale ou de diagnostic, même facultatif ;
// - chaque champ doit être justifié par un besoin de fonctionnement du GEM.

import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const maintenant = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

/** Les rôles possibles (matrice fixe du jalon 1, cahier des charges section 3). */
export const ROLES = ["super_admin", "admin", "coordinateur", "animateur", "tablette"] as const;
export type Role = (typeof ROLES)[number];

/** Un GEM : chaque GEM a ses données isolées et ses propres réglages. */
export const gem = sqliteTable("gem", {
  id: text("id").primaryKey(),
  nom: text("nom").notNull(),
  adresse: text("adresse"),
  /** Réglages du GEM (section 9), au format JSON. Complétés aux jalons suivants. */
  reglages: text("reglages", { mode: "json" }).notNull().default(sql`'{}'`),
  creeLe: text("cree_le").notNull().default(maintenant),
});

/**
 * Un compte de connexion.
 * gem_id est vide uniquement pour le super-administrateur, qui gère la plateforme
 * mais n'appartient à aucun GEM (et n'a pas accès aux données des personnes).
 */
export const user = sqliteTable(
  "user",
  {
    id: text("id").primaryKey(),
    gemId: text("gem_id").references(() => gem.id),
    /** Identifiant de connexion (e-mail). Pour la tablette : un identifiant d'appareil. */
    identifiant: text("identifiant").notNull(),
    /** Nom affiché dans l'application (« Bonjour Marie »). */
    nomAffiche: text("nom_affiche").notNull(),
    role: text("role", { enum: ROLES }).notNull(),
    /** Mot de passe brouillé (jamais le mot de passe lui-même). */
    motDePasseHash: text("mot_de_passe_hash").notNull(),
    /** Double authentification : secret chiffré, et indicateur d'activation. */
    deuxFacteursSecret: text("deux_facteurs_secret"),
    deuxFacteursActive: integer("deux_facteurs_active", { mode: "boolean" }).notNull().default(false),
    /** Dernier code à 6 chiffres accepté (son « pas » de 30 s) : empêche de réutiliser le même code. */
    deuxFacteursDernierPas: integer("deux_facteurs_dernier_pas"),
    /** Codes de secours brouillés, au format JSON. */
    codesSecours: text("codes_secours", { mode: "json" }),
    /** Après une réinitialisation par l'administrateur, le mot de passe doit être changé. */
    doitChangerMotDePasse: integer("doit_changer_mot_de_passe", { mode: "boolean" }).notNull().default(false),
    actif: integer("actif", { mode: "boolean" }).notNull().default(true),
    creeLe: text("cree_le").notNull().default(maintenant),
  },
  (t) => [
    uniqueIndex("user_identifiant_unique").on(t.identifiant),
    index("user_gem_idx").on(t.gemId),
    // Garde-fou dans la base : seuls les rôles connus sont acceptés.
    check("user_role_valide", sql.raw(`role IN (${ROLES.map((r) => `'${r}'`).join(", ")})`)),
    // Garde-fou : seul le super-administrateur n'a pas de GEM ; tous les autres en ont un.
    check(
      "user_gem_selon_role",
      sql`(role = 'super_admin' AND gem_id IS NULL) OR (role <> 'super_admin' AND gem_id IS NOT NULL)`,
    ),
  ],
);

/** Une connexion en cours. Seule une empreinte du jeton est stockée, jamais le jeton lui-même. */
export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    gemId: text("gem_id").references(() => gem.id),
    /** Vrai une fois le code de double authentification validé. */
    deuxFacteursValide: integer("deux_facteurs_valide", { mode: "boolean" }).notNull().default(false),
    creeLe: text("cree_le").notNull().default(maintenant),
    derniereActivite: text("derniere_activite").notNull().default(maintenant),
    expireLe: text("expire_le").notNull(),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

/**
 * Journal d'audit : qui a consulté ou modifié quelles données sensibles.
 * Il ne contient jamais les données elles-mêmes, seulement des identifiants.
 */
export const auditLog = sqliteTable(
  "audit_log",
  {
    id: text("id").primaryKey(),
    gemId: text("gem_id").references(() => gem.id),
    userId: text("user_id").references(() => user.id),
    /** Par exemple : « consultation », « modification », « connexion ». */
    action: text("action").notNull(),
    /** Type de la donnée concernée, par exemple « person ». */
    cibleType: text("cible_type"),
    cibleId: text("cible_id"),
    quand: text("quand").notNull().default(maintenant),
  },
  (t) => [index("audit_gem_quand_idx").on(t.gemId, t.quand)],
);

/**
 * Une personne accueillie (version minimale du jalon 1, pour tester l'isolation entre GEM).
 * Les autres champs prévus (section 4) seront ajoutés au jalon 2.
 */
export const person = sqliteTable(
  "person",
  {
    id: text("id").primaryKey(),
    gemId: text("gem_id")
      .notNull()
      .references(() => gem.id),
    prenom: text("prenom").notNull(),
    nom: text("nom"),
    creeLe: text("cree_le").notNull().default(maintenant),
  },
  (t) => [index("person_gem_idx").on(t.gemId)],
);
