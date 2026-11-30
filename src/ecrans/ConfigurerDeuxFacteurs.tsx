import { useEffect, useState, type FormEvent } from "react";
import qrcode from "qrcode-generator";
import { api, ErreurApi, type Etape } from "../api";
import { Bouton, Champ, Message, Page } from "../composants/ui";

function imageQr(texte: string): string {
  const qr = qrcode(0, "M");
  qr.addData(texte);
  qr.make();
  return qr.createDataURL(6, 2);
}

export function ConfigurerDeuxFacteurs({ onSuite, onAnnuler }: { onSuite: (e: Etape) => void; onAnnuler: () => void }) {
  const [conf, setConf] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [erreur, setErreur] = useState("");
  const [codesSecours, setCodesSecours] = useState<string[] | null>(null);
  const [etapeApres, setEtapeApres] = useState<Etape>("ok");
  const [note, setNote] = useState(false);

  useEffect(() => {
    api.configurerDeuxFacteurs().then(setConf, (err) =>
      setErreur(err instanceof ErreurApi ? err.message : "Une erreur est survenue."),
    );
  }, []);

  async function activer(e: FormEvent) {
    e.preventDefault();
    setErreur("");
    try {
      const r = await api.activerDeuxFacteurs(code.replace(/\s/g, ""));
      setCodesSecours(r.codesSecours);
      setEtapeApres(r.etape);
    } catch (err) {
      setErreur(err instanceof ErreurApi ? err.message : "Une erreur est survenue.");
      setCode("");
    }
  }

  if (codesSecours) {
    return (
      <Page titre="Vos codes de secours">
        <Message type="succes">La double authentification est activée.</Message>
        <p className="text-lg">
          Si vous perdez votre téléphone, ces codes vous permettront de vous connecter.{" "}
          <strong>Notez-les sur papier et rangez-les en lieu sûr.</strong> Chaque code ne sert qu'une fois. Ils ne
          seront plus jamais affichés.
        </p>
        <ul className="grid grid-cols-2 gap-3 font-mono text-xl text-center">
          {codesSecours.map((c) => (
            <li key={c} className="rounded-lg bg-stone-100 dark:bg-stone-900 py-2">
              {c}
            </li>
          ))}
        </ul>
        <label className="flex items-center gap-3 text-lg">
          <input type="checkbox" className="h-6 w-6" checked={note} onChange={(e) => setNote(e.target.checked)} />
          J'ai noté mes codes de secours
        </label>
        <Bouton disabled={!note} onClick={() => onSuite(etapeApres)}>
          Continuer
        </Bouton>
      </Page>
    );
  }

  return (
    <Page titre="Sécuriser votre compte">
      <p className="text-lg">
        Votre rôle donne accès à des informations personnelles. Pour les protéger, la connexion demande aussi un code
        affiché sur votre téléphone.
      </p>
      <ol className="list-decimal pl-6 space-y-2 text-lg">
        <li>
          Installez une application d'authentification sur votre téléphone (par exemple Google Authenticator ou Microsoft
          Authenticator).
        </li>
        <li>Dans cette application, choisissez « Ajouter » puis « Scanner un QR code », et scannez l'image ci-dessous.</li>
        <li>Saisissez le code à 6 chiffres qui s'affiche.</li>
      </ol>
      {conf && (
        <div className="text-center space-y-2">
          <img src={imageQr(conf.uri)} alt="QR code à scanner avec l'application d'authentification" className="mx-auto w-56 h-56 bg-white p-2 rounded-lg" />
          <details className="text-base">
            <summary className="cursor-pointer">Impossible de scanner ? Saisir la clé à la main</summary>
            <p className="font-mono break-all mt-2 select-all">{conf.secret.replace(/(.{4})/g, "$1 ").trim()}</p>
          </details>
        </div>
      )}
      <form onSubmit={activer} className="space-y-5">
        <Champ
          libelle="Code à 6 chiffres"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        {erreur && <Message type="erreur">{erreur}</Message>}
        <Bouton type="submit" disabled={!conf}>
          Activer
        </Bouton>
      </form>
      <Bouton variante="secondaire" onClick={onAnnuler}>
        Annuler
      </Bouton>
    </Page>
  );
}
