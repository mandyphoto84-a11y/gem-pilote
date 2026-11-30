// Tests des rôles et de l'isolation entre GEM (critère d'acceptation du jalon 1 :
// « un utilisateur d'un GEM ne peut lire aucune donnée d'un autre GEM »).
import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { Client, connecterComplet } from "./outils/client";
import { GEM_A, GEM_B, MDP, creerCompte, viderBase } from "./outils/donnees-fictives";

let comptes: Record<string, Client>;

beforeEach(async () => {
  await viderBase();
  // Deux GEM fictifs, avec un compte de chaque rôle.
  for (const [g, suffixe] of [[GEM_A, "a"], [GEM_B, "b"]] as const) {
    for (const role of ["admin", "coordinateur", "animateur", "tablette"]) {
      await creerCompte({ id: `${role}-${suffixe}`, gemId: g, role });
    }
  }
  await creerCompte({ id: "superadmin", gemId: null, role: "super_admin" });
  await env.DB.prepare(
    "INSERT INTO person (id, gem_id, prenom, nom) VALUES ('p-a1', ?, 'Alix', 'Martin'), ('p-a2', ?, 'Basile', 'Durand'), ('p-b1', ?, 'Camille', 'Petit')",
  )
    .bind(GEM_A, GEM_A, GEM_B)
    .run();
  comptes = {};
  for (const id of ["admin-a", "coordinateur-a", "animateur-a", "tablette-a", "admin-b", "superadmin"]) {
    comptes[id] = await connecterComplet(id, MDP);
  }
});

describe("Sans connexion", () => {
  it("aucune donnée n'est accessible", async () => {
    const c = new Client();
    for (const chemin of ["/api/personnes", "/api/personnes/p-a1", "/api/comptes", "/api/plateforme/gems"]) {
      expect((await c.get(chemin)).statut, chemin).toBe(401);
    }
  });
});

describe("Adresse inconnue", () => {
  it("connecté, une adresse inconnue renvoie « Introuvable », sans détail", async () => {
    const r = await comptes["admin-a"].get("/api/nimporte-quoi");
    expect(r.statut).toBe(404);
    expect(r.json).toEqual({ erreur: "Introuvable" });
  });
});

describe("Matrice des droits", () => {
  it("personnes : visibles par l'administrateur et le coordinateur seulement", async () => {
    expect((await comptes["admin-a"].get("/api/personnes")).statut).toBe(200);
    expect((await comptes["coordinateur-a"].get("/api/personnes")).statut).toBe(200);
    expect((await comptes["animateur-a"].get("/api/personnes")).statut).toBe(403);
    expect((await comptes["tablette-a"].get("/api/personnes")).statut).toBe(403);
    expect((await comptes["superadmin"].get("/api/personnes")).statut).toBe(403);
  });

  it("le super-administrateur ne voit aucune fiche, même en connaissant son identifiant", async () => {
    expect((await comptes["superadmin"].get("/api/personnes/p-a1")).statut).toBe(403);
  });

  it("comptes : gérés par l'administrateur seulement", async () => {
    expect((await comptes["admin-a"].get("/api/comptes")).statut).toBe(200);
    for (const id of ["coordinateur-a", "animateur-a", "tablette-a", "superadmin"]) {
      expect((await comptes[id].get("/api/comptes")).statut, id).toBe(403);
    }
  });

  it("plateforme : réservée au super-administrateur", async () => {
    expect((await comptes["superadmin"].get("/api/plateforme/gems")).statut).toBe(200);
    for (const id of ["admin-a", "coordinateur-a", "animateur-a", "tablette-a"]) {
      expect((await comptes[id].get("/api/plateforme/gems")).statut, id).toBe(403);
    }
  });

  it("la tablette n'a accès à aucune donnée au jalon 1", async () => {
    const t = comptes["tablette-a"];
    for (const chemin of ["/api/personnes", "/api/personnes/p-a1", "/api/comptes", "/api/plateforme/gems"]) {
      expect((await t.get(chemin)).statut, chemin).toBe(403);
    }
    expect((await t.post("/api/personnes", { prenom: "Test" })).statut).toBe(403);
  });
});

describe("Isolation entre GEM (critère d'acceptation du jalon 1)", () => {
  it("la liste des personnes ne contient que celles de son GEM", async () => {
    const a = await comptes["admin-a"].get("/api/personnes");
    expect(a.json.map((p: { id: string }) => p.id).sort()).toEqual(["p-a1", "p-a2"]);
    const b = await comptes["admin-b"].get("/api/personnes");
    expect(b.json.map((p: { id: string }) => p.id)).toEqual(["p-b1"]);
  });

  it("une fiche d'un autre GEM est introuvable, même avec son identifiant exact", async () => {
    const r = await comptes["admin-a"].get("/api/personnes/p-b1");
    expect(r.statut).toBe(404);
    expect(JSON.stringify(r.json)).not.toContain("Camille");
    expect((await comptes["coordinateur-a"].get("/api/personnes/p-b1")).statut).toBe(404);
  });

  it("un gem_id envoyé dans les données est ignoré : la fiche est créée dans son propre GEM", async () => {
    const r = await comptes["admin-a"].post("/api/personnes", { prenom: "Intrus", gem_id: GEM_B, gemId: GEM_B });
    expect(r.statut).toBe(201);
    const ligne = await env.DB.prepare("SELECT gem_id FROM person WHERE id = ?").bind(r.json.id).first<{ gem_id: string }>();
    expect(ligne!.gem_id).toBe(GEM_A);
    const b = await comptes["admin-b"].get("/api/personnes");
    expect(JSON.stringify(b.json)).not.toContain("Intrus");
  });

  it("la liste des comptes ne contient que ceux de son GEM", async () => {
    const r = await comptes["admin-a"].get("/api/comptes");
    const ids = r.json.map((u: { id: string }) => u.id).sort();
    expect(ids).toEqual(["admin-a", "animateur-a", "coordinateur-a", "tablette-a"]);
  });

  it("un administrateur ne peut agir sur aucun compte d'un autre GEM", async () => {
    const a = comptes["admin-a"];
    for (const action of ["reinitialiser-mot-de-passe", "reinitialiser-deux-facteurs", "desactiver", "reactiver"]) {
      expect((await a.post(`/api/comptes/animateur-b/${action}`)).statut, action).toBe(404);
    }
    // Le compte de l'autre GEM est intact.
    const u = await env.DB.prepare("SELECT actif, doit_changer_mot_de_passe FROM user WHERE id = 'animateur-b'").first();
    expect(u).toEqual({ actif: 1, doit_changer_mot_de_passe: 0 });
  });

  it("un administrateur ne peut pas agir sur le super-administrateur", async () => {
    expect((await comptes["admin-a"].post("/api/comptes/superadmin/desactiver")).statut).toBe(404);
  });
});

describe("Gestion des comptes par l'administrateur", () => {
  it("crée un compte avec un mot de passe provisoire, à changer à la première connexion", async () => {
    const r = await comptes["admin-a"].post("/api/comptes", {
      identifiant: "Nouvel.Animateur@Exemple.test",
      nomAffiche: "Nouvel animateur",
      role: "tablette",
      gemId: GEM_B,
    });
    expect(r.statut).toBe(201);
    const u = await env.DB.prepare("SELECT gem_id, identifiant FROM user WHERE id = ?").bind(r.json.id).first();
    expect(u).toEqual({ gem_id: GEM_A, identifiant: "nouvel.animateur@exemple.test" });
    const c = new Client();
    const cx = await c.post("/api/auth/connexion", {
      identifiant: "nouvel.animateur@exemple.test",
      motDePasse: r.json.motDePasseProvisoire,
    });
    expect(cx.json.etape).toBe("changer_mot_de_passe");
  });

  it("ne propose plus que « Compte du GEM » (admin) et « Tablette » : coordinateur et animateur refusés", async () => {
    const a = comptes["admin-a"];
    for (const role of ["coordinateur", "animateur"]) {
      expect((await a.post("/api/comptes", { identifiant: `${role}-x@exemple.test`, nomAffiche: "X", role })).statut, role).toBe(400);
    }
    expect((await a.post("/api/comptes", { identifiant: "gem2@exemple.test", nomAffiche: "Compte du GEM", role: "admin" })).statut).toBe(201);
  });

  it("refuse de créer un super-administrateur, un rôle inconnu ou un identifiant déjà pris", async () => {
    const a = comptes["admin-a"];
    expect((await a.post("/api/comptes", { identifiant: "x@exemple.test", nomAffiche: "X", role: "super_admin" })).statut).toBe(400);
    expect((await a.post("/api/comptes", { identifiant: "x@exemple.test", nomAffiche: "X", role: "pirate" })).statut).toBe(400);
    expect((await a.post("/api/comptes", { identifiant: "animateur-b@exemple.test", nomAffiche: "X", role: "tablette" })).statut).toBe(400);
  });

  it("refuse une saisie invalide avec un message clair", async () => {
    const r = await comptes["admin-a"].post("/api/comptes", { identifiant: "pas-un-email", nomAffiche: "X", role: "tablette" });
    expect(r.statut).toBe(400);
    expect(r.json.erreur).toContain("adresse e-mail");
  });

  it("réinitialise un mot de passe : l'ancienne connexion est fermée, le nouveau est provisoire", async () => {
    const anim = await connecterComplet("animateur-a", MDP);
    const r = await comptes["admin-a"].post("/api/comptes/animateur-a/reinitialiser-mot-de-passe");
    expect(r.statut).toBe(200);
    expect((await anim.get("/api/auth/etat")).json.connecte).toBe(false);
    expect((await new Client().connexion("animateur-a", MDP)).statut).toBe(401);
    expect((await new Client().connexion("animateur-a", r.json.motDePasseProvisoire)).json.etape).toBe("changer_mot_de_passe");
  });

  it("désactive un compte : il ne peut plus se connecter", async () => {
    expect((await comptes["admin-a"].post("/api/comptes/animateur-a/desactiver")).statut).toBe(200);
    expect((await new Client().connexion("animateur-a", MDP)).statut).toBe(401);
    expect((await comptes["admin-a"].post("/api/comptes/animateur-a/reactiver")).statut).toBe(200);
    expect((await new Client().connexion("animateur-a", MDP)).json.etape).toBe("ok");
  });

  it("un administrateur ne peut pas désactiver son propre compte", async () => {
    expect((await comptes["admin-a"].post("/api/comptes/admin-a/desactiver")).statut).toBe(400);
  });

  it("réinitialise la double authentification (téléphone perdu)", async () => {
    expect((await comptes["admin-a"].post("/api/comptes/coordinateur-a/reinitialiser-deux-facteurs")).statut).toBe(200);
    expect((await new Client().connexion("coordinateur-a", MDP)).json.etape).toBe("configurer_deux_facteurs");
  });
});

describe("Plateforme (super-administrateur)", () => {
  it("crée un GEM et son premier administrateur, qui ne voit que son nouveau GEM", async () => {
    const r = await comptes["superadmin"].post("/api/plateforme/gems", {
      nom: "GEM de la Gare (fictif)",
      admin: { identifiant: "responsable@gare.exemple.test", nomAffiche: "Responsable Gare" },
    });
    expect(r.statut).toBe(201);
    const c = new Client();
    await c.post("/api/auth/connexion", { identifiant: "responsable@gare.exemple.test", motDePasse: r.json.motDePasseProvisoire });
    expect((await c.get("/api/auth/etat")).json.etape).toBe("configurer_deux_facteurs");
    const liste = await comptes["superadmin"].get("/api/plateforme/gems");
    expect(liste.json.map((g: { nom: string }) => g.nom)).toContain("GEM de la Gare (fictif)");
    // La liste des GEM ne contient aucune donnée de personne.
    expect(JSON.stringify(liste.json)).not.toMatch(/Alix|Basile|Camille/);
  });
});

describe("Journal d'audit", () => {
  it("note les actions de gestion avec leur auteur, sans contenu", async () => {
    await comptes["admin-a"].post("/api/personnes", { prenom: "Dominique", nom: "Lefebvre" });
    await comptes["admin-a"].post("/api/comptes/animateur-a/desactiver");
    const { results } = await env.DB.prepare(
      "SELECT action, user_id, gem_id FROM audit_log WHERE action IN ('personne_creee', 'compte_desactive')",
    ).all();
    expect(results).toHaveLength(2);
    for (const r of results) expect(r).toMatchObject({ user_id: "admin-a", gem_id: GEM_A });
    const tout = await env.DB.prepare("SELECT * FROM audit_log").all();
    expect(JSON.stringify(tout.results)).not.toMatch(/Dominique|Lefebvre/);
  });
});
