"use client";

import {
  createContext,
  startTransition,
  useActionState,
  useContext,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import type { Erreurs } from "#core/saisie.ts";

export type EtatFormulaire = { erreurs?: Erreurs; message?: string };
export type ActionFormulaire = (etat: EtatFormulaire, donnees: FormData) => Promise<EtatFormulaire>;

const ContexteErreurs = createContext<Erreurs>({});

export function Formulaire({
  action,
  bouton,
  viderApres = false,
  children,
}: {
  action: ActionFormulaire;
  bouton: string;
  /** Vide le formulaire après un envoi réussi. */
  viderApres?: boolean;
  children: ReactNode;
}) {
  const [etat, envoyer, enCours] = useActionState(
    async (precedent: EtatFormulaire, { formulaire, donnees }: { formulaire: HTMLFormElement; donnees: FormData }) => {
      const suivant = await action(precedent, donnees);
      if (viderApres && suivant && !suivant.erreurs) formulaire.reset();
      return suivant ?? {};
    },
    {},
  );
  return (
    <form
      noValidate
      // onSubmit plutôt que action={} : React viderait les champs après une erreur.
      onSubmit={(e) => {
        e.preventDefault();
        const formulaire = e.currentTarget;
        const donnees = new FormData(formulaire);
        startTransition(() => envoyer({ formulaire, donnees }));
      }}
    >
      <ContexteErreurs value={etat.erreurs ?? {}}>
        <div className="champs">{children}</div>
      </ContexteErreurs>
      {etat.erreurs?.general && (
        <p className="erreur bloc" role="alert">
          {etat.erreurs.general}
        </p>
      )}
      <div className="rangee">
        <button type="submit" className="principal" disabled={enCours}>
          {enCours ? "Enregistrement…" : bouton}
        </button>
        <span role="status">{etat.message}</span>
      </div>
    </form>
  );
}

function Enveloppe({
  nom,
  label,
  aide,
  large,
  children,
}: {
  nom: string;
  label: string;
  aide?: string;
  large?: boolean;
  children: (attributs: { id: string; name: string; "aria-invalid": boolean; "aria-describedby"?: string }) => ReactNode;
}) {
  const id = useId();
  const erreur = useContext(ContexteErreurs)[nom];
  const note = erreur ?? aide;
  return (
    <div className={large ? "champ large" : "champ"}>
      <label htmlFor={id}>{label}</label>
      {children({
        id,
        name: nom,
        "aria-invalid": Boolean(erreur),
        "aria-describedby": note ? `${id}-note` : undefined,
      })}
      {note && (
        <small id={`${id}-note`} className={erreur ? "erreur" : undefined}>
          {note}
        </small>
      )}
    </div>
  );
}

export function Champ({
  nom,
  label,
  aide,
  large,
  suggestions,
  ...attributs
}: {
  nom: string;
  label: string;
  aide?: string;
  large?: boolean;
  suggestions?: string[];
} & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Enveloppe nom={nom} label={label} aide={aide} large={large}>
      {(a) => (
        <>
          <input autoComplete="off" {...attributs} {...a} list={suggestions && `${a.id}-liste`} />
          {suggestions && (
            <datalist id={`${a.id}-liste`}>
              {suggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          )}
        </>
      )}
    </Enveloppe>
  );
}

export const Montant = (p: { nom: string; label: string; aide?: string; defaultValue?: string }) => (
  <Champ {...p} inputMode="decimal" placeholder="0,00" />
);

export const TexteLong = ({ nom, label, aide, defaultValue }: { nom: string; label: string; aide?: string; defaultValue?: string }) => (
  <Enveloppe nom={nom} label={label} aide={aide} large>
    {(a) => <textarea {...a} rows={4} defaultValue={defaultValue} />}
  </Enveloppe>
);

export function Selection({
  nom,
  label,
  options,
  aide,
  large,
  defaultValue = "",
}: {
  nom: string;
  label: string;
  options: Record<string, string>;
  aide?: string;
  large?: boolean;
  defaultValue?: string;
}) {
  return (
    <Enveloppe nom={nom} label={label} aide={aide} large={large}>
      {(a) => (
        <select {...a} defaultValue={defaultValue}>
          {defaultValue === "" && <option value="">Choisir…</option>}
          {Object.entries(options).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      )}
    </Enveloppe>
  );
}
