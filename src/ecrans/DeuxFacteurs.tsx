import { useState, type FormEvent } from "react";
import { api, ErreurApi, type Etape } from "../api";
import { Bouton, Champ, Message, Page } from "../composants/ui";

export function DeuxFacteurs({ onSuite, onAnnuler }: { onSuite: (e: Etape) => void; onAnnuler: () => void }) {
  const [modeSecours, setModeSecours] = useState(false);
  const [code, setCode] = useState("");
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);

  async function valider(e: FormEvent) {
    e.preventDefault();
    setErreur("");
    setEnvoi(true);
    try {
      const r = await api.deuxFacteurs(modeSecours ? { codeSecours: code } : { code: code.replace(/\s/g, "") });
      onSuite(r.etape);
    } catch (err) {
      setErreur(err instanceof ErreurApi ? err.message : "Une erreur est survenue.");
      if (err instanceof ErreurApi && (err.statut === 401 || err.statut === 429) && err.message.includes("15 minutes")) {
        onAnnuler();
      }
    } finally {
      setEnvoi(false);
      setCode("");
    }
  }

  return (
    <Page titre="Code de sécurité">
      <p className="text-lg">
        {modeSecours
          ? "Saisissez l'un de vos codes de secours (chaque code ne sert qu'une fois)."
          : "Ouvrez l'application d'authentification sur votre téléphone et saisissez le code à 6 chiffres affiché pour « GEM Pilote »."}
      </p>
      <form onSubmit={valider} className="space-y-5">
        <Champ
          libelle={modeSecours ? "Code de secours" : "Code à 6 chiffres"}
          inputMode={modeSecours ? "text" : "numeric"}
          autoComplete="one-time-code"
          required
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        {erreur && <Message type="erreur">{erreur}</Message>}
        <Bouton type="submit" disabled={envoi}>
          Valider
        </Bouton>
      </form>
      <Bouton variante="secondaire" onClick={() => { setModeSecours(!modeSecours); setErreur(""); setCode(""); }}>
        {modeSecours ? "Utiliser le code du téléphone" : "Téléphone perdu ? Utiliser un code de secours"}
      </Bouton>
      <Bouton variante="secondaire" onClick={onAnnuler}>
        Annuler
      </Bouton>
    </Page>
  );
}
