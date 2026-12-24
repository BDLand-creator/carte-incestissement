import Link from "next/link";

export default function Introuvable() {
  return (
    <>
      <h1>Page introuvable</h1>
      <p>
        Cet élément a peut-être été supprimé. <Link href="/">Retour au tableau de bord</Link>
      </p>
    </>
  );
}
