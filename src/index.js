// GEM Pilote – page provisoire (jalon 1, en construction)
const page = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>GEM Pilote</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;
       font-family:system-ui,sans-serif;background:#f6f4ef;color:#222;padding:16px}
  main{max-width:32rem;text-align:center}
  h1{font-size:2rem;margin:0 0 .5rem}
  p{font-size:1.15rem;line-height:1.5}
  @media (prefers-color-scheme: dark){body{background:#1c1c1c;color:#eee}}
</style>
</head>
<body>
<main>
  <h1>GEM Pilote</h1>
  <p>Application en construction.</p>
  <p>Bientôt : connexion sécurisée pour les équipes des GEM.</p>
</main>
</body>
</html>`;

const securityHeaders = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
};

export default {
  async fetch() {
    return new Response(page, { headers: securityHeaders });
  },
};
