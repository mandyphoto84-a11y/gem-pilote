// LA PORTE UNIQUE d'accès aux données (cahier des charges, sections 4 et 10).
//
// Toute lecture ou écriture de données d'un GEM passe par ici. La porte :
//   1. vérifie le droit du rôle (matrice de droits.ts) ;
//   2. ajoute TOUJOURS le filtre « gem_id = GEM de la personne connectée » ;
//   3. ignore tout gem_id fourni par l'utilisateur (il vient uniquement de la session).
//
// Les adresses de l'API n'accèdent jamais directement à la base de données :
// elles reçoivent une Porte et ne peuvent faire que ce qu'elle propose.

import { and, asc, eq, ne } from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { gem, person, session, user, type Role } from "../../db/schema";
import { brouillerMotDePasse, versBase32, octetsAleatoires } from "../auth/crypto";
import { journaliser } from "../audit";
import { aLeDroit, ROLES_ATTRIBUABLES, type Permission } from "./droits";

/** Erreur de droit : transformée en réponse 403 (ou 404 pour ne pas révéler l'existence d'une donnée). */
export class AccesRefuse extends Error {
  constructor(public statut: 403 | 404 = 403) {
    super("Accès refusé");
  }
}

/** Erreur de saisie : transformée en réponse 400 avec un message compréhensible. */
export class SaisieInvalide extends Error {}

export type Identite = { userId: string; gemId: string | null; role: Role };

/** Mot de passe provisoire lisible (16 caractères), à changer à la première connexion. */
function motDePasseProvisoire(): string {
  return versBase32(octetsAleatoires(10)).slice(0, 16).replace(/(.{4})(?=.)/g, "$1-");
}

export class Porte {
  private db: DrizzleD1Database;

  constructor(
    private d1: D1Database,
    private qui: Identite,
  ) {
    this.db = drizzle(d1);
  }

  private exiger(permission: Permission) {
    if (!aLeDroit(this.qui.role, permission)) throw new AccesRefuse(403);
  }

  /** Le GEM de la personne connectée. Seule source du gem_id utilisé dans les requêtes. */
  private get gemId(): string {
    if (!this.qui.gemId) throw new AccesRefuse(403);
    return this.qui.gemId;
  }

  private journal(action: string, cibleType?: string, cibleId?: string) {
    return journaliser(this.d1, { gemId: this.qui.gemId, userId: this.qui.userId, action, cibleType, cibleId });
  }

  // ------------------------------------------------------------------
  // Personnes (version minimale du jalon 1 : prénom et nom)
  // ------------------------------------------------------------------

  readonly personnes = {
    lister: async () => {
      this.exiger("personnes:lire");
      return this.db
        .select({ id: person.id, prenom: person.prenom, nom: person.nom })
        .from(person)
        .where(eq(person.gemId, this.gemId))
        .orderBy(asc(person.prenom));
    },

    lire: async (id: string) => {
      this.exiger("personnes:lire");
      const [p] = await this.db
        .select({ id: person.id, prenom: person.prenom, nom: person.nom })
        .from(person)
        .where(and(eq(person.id, id), eq(person.gemId, this.gemId)));
      // Une fiche d'un autre GEM est « introuvable » : on ne révèle pas qu'elle existe.
      if (!p) throw new AccesRefuse(404);
      return p;
    },

    creer: async (donnees: { prenom: string; nom: string | null }) => {
      this.exiger("personnes:ecrire");
      const id = crypto.randomUUID();
      await this.db.insert(person).values({ id, gemId: this.gemId, prenom: donnees.prenom, nom: donnees.nom });
      await this.journal("personne_creee", "person", id);
      return { id };
    },
  };

  // ------------------------------------------------------------------
  // Comptes du GEM (réservé à l'administrateur du GEM)
  // ------------------------------------------------------------------

  readonly comptes = {
    lister: async () => {
      this.exiger("comptes:gerer");
      return this.db
        .select({
          id: user.id,
          identifiant: user.identifiant,
          nomAffiche: user.nomAffiche,
          role: user.role,
          actif: user.actif,
          deuxFacteursActive: user.deuxFacteursActive,
        })
        .from(user)
        .where(eq(user.gemId, this.gemId))
        .orderBy(asc(user.nomAffiche));
    },

    creer: async (donnees: { identifiant: string; nomAffiche: string; role: Role }) => {
      this.exiger("comptes:gerer");
      if (!ROLES_ATTRIBUABLES.includes(donnees.role)) throw new SaisieInvalide("Rôle non autorisé.");
      const [existant] = await this.db.select({ id: user.id }).from(user).where(eq(user.identifiant, donnees.identifiant));
      if (existant) throw new SaisieInvalide("Cet identifiant est déjà utilisé.");
      const id = crypto.randomUUID();
      const provisoire = motDePasseProvisoire();
      await this.db.insert(user).values({
        id,
        gemId: this.gemId,
        identifiant: donnees.identifiant,
        nomAffiche: donnees.nomAffiche,
        role: donnees.role,
        motDePasseHash: await brouillerMotDePasse(provisoire),
        doitChangerMotDePasse: true,
      });
      await this.journal("compte_cree", "user", id);
      // Le mot de passe provisoire n'est montré qu'une fois, à l'administrateur, qui le transmet en main propre.
      return { id, motDePasseProvisoire: provisoire };
    },

    /** Mot de passe oublié : l'administrateur génère un mot de passe provisoire (pas d'e-mail automatique). */
    reinitialiserMotDePasse: async (id: string) => {
      this.exiger("comptes:gerer");
      await this.compteDuGem(id);
      const provisoire = motDePasseProvisoire();
      await this.db
        .update(user)
        .set({ motDePasseHash: await brouillerMotDePasse(provisoire), doitChangerMotDePasse: true })
        .where(and(eq(user.id, id), eq(user.gemId, this.gemId)));
      await this.db.delete(session).where(eq(session.userId, id));
      await this.journal("mot_de_passe_reinitialise", "user", id);
      return { motDePasseProvisoire: provisoire };
    },

    /** Téléphone perdu et codes de secours perdus : la double authentification sera reconfigurée. */
    reinitialiserDeuxFacteurs: async (id: string) => {
      this.exiger("comptes:gerer");
      await this.compteDuGem(id);
      await this.db
        .update(user)
        .set({ deuxFacteursActive: false, deuxFacteursSecret: null, codesSecours: null, deuxFacteursDernierPas: null })
        .where(and(eq(user.id, id), eq(user.gemId, this.gemId)));
      await this.db.delete(session).where(eq(session.userId, id));
      await this.journal("deux_facteurs_reinitialise", "user", id);
    },

    changerActivation: async (id: string, actif: boolean) => {
      this.exiger("comptes:gerer");
      if (id === this.qui.userId) throw new SaisieInvalide("Vous ne pouvez pas désactiver votre propre compte.");
      await this.compteDuGem(id);
      await this.db.update(user).set({ actif }).where(and(eq(user.id, id), eq(user.gemId, this.gemId)));
      if (!actif) await this.db.delete(session).where(eq(session.userId, id));
      await this.journal(actif ? "compte_reactive" : "compte_desactive", "user", id);
    },
  };

  /** Vérifie qu'un compte appartient au GEM de la personne connectée ; sinon « introuvable ». */
  private async compteDuGem(id: string) {
    const [u] = await this.db
      .select({ id: user.id })
      .from(user)
      .where(and(eq(user.id, id), eq(user.gemId, this.gemId), ne(user.role, "super_admin")));
    if (!u) throw new AccesRefuse(404);
  }

  // ------------------------------------------------------------------
  // Plateforme (super-administrateur) : GEM uniquement, jamais les personnes
  // ------------------------------------------------------------------

  readonly plateforme = {
    listerGems: async () => {
      this.exiger("plateforme:gerer");
      return this.db.select({ id: gem.id, nom: gem.nom, creeLe: gem.creeLe }).from(gem).orderBy(asc(gem.nom));
    },

    /** Crée un GEM et son premier administrateur (mot de passe provisoire à transmettre en main propre). */
    creerGem: async (donnees: { nom: string; adresse: string | null; admin: { identifiant: string; nomAffiche: string } }) => {
      this.exiger("plateforme:gerer");
      const [existant] = await this.db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.identifiant, donnees.admin.identifiant));
      if (existant) throw new SaisieInvalide("Cet identifiant est déjà utilisé.");
      const gemId = crypto.randomUUID();
      const adminId = crypto.randomUUID();
      const provisoire = motDePasseProvisoire();
      await this.db.batch([
        this.db.insert(gem).values({ id: gemId, nom: donnees.nom, adresse: donnees.adresse }),
        this.db.insert(user).values({
          id: adminId,
          gemId,
          identifiant: donnees.admin.identifiant,
          nomAffiche: donnees.admin.nomAffiche,
          role: "admin",
          motDePasseHash: await brouillerMotDePasse(provisoire),
          doitChangerMotDePasse: true,
        }),
      ]);
      await journaliser(this.d1, { gemId, userId: this.qui.userId, action: "gem_cree", cibleType: "gem", cibleId: gemId });
      return { gemId, adminId, motDePasseProvisoire: provisoire };
    },
  };
}
