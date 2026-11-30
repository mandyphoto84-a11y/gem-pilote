import type { MiddlewareHandler } from "hono";

/** En-têtes de sécurité appliqués à toutes les réponses de l'API (cahier des charges, section 10). */
export const enTetesSecurite: MiddlewareHandler = async (c, next) => {
  await next();
  c.header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  c.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "no-referrer");
  c.header("X-Robots-Tag", "noindex");
  c.header("Cache-Control", "no-store");
};

/**
 * Protection contre les requêtes envoyées depuis un autre site (CSRF) :
 * toute requête qui modifie quelque chose doit venir de l'application elle-même.
 */
export const verifierOrigine: MiddlewareHandler = async (c, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
    const origine = c.req.header("Origin");
    if (!origine || origine !== new URL(c.req.url).origin) {
      return c.json({ erreur: "Origine refusée" }, 403);
    }
  }
  await next();
};
