import type { Metadata } from "next";
import Link from "next/link";
import Catalog from "@/components/part/Catalog";
import styles from "@/components/part/Part.module.css";
import { toSteps } from "@/lib/configurator";
import { archivo, sofia } from "@/lib/fonts";
import { getBuildComponents } from "@/lib/requests/component";

export const metadata: Metadata = {
  title: "All parts | Compose Computer",
  description: "Every part of the site in 3D: cases, motherboards, processors, memory, graphics cards and power supplies.",
};

export default async function ComponentsPage({ searchParams }: PageProps<"/components">) {
  const [components, { type }] = await Promise.all([getBuildComponents(), searchParams]);
  return (
    <main className={`${styles.root} ${archivo.variable} ${sofia.variable}`}>
      <Catalog steps={toSteps(components)} initial={typeof type === "string" ? type : null} />
      <footer className={styles.end}>
        <p>Ready to put them together?</p>
        <Link className={styles.primary} href="/build">Make your build</Link>
      </footer>
    </main>
  );
}
