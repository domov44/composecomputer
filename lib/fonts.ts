import { Archivo, Sofia_Sans } from "next/font/google";

/** Titles, in the wide cut of the font. */
export const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-title" });
export const sofia = Sofia_Sans({ subsets: ["latin"], variable: "--font-sofia" });
