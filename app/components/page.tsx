import type { Metadata } from "next";
import Link from "next/link";
import Catalog from "@/components/part/Catalog";
import Outlines from "@/components/part/Outlines";
import styles from "@/components/part/Part.module.css";
import { toSteps } from "@/lib/configurator";
import { archivo, sofia } from "@/lib/fonts";
import { getBuildComponents } from "@/lib/requests/component";

export const metadata: Metadata = {
  title: "All parts | Compose Computer",
  description: "Every part of the site in 3D: cases, motherboards, processors, memory, graphics cards and power supplies.",
};

// seconds, as in lib/fetchAPI.ts: Next.js only reads a literal here
export const revalidate = 300;

export default async function ComponentsPage() {
  const steps = toSteps(await getBuildComponents());
  return (
    <main className={`${styles.root} ${archivo.variable} ${sofia.variable}`}>
      <Outlines steps={steps.map(({ id }) => id)} />
      <Catalog steps={steps} />
      <footer className={styles.end}>
        <p>Ready to put them together?</p>
        <Link className={styles.primary} href="/build">Make your build</Link>
      </footer>
    </main>
  );
}
