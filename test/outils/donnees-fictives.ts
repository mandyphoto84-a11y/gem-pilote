// Données entièrement fictives pour les tests. Aucune donnée réelle.
import { env } from "cloudflare:test";
import { brouillerMotDePasse } from "../../worker/auth/crypto";

export const ORIGINE = "https://exemple.test";
export const GEM_A = "gem-tilleuls";
export const GEM_B = "gem-port";
export const MDP = "mot-de-passe-fictif-123";

export async function viderBase() {
  await env.DB.batch(
    ["session", "audit_log", "person", "user", "gem"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
  );
  await env.DB.prepare("INSERT INTO gem (id, nom) VALUES (?, ?), (?, ?)")
    .bind(GEM_A, "GEM des Tilleuls (fictif)", GEM_B, "GEM du Port (fictif)")
    .run();
}

export async function creerCompte(o: {
  id: string;
  gemId: string | null;
  role: string;
  motDePasse?: string;
  doitChanger?: boolean;
  actif?: boolean;
}) {
  await env.DB.prepare(
    "INSERT INTO user (id, gem_id, identifiant, nom_affiche, role, mot_de_passe_hash, doit_changer_mot_de_passe, actif) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(
      o.id,
      o.gemId,
      `${o.id}@exemple.test`,
      `Compte ${o.id}`,
      o.role,
      await brouillerMotDePasse(o.motDePasse ?? MDP),
      o.doitChanger ? 1 : 0,
      o.actif === false ? 0 : 1,
    )
    .run();
}
