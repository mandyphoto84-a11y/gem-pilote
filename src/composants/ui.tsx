// Éléments d'interface communs : grands boutons, champs lisibles, messages clairs.
import { useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";

export function Page({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-stone-100 text-stone-900 dark:bg-stone-900 dark:text-stone-100 px-4 py-8">
      <div className="mx-auto max-w-md">
        <p className="text-center text-lg font-semibold text-teal-800 dark:text-teal-300 mb-2">GEM Pilote</p>
        <h1 className="text-3xl font-bold text-center mb-6">{titre}</h1>
        <div className="rounded-2xl bg-white dark:bg-stone-800 shadow-sm p-6 space-y-5">{children}</div>
      </div>
    </main>
  );
}

export function Champ({ libelle, aide, ...props }: { libelle: string; aide?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-lg font-medium mb-1">
        {libelle}
      </label>
      <input
        id={id}
        aria-describedby={aide ? `${id}-aide` : undefined}
        className="w-full rounded-xl border-2 border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900 px-4 py-3 text-xl focus:border-teal-700 focus:outline-none focus:ring-4 focus:ring-teal-200 dark:focus:ring-teal-900"
        {...props}
      />
      {aide && (
        <p id={`${id}-aide`} className="text-base text-stone-600 dark:text-stone-400 mt-1">
          {aide}
        </p>
      )}
    </div>
  );
}

export function Bouton({
  variante = "principal",
  children,
  ...props
}: { variante?: "principal" | "secondaire" } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const styles =
    variante === "principal"
      ? "bg-teal-700 text-white hover:bg-teal-800 disabled:bg-stone-400"
      : "bg-stone-200 text-stone-900 hover:bg-stone-300 dark:bg-stone-700 dark:text-stone-100 dark:hover:bg-stone-600";
  return (
    <button
      className={`w-full min-h-14 rounded-xl px-4 py-3 text-xl font-semibold focus:outline-none focus:ring-4 focus:ring-teal-300 ${styles}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Message({ type, children }: { type: "erreur" | "info" | "succes"; children: ReactNode }) {
  const styles = {
    erreur: "bg-red-50 text-red-900 border-red-300 dark:bg-red-950 dark:text-red-100 dark:border-red-800",
    info: "bg-sky-50 text-sky-900 border-sky-300 dark:bg-sky-950 dark:text-sky-100 dark:border-sky-800",
    succes: "bg-green-50 text-green-900 border-green-300 dark:bg-green-950 dark:text-green-100 dark:border-green-800",
  }[type];
  return (
    <div role={type === "erreur" ? "alert" : "status"} className={`rounded-xl border-2 px-4 py-3 text-lg ${styles}`}>
      {children}
    </div>
  );
}
