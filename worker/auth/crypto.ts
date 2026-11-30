// Outils cryptographiques : mots de passe, jetons, chiffrement, double authentification (TOTP).
// Tout repose sur l'API WebCrypto fournie par Cloudflare Workers (aucune bibliothèque externe).

const enc = new TextEncoder();

// ---------- Encodages ----------

export function versBase64Url(octets: Uint8Array): string {
  let bin = "";
  for (const o of octets) bin += String.fromCharCode(o);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function depuisBase64Url(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const octets = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) octets[i] = bin.charCodeAt(i);
  return octets;
}

const ALPHABET_BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function versBase32(octets: Uint8Array): string {
  let bits = 0;
  let valeur = 0;
  let sortie = "";
  for (const o of octets) {
    valeur = (valeur << 8) | o;
    bits += 8;
    while (bits >= 5) {
      sortie += ALPHABET_BASE32[(valeur >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) sortie += ALPHABET_BASE32[(valeur << (5 - bits)) & 31];
  return sortie;
}

export function depuisBase32(s: string): Uint8Array<ArrayBuffer> {
  const propre = s.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let valeur = 0;
  const sortie: number[] = [];
  for (const car of propre) {
    valeur = (valeur << 5) | ALPHABET_BASE32.indexOf(car);
    bits += 5;
    if (bits >= 8) {
      sortie.push((valeur >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(sortie);
}

// ---------- Aléa et empreintes ----------

export function octetsAleatoires(n: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(n));
}

/** Jeton aléatoire (32 octets), pour les cookies de connexion. */
export function jetonAleatoire(): string {
  return versBase64Url(octetsAleatoires(32));
}

export async function sha256(texte: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", enc.encode(texte));
  return versBase64Url(new Uint8Array(h));
}

/** Comparaison à durée constante (évite de deviner une valeur en mesurant le temps de réponse). */
export function egaliteConstante(a: string, b: string): boolean {
  const ea = enc.encode(a);
  const eb = enc.encode(b);
  if (ea.length !== eb.length) return false;
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= ea[i] ^ eb[i];
  return diff === 0;
}

// ---------- Mots de passe (PBKDF2-SHA256) ----------

// 100 000 itérations : maximum accepté par Cloudflare Workers pour PBKDF2.
const ITERATIONS = 100_000;

async function deriver(motDePasse: string, sel: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const cle = await crypto.subtle.importKey("raw", enc.encode(motDePasse), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sel, iterations }, cle, 256);
  return new Uint8Array(bits);
}

/** Brouille un mot de passe. Résultat : « pbkdf2$itérations$sel$empreinte ». */
export async function brouillerMotDePasse(motDePasse: string): Promise<string> {
  const sel = octetsAleatoires(16);
  const h = await deriver(motDePasse, sel, ITERATIONS);
  return `pbkdf2$${ITERATIONS}$${versBase64Url(sel)}$${versBase64Url(h)}`;
}

export async function verifierMotDePasse(motDePasse: string, stocke: string): Promise<boolean> {
  const [algo, iter, sel, empreinte] = stocke.split("$");
  if (algo !== "pbkdf2" || !iter || !sel || !empreinte) return false;
  const h = await deriver(motDePasse, depuisBase64Url(sel), Number(iter));
  return egaliteConstante(versBase64Url(h), empreinte);
}

/** Empreinte factice, utilisée quand le compte n'existe pas, pour que la réponse prenne le même temps. */
export const EMPREINTE_FACTICE = `pbkdf2$${ITERATIONS}$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`;

// ---------- Chiffrement des secrets de double authentification (AES-GCM) ----------

async function cleChiffrement(cleBase64: string): Promise<CryptoKey> {
  const brut = depuisBase64Url(cleBase64);
  if (brut.length !== 32) throw new Error("CLE_CHIFFREMENT doit faire 32 octets");
  return crypto.subtle.importKey("raw", brut, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function chiffrer(texte: string, cleBase64: string): Promise<string> {
  const iv = octetsAleatoires(12);
  const c = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cleChiffrement(cleBase64), enc.encode(texte));
  return `${versBase64Url(iv)}.${versBase64Url(new Uint8Array(c))}`;
}

export async function dechiffrer(chiffre: string, cleBase64: string): Promise<string> {
  const [iv, donnees] = chiffre.split(".");
  const clair = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: depuisBase64Url(iv) },
    await cleChiffrement(cleBase64),
    depuisBase64Url(donnees),
  );
  return new TextDecoder().decode(clair);
}

// ---------- Double authentification : codes à 6 chiffres (TOTP, RFC 6238) ----------

export const PERIODE_TOTP = 30;

export function nouveauSecretTotp(): string {
  return versBase32(octetsAleatoires(20));
}

export function pasActuel(maintenantMs = Date.now()): number {
  return Math.floor(maintenantMs / 1000 / PERIODE_TOTP);
}

export async function codeTotp(secretBase32: string, pas: number): Promise<string> {
  const cle = await crypto.subtle.importKey(
    "raw",
    depuisBase32(secretBase32),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const compteur = new ArrayBuffer(8);
  new DataView(compteur).setBigUint64(0, BigInt(pas));
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", cle, compteur));
  const decalage = h[h.length - 1] & 0x0f;
  const nombre =
    ((h[decalage] & 0x7f) << 24) | (h[decalage + 1] << 16) | (h[decalage + 2] << 8) | h[decalage + 3];
  return String(nombre % 1_000_000).padStart(6, "0");
}

/**
 * Vérifie un code à 6 chiffres, en tolérant un décalage d'horloge de ±30 secondes.
 * Renvoie le « pas » utilisé (pour interdire la réutilisation du même code), ou null.
 */
export async function verifierTotp(
  secretBase32: string,
  code: string,
  dernierPasUtilise: number | null,
  maintenantMs = Date.now(),
): Promise<number | null> {
  if (!/^\d{6}$/.test(code)) return null;
  const actuel = pasActuel(maintenantMs);
  for (const pas of [actuel - 1, actuel, actuel + 1]) {
    if (dernierPasUtilise !== null && pas <= dernierPasUtilise) continue;
    if (egaliteConstante(await codeTotp(secretBase32, pas), code)) return pas;
  }
  return null;
}

// ---------- Codes de secours ----------

/** 8 codes de secours lisibles (ex. « K7QM-3XPA »), utilisables une seule fois chacun. */
export function nouveauxCodesSecours(): string[] {
  return Array.from({ length: 8 }, () => {
    const c = versBase32(octetsAleatoires(5)).slice(0, 8);
    return `${c.slice(0, 4)}-${c.slice(4)}`;
  });
}

export function normaliserCodeSecours(code: string): string {
  return code.toUpperCase().replace(/[^A-Z2-7]/g, "");
}
