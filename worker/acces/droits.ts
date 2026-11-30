// Matrice des droits (cahier des charges, section 3). Fixe au jalon 1.
// Toute vérification de droit passe par ce fichier : c'est la seule source de vérité.
import type { Role } from "../../db/schema";

export const PERMISSIONS = [
  /** Voir les fiches des personnes du GEM. */
  "personnes:lire",
  /** Créer ou modifier les fiches des personnes du GEM. */
  "personnes:ecrire",
  /** Créer, réinitialiser, désactiver les comptes du GEM. */
  "comptes:gerer",
  /** Modifier les réglages du GEM. */
  "reglages:gerer",
  /** Créer des GEM et voir la liste des GEM (plateforme). Ne donne aucun accès aux personnes. */
  "plateforme:gerer",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const MATRICE: Record<Role, readonly Permission[]> = {
  // Gère la plateforme : aucun accès aux données des personnes.
  super_admin: ["plateforme:gerer"],
  // Responsable du GEM : tout dans son GEM.
  admin: ["personnes:lire", "personnes:ecrire", "comptes:gerer", "reglages:gerer"],
  // Salarié : personnes, présences, activités, journal, bilans.
  coordinateur: ["personnes:lire", "personnes:ecrire"],
  // Salarié : présences, activités, journal, transmissions, horaires (ajoutés aux jalons 2 et 3).
  animateur: [],
  // Appareil d'accueil : routes dédiées et limitées (jalon 3).
  tablette: [],
};

export function aLeDroit(role: Role, permission: Permission): boolean {
  return MATRICE[role].includes(permission);
}

/** Rôles qu'un administrateur de GEM peut attribuer (jamais super-administrateur). */
export const ROLES_ATTRIBUABLES: readonly Role[] = ["admin", "coordinateur", "animateur", "tablette"];
