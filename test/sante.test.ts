import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("Moteur (API)", () => {
  it("répond à /api/sante", async () => {
    const res = await SELF.fetch("https://exemple.test/api/sante");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, application: "GEM Pilote" });
  });

  it("ajoute les en-têtes de sécurité", async () => {
    const res = await SELF.fetch("https://exemple.test/api/sante");
    expect(res.headers.get("Strict-Transport-Security")).toContain("max-age=");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("sans connexion, une adresse inconnue renvoie « Non connecté », sans détail", async () => {
    const res = await SELF.fetch("https://exemple.test/api/nimporte-quoi");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ erreur: "Non connecté" });
  });
});

describe("Base de données", () => {
  it("répond à /api/sante/base", async () => {
    const res = await SELF.fetch("https://exemple.test/api/sante/base");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ base: true });
  });
});

describe("Interface", () => {
  it("sert la page principale avec une politique de sécurité", async () => {
    const res = await SELF.fetch("https://exemple.test/");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/html");
    expect(res.headers.get("Content-Security-Policy")).toContain("default-src 'self'");
    expect(await res.text()).toContain('<div id="root">');
  });

  it("renvoie la page principale pour une adresse de l'interface inconnue", async () => {
    const res = await SELF.fetch("https://exemple.test/tableau-de-bord");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<div id="root">');
  });
});
