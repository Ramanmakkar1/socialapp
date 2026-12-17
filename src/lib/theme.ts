// Dashboard theme choice (light / dark / follow the system). Stored in a cookie so the server
// renders the right palette on the first paint (no flash); see src/app/app/ShellTools.tsx.
export const THEME_COOKIE = "pf_theme";
export type ThemeChoice = "system" | "light" | "dark";

export function parseTheme(v: string | null | undefined): ThemeChoice {
  return v === "light" || v === "dark" ? v : "system";
}

/** The next choice when the toggle is pressed: system -> light -> dark -> system. */
export function nextTheme(t: ThemeChoice): ThemeChoice {
  return t === "system" ? "light" : t === "light" ? "dark" : "system";
}

export const THEME_LABEL: Record<ThemeChoice, string> = { system: "System", light: "Light", dark: "Dark" };
