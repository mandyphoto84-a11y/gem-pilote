// Mode essai : double authentification désactivée sur la version de test (données fictives).
// Ces tests appellent le moteur directement avec un environnement modifié.
import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../worker/index";
import { VALEUR_MODE_ESSAI, modeEssaiActif } from "../worker/auth/session";
import { GEM_A, MDP, ORIGINE, creerCompte, viderBase } from "./outils/donnees-fictives";

beforeEach(viderBase);

async function appeler(envTest: Record<string, unknown>, methode: string, chemin: string, corps?: unknown, cookie?: string) {
  const headers: Record<string, string> = { Origin: ORIGINE, "Content-Type": "application/json" };
  if (cookie) headers.Cookie = cookie;
  const res = await app.fetch(
    new Request(ORIGINE + chemin, { method: methode, headers, body: corps ? JSON.stringify(corps) : undefined }),
    envTest,
  );
  const sc = res.headers.get("Set-Cookie");
  return { statut: res.status, json: (await res.json()) as Record<string, any>, cookie: sc ? sc.split(";")[0] : cookie };
}

describe("Mode essai", () => {
  it("n'est actif qu'avec la valeur exacte prévue (sécurité complète par défaut)", () => {
    expect(modeEssaiActif({})).toBe(false);
    expect(modeEssaiActif({ MODE_ESSAI: "" })).toBe(false);
    expect(modeEssaiActif({ MODE_ESSAI: "oui" })).toBe(false);
    expect(modeEssaiActif({ MODE_ESSAI: "true" })).toBe(false);
    expect(modeEssaiActif({ MODE_ESSAI: VALEUR_MODE_ESSAI })).toBe(true);
  });

  it("actif : l'administrateur entre sans double authentification", async () => {
    await creerCompte({ id: "admin", gemId: GEM_A, role: "admin" });
    const e = { ...env, MODE_ESSAI: VALEUR_MODE_ESSAI };
    const cx = await appeler(e, "POST", "/api/auth/connexion", { identifiant: "admin@exemple.test", motDePasse: MDP });
    expect(cx.json.etape).toBe("ok");
    const etat = await appeler(e, "GET", "/api/auth/etat", undefined, cx.cookie);
    expect(etat.json).toMatchObject({ connecte: true, etape: "ok", modeEssai: true });
    expect((await appeler(e, "GET", "/api/personnes", undefined, cx.cookie)).statut).toBe(200);
  });

  it("actif : le mot de passe provisoire doit quand même être changé", async () => {
    await creerCompte({ id: "admin", gemId: GEM_A, role: "admin", doitChanger: true });
    const e = { ...env, MODE_ESSAI: VALEUR_MODE_ESSAI };
    const cx = await appeler(e, "POST", "/api/auth/connexion", { identifiant: "admin@exemple.test", motDePasse: MDP });
    expect(cx.json.etape).toBe("changer_mot_de_passe");
  });

  it("actif : l'isolation entre GEM et les droits restent entiers", async () => {
    await creerCompte({ id: "tab", gemId: GEM_A, role: "tablette" });
    const e = { ...env, MODE_ESSAI: VALEUR_MODE_ESSAI };
    const cx = await appeler(e, "POST", "/api/auth/connexion", { identifiant: "tab@exemple.test", motDePasse: MDP });
    expect((await appeler(e, "GET", "/api/personnes", undefined, cx.cookie)).statut).toBe(403);
  });

  it("inactif : la double authentification reste exigée", async () => {
    await creerCompte({ id: "admin", gemId: GEM_A, role: "admin" });
    const cx = await appeler({ ...env, MODE_ESSAI: undefined }, "POST", "/api/auth/connexion", {
      identifiant: "admin@exemple.test",
      motDePasse: MDP,
    });
    expect(cx.json.etape).toBe("configurer_deux_facteurs");
  });
});
