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

  it("renvoie 404 sans détail pour une adresse inconnue", async () => {
    const res = await SELF.fetch("https://exemple.test/api/nimporte-quoi");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ erreur: "Introuvable" });
  });
});
