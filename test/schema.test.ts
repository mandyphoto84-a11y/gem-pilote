import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";

// Données entièrement fictives.
const GEM_A = "gem-tilleuls";
const GEM_B = "gem-port";

async function viderEtPreparer() {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM session"),
    env.DB.prepare("DELETE FROM audit_log"),
    env.DB.prepare("DELETE FROM person"),
    env.DB.prepare("DELETE FROM user"),
    env.DB.prepare("DELETE FROM gem"),
    env.DB.prepare("INSERT INTO gem (id, nom) VALUES (?, ?), (?, ?)").bind(
      GEM_A, "GEM des Tilleuls (fictif)", GEM_B, "GEM du Port (fictif)",
    ),
  ]);
}

function ajouterCompte(id: string, gemId: string | null, role: string, identifiant = `${id}@exemple.test`) {
  return env.DB.prepare(
    "INSERT INTO user (id, gem_id, identifiant, nom_affiche, role, mot_de_passe_hash) VALUES (?, ?, ?, ?, ?, 'x')",
  )
    .bind(id, gemId, identifiant, id, role)
    .run();
}

describe("Tableaux de la base de données", () => {
  beforeEach(viderEtPreparer);

  it("contient exactement les tableaux prévus au jalon 1", async () => {
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'd1_%' AND name NOT LIKE '_cf_%' ORDER BY name",
    ).all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual(["audit_log", "gem", "person", "session", "user"]);
  });

  it("chaque tableau de données porte une colonne gem_id", async () => {
    for (const table of ["user", "session", "audit_log", "person"]) {
      const { results } = await env.DB.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
      expect(results.map((c) => c.name), table).toContain("gem_id");
    }
  });

  it("ne contient aucun champ de santé, de situation sociale ou de diagnostic", async () => {
    const interdits = /sante|santé|medic|médic|diagnost|handicap|pathologie|traitement|social|allocation|rsa|aah|mdph|curatelle|tutelle/i;
    for (const table of ["gem", "user", "session", "audit_log", "person"]) {
      const { results } = await env.DB.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
      for (const col of results) expect(col.name, `${table}.${col.name}`).not.toMatch(interdits);
    }
  });

  it("refuse une personne rattachée à un GEM qui n'existe pas", async () => {
    await expect(
      env.DB.prepare("INSERT INTO person (id, gem_id, prenom) VALUES ('p1', 'gem-inexistant', 'Alex')").run(),
    ).rejects.toThrow();
  });

  it("refuse une personne sans GEM", async () => {
    await expect(env.DB.prepare("INSERT INTO person (id, gem_id, prenom) VALUES ('p1', NULL, 'Alex')").run()).rejects.toThrow();
  });

  it("refuse un rôle inconnu", async () => {
    await expect(ajouterCompte("u1", GEM_A, "pirate")).rejects.toThrow();
  });

  it("refuse un compte de GEM sans GEM, et un super-administrateur rattaché à un GEM", async () => {
    await expect(ajouterCompte("u1", null, "admin")).rejects.toThrow();
    await expect(ajouterCompte("u2", GEM_A, "super_admin")).rejects.toThrow();
  });

  it("accepte un super-administrateur sans GEM et un animateur dans un GEM", async () => {
    await ajouterCompte("sa", null, "super_admin");
    await ajouterCompte("anim", GEM_A, "animateur");
    const { results } = await env.DB.prepare("SELECT id FROM user ORDER BY id").all();
    expect(results).toHaveLength(2);
  });

  it("refuse deux comptes avec le même identifiant", async () => {
    await ajouterCompte("u1", GEM_A, "animateur", "meme@exemple.test");
    await expect(ajouterCompte("u2", GEM_B, "animateur", "meme@exemple.test")).rejects.toThrow();
  });

  it("supprime les connexions d'un compte quand le compte est supprimé", async () => {
    await ajouterCompte("u1", GEM_A, "animateur");
    await env.DB.prepare("INSERT INTO session (id, user_id, gem_id, expire_le) VALUES ('s1', 'u1', ?, '2099-01-01')")
      .bind(GEM_A)
      .run();
    await env.DB.prepare("DELETE FROM user WHERE id = 'u1'").run();
    const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM session").first<{ n: number }>();
    expect(r?.n).toBe(0);
  });
});
