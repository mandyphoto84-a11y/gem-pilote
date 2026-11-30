import type { Context } from "hono";
import { fichiers } from "./interface-generee";

const CSP_INTERFACE =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
  "connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

function decoder(base64: string): ArrayBuffer {
  const bin = atob(base64);
  const octets = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) octets[i] = bin.charCodeAt(i);
  return octets.buffer;
}

/** Sert un fichier de l'interface ; toute adresse inconnue renvoie la page principale (application d'une seule page). */
export function servirInterface(c: Context): Response {
  const chemin = new URL(c.req.url).pathname;
  const f = fichiers[chemin] ?? fichiers["/index.html"];
  if (!f) return c.text("Interface non construite", 503);
  const estPagePrincipale = f === fichiers["/index.html"];
  const corps = f.texte ?? decoder(f.base64 ?? "");
  return new Response(corps, {
    headers: {
      "Content-Type": f.type,
      "Content-Security-Policy": CSP_INTERFACE,
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
      // Les fichiers /assets/ ont un nom unique à chaque version : ils peuvent être gardés en cache.
      "Cache-Control": chemin.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
    },
  });
}
