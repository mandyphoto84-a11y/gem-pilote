// Validation des saisies côté serveur (cahier des charges, section 10).
import type { Context } from "hono";
import { SaisieInvalide } from "./acces/porte";

export async function lireCorps(c: Context): Promise<Record<string, unknown>> {
  try {
    const corps = await c.req.json();
    if (corps && typeof corps === "object" && !Array.isArray(corps)) return corps as Record<string, unknown>;
  } catch {
    /* corps illisible */
  }
  throw new SaisieInvalide("Données illisibles.");
}

/** Texte obligatoire, nettoyé des espaces autour, de longueur limitée. */
export function texteObligatoire(v: unknown, nomChamp: string, max = 80): string {
  if (typeof v !== "string" || !v.trim()) throw new SaisieInvalide(`Le champ « ${nomChamp} » est obligatoire.`);
  const t = v.trim();
  if (t.length > max) throw new SaisieInvalide(`Le champ « ${nomChamp} » est trop long (${max} caractères maximum).`);
  return t;
}

export function texteFacultatif(v: unknown, nomChamp: string, max = 80): string | null {
  if (v === undefined || v === null || (typeof v === "string" && !v.trim())) return null;
  return texteObligatoire(v, nomChamp, max);
}

export function identifiantEmail(v: unknown): string {
  const t = texteObligatoire(v, "identifiant (e-mail)", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) throw new SaisieInvalide("L'identifiant doit être une adresse e-mail.");
  return t;
}
