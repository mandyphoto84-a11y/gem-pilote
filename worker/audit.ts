// Journal d'audit : qui a fait quoi, quand. Ne contient jamais le contenu des données.
import { versBase64Url, octetsAleatoires } from "./auth/crypto";

export async function journaliser(
  db: D1Database,
  e: { gemId: string | null; userId: string | null; action: string; cibleType?: string; cibleId?: string },
) {
  await db
    .prepare("INSERT INTO audit_log (id, gem_id, user_id, action, cible_type, cible_id, quand) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(
      versBase64Url(octetsAleatoires(16)),
      e.gemId,
      e.userId,
      e.action,
      e.cibleType ?? null,
      e.cibleId ?? null,
      new Date().toISOString(),
    )
    .run();
}
