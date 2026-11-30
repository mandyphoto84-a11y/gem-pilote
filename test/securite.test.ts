// Tests de sécurité systématiques (jalon 1, étape 6).
//
// Principe : chaque adresse de l'API est déclarée ici avec les rôles autorisés.
// Si quelqu'un ajoute une adresse sans la déclarer, le premier test échoue :
// aucune adresse ne peut exister sans que ses droits soient vérifiés.
import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../worker/index";
import type { Role } from "../db/schema";
import { Client, connecterComplet } from "./outils/client";
import { GEM_A, GEM_B, MDP, creerCompte, viderBase } from "./outils/donnees-fictives";

type Adresse = {
  methode: "GET" | "POST";
  chemin: string;
  /** Rôles autorisés (dans leur propre GEM). Tous les autres doivent être refusés. */
  autorises: Role[] | "public" | "connexion";
  /** Corps valide pour une requête autorisée. */
  corps?: (n: number) => unknown;
  /** Valeur de :id dans son propre GEM, et dans l'autre GEM. */
  idPropre?: string;
  idAutre?: string;
};

const ADRESSES: Adresse[] = [
  // Adresses sans données (publiques ou liées à la connexion elle-même).
  { methode: "GET", chemin: "/api/sante", autorises: "public" },
  { methode: "GET", chemin: "/api/sante/base", autorises: "public" },
  { methode: "GET", chemin: "/api/auth/etat", autorises: "public" },
  { methode: "POST", chemin: "/api/auth/connexion", autorises: "public" },
  { methode: "POST", chemin: "/api/auth/deconnexion", autorises: "public" },
  { methode: "POST", chemin: "/api/auth/deux-facteurs", autorises: "connexion" },
  { methode: "POST", chemin: "/api/auth/deux-facteurs/configurer", autorises: "connexion" },
  { methode: "POST", chemin: "/api/auth/deux-facteurs/activer", autorises: "connexion" },
  { methode: "POST", chemin: "/api/auth/mot-de-passe", autorises: "connexion" },

  // Adresses de données : passent par la porte unique.
  { methode: "GET", chemin: "/api/personnes", autorises: ["admin", "coordinateur"] },
  {
    methode: "GET",
    chemin: "/api/personnes/:id",
    autorises: ["admin", "coordinateur"],
    idPropre: "p-a1",
    idAutre: "p-b1",
  },
  {
    methode: "POST",
    chemin: "/api/personnes",
    autorises: ["admin", "coordinateur"],
    corps: (n) => ({ prenom: `Prénom${n}` }),
  },
  { methode: "GET", chemin: "/api/comptes", autorises: ["admin"] },
  {
    methode: "POST",
    chemin: "/api/comptes",
    autorises: ["admin"],
    corps: (n) => ({ identifiant: `nouveau${n}@exemple.test`, nomAffiche: `Nouveau ${n}`, role: "animateur" }),
  },
  ...["reinitialiser-mot-de-passe", "reinitialiser-deux-facteurs", "desactiver", "reactiver"].map(
    (action): Adresse => ({
      methode: "POST",
      chemin: `/api/comptes/:id/${action}`,
      autorises: ["admin"],
      idPropre: "cible-a",
      idAutre: "cible-b",
    }),
  ),
  { methode: "GET", chemin: "/api/plateforme/gems", autorises: ["super_admin"] },
  {
    methode: "POST",
    chemin: "/api/plateforme/gems",
    autorises: ["super_admin"],
    corps: (n) => ({ nom: `GEM fictif ${n}`, admin: { identifiant: `resp${n}@exemple.test`, nomAffiche: `Resp ${n}` } }),
  },
];

const ROLES_TESTES: { id: string; role: Role }[] = [
  { id: "superadmin", role: "super_admin" },
  { id: "admin-a", role: "admin" },
  { id: "coordinateur-a", role: "coordinateur" },
  { id: "animateur-a", role: "animateur" },
  { id: "tablette-a", role: "tablette" },
];

/** Données qui ne doivent JAMAIS apparaître dans une réponse de l'API. */
const CHAMPS_SECRETS = /mot_de_passe_hash|motDePasseHash|deux_facteurs_secret|deuxFacteursSecret|codes_secours|codesSecours"?:\s*\[?"?[A-Za-z0-9_-]{20,}|pbkdf2\$/;
/** Noms fictifs du GEM B, qui ne doivent jamais apparaître pour un compte du GEM A. */
const DONNEES_GEM_B = /Camille|Petit|cible-b@|Compte cible-b/;

let clients: Record<string, Client>;

beforeEach(async () => {
  await viderBase();
  await creerCompte({ id: "superadmin", gemId: null, role: "super_admin" });
  for (const [g, s] of [[GEM_A, "a"], [GEM_B, "b"]] as const) {
    for (const role of ["admin", "coordinateur", "animateur", "tablette"]) {
      await creerCompte({ id: `${role}-${s}`, gemId: g, role });
    }
    await creerCompte({ id: `cible-${s}`, gemId: g, role: "animateur" });
  }
  await env.DB.prepare(
    "INSERT INTO person (id, gem_id, prenom, nom) VALUES ('p-a1', ?, 'Alix', 'Martin'), ('p-b1', ?, 'Camille', 'Petit')",
  )
    .bind(GEM_A, GEM_B)
    .run();
  clients = {};
  for (const { id } of ROLES_TESTES) clients[id] = await connecterComplet(id, MDP);
});

function chemin(a: Adresse, id?: string) {
  return id ? a.chemin.replace(":id", id) : a.chemin;
}

function appeler(c: Client, a: Adresse, id?: string, n = 0) {
  const p = chemin(a, id);
  return a.methode === "GET" ? c.get(p) : c.post(p, a.corps ? a.corps(n) : {});
}

describe("Inventaire des adresses", () => {
  it("toutes les adresses de l'API sont déclarées dans ce test (aucune adresse sans contrôle des droits)", () => {
    const existantes = new Set(
      app.routes
        .filter((r) => r.method !== "ALL" && r.path.startsWith("/api/"))
        .map((r) => `${r.method} ${r.path}`),
    );
    const declarees = new Set(ADRESSES.map((a) => `${a.methode} ${a.chemin}`));
    expect([...existantes].filter((x) => !declarees.has(x)), "adresses non déclarées").toEqual([]);
    expect([...declarees].filter((x) => !existantes.has(x)), "adresses déclarées mais inexistantes").toEqual([]);
  });
});

describe("Matrice complète : chaque adresse × chaque rôle", () => {
  const donnees = ADRESSES.filter((a) => Array.isArray(a.autorises));
  for (const a of donnees) {
    it(`${a.methode} ${a.chemin}`, async () => {
      let n = 0;
      for (const { id, role } of ROLES_TESTES) {
        const r = await appeler(clients[id], a, a.idPropre, n++);
        const attendu = (a.autorises as Role[]).includes(role);
        if (attendu) expect(r.statut, `${role} devrait être autorisé`).toBeLessThan(300);
        else expect(r.statut, `${role} devrait être refusé`).toBe(403);
      }
      // Sans connexion : toujours refusé.
      expect((await appeler(new Client(), a, a.idPropre)).statut).toBe(401);
    });
  }
});

describe("Isolation entre GEM sur chaque adresse", () => {
  const avecId = ADRESSES.filter((a) => a.idAutre);
  for (const a of avecId) {
    it(`${a.methode} ${a.chemin} avec un identifiant de l'autre GEM`, async () => {
      for (const { id } of ROLES_TESTES) {
        const r = await appeler(clients[id], a, a.idAutre);
        expect(r.statut, id).toBeGreaterThanOrEqual(400);
        expect(JSON.stringify(r.json), id).not.toMatch(DONNEES_GEM_B);
      }
    });
  }

  it("aucune réponse à un compte du GEM A ne contient de donnée du GEM B", async () => {
    let n = 100;
    for (const a of ADRESSES.filter((x) => x.methode === "GET")) {
      for (const id of ["admin-a", "coordinateur-a", "animateur-a", "tablette-a"]) {
        const r = await appeler(clients[id], a, a.idPropre, n++);
        expect(JSON.stringify(r.json), `${id} ${a.chemin}`).not.toMatch(DONNEES_GEM_B);
      }
    }
  });

  it("les modifications d'un GEM ne touchent jamais l'autre GEM", async () => {
    const avant = await env.DB.prepare("SELECT * FROM user WHERE gem_id = ? ORDER BY id").bind(GEM_B).all();
    const personnesAvant = await env.DB.prepare("SELECT * FROM person WHERE gem_id = ? ORDER BY id").bind(GEM_B).all();
    let n = 200;
    for (const a of ADRESSES.filter((x) => x.methode === "POST" && Array.isArray(x.autorises))) {
      await appeler(clients["admin-a"], a, a.idAutre ?? a.idPropre, n++);
      await appeler(clients["coordinateur-a"], a, a.idAutre ?? a.idPropre, n++);
    }
    expect((await env.DB.prepare("SELECT * FROM user WHERE gem_id = ? ORDER BY id").bind(GEM_B).all()).results).toEqual(avant.results);
    expect((await env.DB.prepare("SELECT * FROM person WHERE gem_id = ? ORDER BY id").bind(GEM_B).all()).results).toEqual(personnesAvant.results);
  });
});

describe("Aucune fuite de secret dans les réponses", () => {
  it("ni mot de passe brouillé, ni secret de double authentification, ni codes de secours stockés", async () => {
    let n = 300;
    for (const a of ADRESSES.filter((x) => x.methode === "GET")) {
      for (const { id } of ROLES_TESTES) {
        const r = await appeler(clients[id], a, a.idPropre, n++);
        expect(JSON.stringify(r.json), `${id} ${a.chemin}`).not.toMatch(CHAMPS_SECRETS);
      }
    }
  });
});

describe("Connexions incomplètes, falsifiées ou périmées", () => {
  const adressesDonnees = ADRESSES.filter((a) => Array.isArray(a.autorises));

  async function verifierToutRefuse(c: Client, statutAttendu: number) {
    for (const a of adressesDonnees) {
      expect((await appeler(c, a, a.idPropre)).statut, a.chemin).toBe(statutAttendu);
    }
  }

  it("double authentification non faite : aucune donnée accessible", async () => {
    const c = new Client();
    expect((await c.connexion("admin-b", MDP)).json.etape).toBe("configurer_deux_facteurs");
    await verifierToutRefuse(c, 403);
  });

  it("mot de passe provisoire non changé : aucune donnée accessible", async () => {
    await env.DB.prepare("UPDATE user SET doit_changer_mot_de_passe = 1 WHERE id = 'animateur-b'").run();
    const c = new Client();
    expect((await c.connexion("animateur-b", MDP)).json.etape).toBe("changer_mot_de_passe");
    await verifierToutRefuse(c, 403);
  });

  it("cookie inventé : refusé", async () => {
    const c = new Client();
    c.cookie = "__Host-gem_session=jeton-invente-par-un-pirate";
    await verifierToutRefuse(c, 401);
  });

  it("compte désactivé pendant qu'il est connecté : coupé immédiatement", async () => {
    await env.DB.prepare("UPDATE user SET actif = 0 WHERE id = 'admin-a'").run();
    await verifierToutRefuse(clients["admin-a"], 401);
  });

  it("compte déplacé dans un autre GEM pendant qu'il est connecté : coupé immédiatement", async () => {
    await env.DB.prepare("UPDATE user SET gem_id = ? WHERE id = 'admin-a'").bind(GEM_B).run();
    const r = await clients["admin-a"].get("/api/personnes");
    expect(r.statut).toBe(401);
  });

  it("rôle changé pendant qu'il est connecté : le nouveau rôle s'applique immédiatement", async () => {
    await env.DB.prepare("UPDATE user SET role = 'animateur' WHERE id = 'admin-a'").run();
    expect((await clients["admin-a"].get("/api/comptes")).statut).toBe(403);
  });
});

describe("Saisies malveillantes ou malformées", () => {
  it("un identifiant piégé ne provoque ni erreur interne ni fuite", async () => {
    for (const piege of ["' OR '1'='1", "p-b1' --", "../../etc/passwd", "%00", "p-a1;DROP TABLE person"]) {
      const r = await clients["admin-a"].get(`/api/personnes/${encodeURIComponent(piege)}`);
      expect(r.statut, piege).toBe(404);
    }
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM person").first<{ n: number }>();
    expect(n!.n).toBe(2);
  });

  it("un corps illisible ou du mauvais type renvoie 400, jamais 500", async () => {
    const corpsInvalides = ["pas du json", "[1,2,3]", "null", '"texte"', '{"prenom": 42}', '{"prenom": ""}'];
    for (const corps of corpsInvalides) {
      const res = await (await import("cloudflare:test")).SELF.fetch("https://exemple.test/api/personnes", {
        method: "POST",
        headers: { Origin: "https://exemple.test", Cookie: clients["admin-a"].cookie!, "Content-Type": "application/json" },
        body: corps,
      });
      expect(res.status, corps).toBe(400);
    }
  });

  it("un texte trop long est refusé", async () => {
    const r = await clients["admin-a"].post("/api/personnes", { prenom: "x".repeat(81) });
    expect(r.statut).toBe(400);
  });

  it("les autres méthodes (PUT, DELETE, PATCH) ne sont pas acceptées", async () => {
    for (const m of ["PUT", "DELETE", "PATCH"]) {
      const r = await clients["admin-a"].requete(m, "/api/personnes/p-a1", {});
      expect(r.statut, m).toBe(404);
    }
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM person").first<{ n: number }>();
    expect(n!.n).toBe(2);
  });
});

describe("En-têtes de sécurité", () => {
  it("présents sur toutes les réponses de l'API, y compris les erreurs", async () => {
    const { SELF } = await import("cloudflare:test");
    for (const p of ["/api/sante", "/api/personnes", "/api/nimporte-quoi"]) {
      const res = await SELF.fetch(`https://exemple.test${p}`);
      expect(res.headers.get("Strict-Transport-Security"), p).toContain("max-age=");
      expect(res.headers.get("X-Content-Type-Options"), p).toBe("nosniff");
      expect(res.headers.get("Content-Security-Policy"), p).toContain("default-src 'none'");
      expect(res.headers.get("Cache-Control"), p).toBe("no-store");
    }
  });
});
