import { useState, type FormEvent } from "react";
import { api, ErreurApi, type Etape } from "../api";
import { Bouton, Champ, Message, Page } from "../composants/ui";

export function Connexion({ message, onSuite }: { message?: string; onSuite: (e: Etape) => void }) {
  const [identifiant, setIdentifiant] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);

  async function valider(e: FormEvent) {
    e.preventDefault();
    setErreur("");
    setEnvoi(true);
    try {
      const r = await api.connexion(identifiant.trim(), motDePasse);
      setMotDePasse("");
      onSuite(r.etape);
    } catch (err) {
      setErreur(err instanceof ErreurApi ? err.message : "Une erreur est survenue.");
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <Page titre="Connexion">
      {message && <Message type="info">{message}</Message>}
      <form onSubmit={valider} className="space-y-5">
        <Champ
          libelle="Adresse e-mail"
          type="email"
          autoComplete="username"
          required
          value={identifiant}
          onChange={(e) => setIdentifiant(e.target.value)}
        />
        <Champ
          libelle="Mot de passe"
          type="password"
          autoComplete="current-password"
          required
          value={motDePasse}
          onChange={(e) => setMotDePasse(e.target.value)}
        />
        {erreur && <Message type="erreur">{erreur}</Message>}
        <Bouton type="submit" disabled={envoi}>
          {envoi ? "Connexion…" : "Se connecter"}
        </Bouton>
      </form>
      <p className="text-base text-stone-600 dark:text-stone-400">
        Mot de passe oublié ? Demandez à l'administrateur de votre GEM de le réinitialiser.
      </p>
    </Page>
  );
}
