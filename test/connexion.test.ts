import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { codeTotp, pasActuel } from "../worker/auth/crypto";
import { Client } from "./outils/client";
import { GEM_A, MDP, creerCompte, viderBase } from "./outils/donnees-fictives";

beforeEach(viderBase);

/** Configure la double authentification d'un compte et renvoie son secret et ses codes de secours. */
async function configurerDeuxFacteurs(client: Client) {
  const conf = await client.post("/api/auth/deux-facteurs/configurer");
  expect(conf.statut).toBe(200);
  const secret: string = conf.json.secret;
  const act = await client.post("/api/auth/deux-facteurs/activer", { code: await codeTotp(secret, pasActuel()) });
  expect(act.statut).toBe(200);
  return { secret, codesSecours: act.json.codesSecours as string[] };
}

describe("Connexion par identifiant et mot de passe", () => {
  it("refuse un compte inconnu, avec un message qui ne révèle rien", async () => {
    const r = await new Client().connexion("inconnu", MDP);
    expect(r.statut).toBe(401);
    expect(r.json.erreur).toBe("Identifiant ou mot de passe incorrect.");
  });

  it("refuse un mauvais mot de passe, avec le même message", async () => {
    await creerCompte({ id: "anim", gemId: GEM_A, role: "animateur" });
    const r = await new Client().connexion("anim", "mauvais-mot-de-passe");
    expect(r.statut).toBe(401);
    expect(r.json.erreur).toBe("Identifiant ou mot de passe incorrect.");
  });

  it("connecte un animateur (sans double authentification obligatoire)", async () => {
    await creerCompte({ id: "anim", gemId: GEM_A, role: "animateur" });
    const c = new Client();
    expect((await c.connexion("anim", MDP)).json.etape).toBe("ok");
    const etat = await c.get("/api/auth/etat");
    expect(etat.json).toMatchObject({ connecte: true, etape: "ok", utilisateur: { role: "animateur", gemId: GEM_A } });
  });

  it("refuse un compte désactivé", async () => {
    await creerCompte({ id: "anim", gemId: GEM_A, role: "animateur", actif: false });
    expect((await new Client().connexion("anim", MDP)).statut).toBe(401);
  });

  it("verrouille le compte après 5 échecs, même avec le bon mot de passe ensuite", async () => {
    await creerCompte({ id: "anim", gemId: GEM_A, role: "animateur" });
    const c = new Client();
    for (let i = 0; i < 5; i++) await c.connexion("anim", "mauvais");
    const r = await c.connexion("anim", MDP);
    expect(r.statut).toBe(429);
    expect(r.json.erreur).toContain("15 minutes");
  });

  it("ne stocke jamais le mot de passe en clair", async () => {
    await creerCompte({ id: "anim", gemId: GEM_A, role: "animateur" });
    const u = await env.DB.prepare("SELECT mot_de_passe_hash FROM user WHERE id = 'anim'").first<{ mot_de_passe_hash: string }>();
    expect(u!.mot_de_passe_hash).not.toContain(MDP);
    expect(u!.mot_de_passe_hash.startsWith("pbkdf2$100000$")).toBe(true);
  });
});

describe("Cookie de connexion", () => {
  it("est protégé : HttpOnly, Secure, SameSite=Strict, préfixe __Host-", async () => {
    await creerCompte({ id: "anim", gemId: GEM_A, role: "animateur" });
    const c = new Client();
    await c.connexion("anim", MDP);
    const sc = c.dernierSetCookie!;
    expect(sc.startsWith("__Host-gem_session=")).toBe(true);
    expect(sc).toContain("HttpOnly");
    expect(sc).toContain("Secure");
    expect(sc).toContain("SameSite=Strict");
    expect(sc).toContain("Path=/");
  });

  it("seule une empreinte du jeton est stockée dans la base", async () => {
    await creerCompte({ id: "anim", gemId: GEM_A, role: "animateur" });
    const c = new Client();
    await c.connexion("anim", MDP);
    const jeton = c.cookie!.split("=")[1];
    const s = await env.DB.prepare("SELECT id FROM session").first<{ id: string }>();
    expect(s!.id).not.toBe(jeton);
  });
});

describe("Double authentification", () => {
  it("est exigée pour un administrateur : rien n'est accessible avant", async () => {
    await creerCompte({ id: "admin", gemId: GEM_A, role: "admin" });
    const c = new Client();
    expect((await c.connexion("admin", MDP)).json.etape).toBe("configurer_deux_facteurs");
    const etat = await c.get("/api/auth/etat");
    expect(etat.json.etape).toBe("configurer_deux_facteurs");
    expect(etat.json.utilisateur).toBeUndefined();
  });

  it("est exigée aussi pour un coordinateur et le super-administrateur", async () => {
    await creerCompte({ id: "coord", gemId: GEM_A, role: "coordinateur" });
    await creerCompte({ id: "sa", gemId: null, role: "super_admin" });
    expect((await new Client().connexion("coord", MDP)).json.etape).toBe("configurer_deux_facteurs");
    expect((await new Client().connexion("sa", MDP)).json.etape).toBe("configurer_deux_facteurs");
  });

  it("se configure avec un premier code, et donne 8 codes de secours", async () => {
    await creerCompte({ id: "admin", gemId: GEM_A, role: "admin" });
    const c = new Client();
    await c.connexion("admin", MDP);
    expect((await c.post("/api/auth/deux-facteurs/activer", { code: "000000" })).statut).toBeGreaterThanOrEqual(400);
    const { codesSecours } = await configurerDeuxFacteurs(c);
    expect(codesSecours).toHaveLength(8);
    expect((await c.get("/api/auth/etat")).json.etape).toBe("ok");
  });

  it("stocke le secret chiffré, jamais en clair", async () => {
    await creerCompte({ id: "admin", gemId: GEM_A, role: "admin" });
    const c = new Client();
    await c.connexion("admin", MDP);
    const { secret } = await configurerDeuxFacteurs(c);
    const u = await env.DB.prepare("SELECT deux_facteurs_secret FROM user WHERE id = 'admin'").first<{ deux_facteurs_secret: string }>();
    expect(u!.deux_facteurs_secret).not.toContain(secret);
  });

  it("à la connexion suivante : demande le code, refuse un mauvais code et la réutilisation d'un code", async () => {
    await creerCompte({ id: "admin", gemId: GEM_A, role: "admin" });
    const c1 = new Client();
    await c1.connexion("admin", MDP);
    const { secret } = await configurerDeuxFacteurs(c1);

    const c2 = new Client();
    expect((await c2.connexion("admin", MDP)).json.etape).toBe("deux_facteurs");
    expect((await c2.post("/api/auth/deux-facteurs", { code: "123456" })).statut).toBe(401);
    // Le code déjà utilisé lors de l'activation est refusé.
    expect((await c2.post("/api/auth/deux-facteurs", { code: await codeTotp(secret, pasActuel()) })).statut).toBe(401);
    // Le code suivant est accepté.
    const ok = await c2.post("/api/auth/deux-facteurs", { code: await codeTotp(secret, pasActuel() + 1) });
    expect(ok.json.etape).toBe("ok");
  });

  it("accepte un code de secours une seule fois", async () => {
    await creerCompte({ id: "admin", gemId: GEM_A, role: "admin" });
    const c1 = new Client();
    await c1.connexion("admin", MDP);
    const { codesSecours } = await configurerDeuxFacteurs(c1);

    const c2 = new Client();
    await c2.connexion("admin", MDP);
    expect((await c2.post("/api/auth/deux-facteurs", { codeSecours: codesSecours[0] })).json.etape).toBe("ok");

    const c3 = new Client();
    await c3.connexion("admin", MDP);
    expect((await c3.post("/api/auth/deux-facteurs", { codeSecours: codesSecours[0] })).statut).toBe(401);
  });

  it("ne permet pas de reconfigurer une double authentification déjà active", async () => {
    await creerCompte({ id: "admin", gemId: GEM_A, role: "admin" });
    const c = new Client();
    await c.connexion("admin", MDP);
    await configurerDeuxFacteurs(c);
    expect((await c.post("/api/auth/deux-facteurs/configurer")).statut).toBe(409);
  });
});

describe("Durée des connexions", () => {
  async function vieillirSession(champ: "derniere_activite" | "expire_le", minutes: number) {
    await env.DB.prepare(`UPDATE session SET ${champ} = ?`)
      .bind(new Date(Date.now() - minutes * 60_000).toISOString())
      .run();
  }

  it("déconnecte après 30 minutes d'inactivité", async () => {
    await creerCompte({ id: "anim", gemId: GEM_A, role: "animateur" });
    const c = new Client();
    await c.connexion("anim", MDP);
    await vieillirSession("derniere_activite", 31);
    expect((await c.get("/api/auth/etat")).json.connecte).toBe(false);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM session").first<{ n: number }>();
    expect(n!.n).toBe(0);
  });

  it("reste connecté après 29 minutes d'inactivité", async () => {
    await creerCompte({ id: "anim", gemId: GEM_A, role: "animateur" });
    const c = new Client();
    await c.connexion("anim", MDP);
    await vieillirSession("derniere_activite", 29);
    expect((await c.get("/api/auth/etat")).json.connecte).toBe(true);
  });

  it("déconnecte à l'expiration (12 heures maximum)", async () => {
    await creerCompte({ id: "anim", gemId: GEM_A, role: "animateur" });
    const c = new Client();
    await c.connexion("anim", MDP);
    await vieillirSession("expire_le", 1);
    expect((await c.get("/api/auth/etat")).json.connecte).toBe(false);
  });

  it("la déconnexion ferme la connexion", async () => {
    await creerCompte({ id: "anim", gemId: GEM_A, role: "animateur" });
    const c = new Client();
    await c.connexion("anim", MDP);
    await c.post("/api/auth/deconnexion");
    expect((await c.get("/api/auth/etat")).json.connecte).toBe(false);
  });
});

describe("Changement de mot de passe", () => {
  it("est obligatoire après une réinitialisation, et refuse un mot de passe trop court", async () => {
    await creerCompte({ id: "anim", gemId: GEM_A, role: "animateur", doitChanger: true });
    const c = new Client();
    expect((await c.connexion("anim", MDP)).json.etape).toBe("changer_mot_de_passe");
    expect((await c.post("/api/auth/mot-de-passe", { actuel: MDP, nouveau: "court" })).statut).toBe(400);
    expect((await c.post("/api/auth/mot-de-passe", { actuel: "faux", nouveau: "un-nouveau-mot-de-passe" })).statut).toBe(401);
    const r = await c.post("/api/auth/mot-de-passe", { actuel: MDP, nouveau: "un-nouveau-mot-de-passe" });
    expect(r.json.etape).toBe("ok");
    expect((await new Client().connexion("anim", "un-nouveau-mot-de-passe")).json.etape).toBe("ok");
  });
});

describe("Protection contre les requêtes venant d'un autre site", () => {
  it("refuse une requête de modification sans origine", async () => {
    await creerCompte({ id: "anim", gemId: GEM_A, role: "animateur" });
    const r = await new Client().post("/api/auth/connexion", { identifiant: "anim@exemple.test", motDePasse: MDP }, { sansOrigine: true });
    expect(r.statut).toBe(403);
  });
});

describe("Journal d'audit", () => {
  it("enregistre les connexions et les échecs, sans mot de passe", async () => {
    await creerCompte({ id: "anim", gemId: GEM_A, role: "animateur" });
    await new Client().connexion("anim", "mauvais");
    await new Client().connexion("anim", MDP);
    const { results } = await env.DB.prepare("SELECT * FROM audit_log ORDER BY quand").all();
    expect(results.map((r) => r.action)).toEqual(["connexion_echec", "connexion"]);
    expect(JSON.stringify(results)).not.toContain(MDP);
  });
});
