import { Instrument_Sans, Instrument_Serif, Outfit } from "next/font/google";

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

// Homepage (impact.com-style rebrand, 2026-12-17): geometric sans, SIL Open Font Licence.
// Variable font = one file for every weight the page uses (400-700).
export const outfit = Outfit({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-outfit",
});
