import type { Metadata } from "next";
import Link from "next/link";
import Catalog from "@/components/part/Catalog";
import styles from "@/components/part/Part.module.css";
import { toSteps } from "@/lib/configurator";
import { archivo, sofia } from "@/lib/fonts";
import { getBuildComponents } from "@/lib/requests/component";

export const metadata: Metadata = {
  title: "Tous les composants | Compose Computer",
  description: "Toutes les pièces du site en 3D : boîtiers, cartes mères, processeurs, mémoire, cartes graphiques et alimentations.",
};

export default async function ComponentsPage({ searchParams }: PageProps<"/components">) {
  const [components, { type }] = await Promise.all([getBuildComponents(), searchParams]);
  return (
    <main lang="fr" className={`${styles.root} ${archivo.variable} ${sofia.variable}`}>
      <Catalog steps={toSteps(components)} initial={typeof type === "string" ? type : null} />
      <footer className={styles.end}>
        <p>Prêt à les assembler ?</p>
        <Link className={styles.primary} href="/build">Composer un PC</Link>
      </footer>
    </main>
  );
}
