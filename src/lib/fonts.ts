import { Instrument_Sans, Instrument_Serif, Lexend, Outfit } from "next/font/google";

export const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-instrument-sans",
});

export const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
});

// Homepage rebrand (2026-12-17). Both families are SIL Open Font Licence, loaded with only the weights the
// page uses. Outfit = headings (geometric, single-storey "a", medium weight); Lexend = body, nav, buttons, labels.
export const outfit = Outfit({
  subsets: ["latin"],
  weight: ["500", "600"],
  display: "swap",
  variable: "--font-outfit",
});

export const lexend = Lexend({
  subsets: ["latin"],
  weight: ["300", "400", "500"],
  display: "swap",
  variable: "--font-lexend",
});
