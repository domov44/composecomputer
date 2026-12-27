import { Archivo, Bodoni_Moda, Gloock, Sofia_Sans, Unbounded, Young_Serif } from "next/font/google";

const sofia = Sofia_Sans({ subsets: ["latin"], variable: "--sofia" });
const bodoni = Bodoni_Moda({ subsets: ["latin"], weight: "400", style: ["normal","italic"], variable: "--bodoni" });
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--archivo", preload: false });
const gloock = Gloock({ subsets: ["latin"], weight: "400", variable: "--gloock", preload: false });
const young = Young_Serif({ subsets: ["latin"], weight: "400", variable: "--young", preload: false });
const unbounded = Unbounded({ subsets: ["latin"], weight: "300", variable: "--unbounded", preload: false });

export const fonts = [sofia,bodoni,archivo,gloock,young,unbounded].map(font=>font.variable).join(" ");
