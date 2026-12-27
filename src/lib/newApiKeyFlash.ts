// Hands a just-created API key from the server action to the next render of Settings ("shown only once").
// A short-lived httpOnly cookie, never the URL: a key in the query string stays in browser history and in
// proxy / server logs, and anyone could craft a link that shows a key of their own as "your new key".
export const NEW_API_KEY_COOKIE = "pf_new_api_key";

export function newApiKeyCookieOptions(production = process.env.NODE_ENV === "production") {
  return { httpOnly: true, secure: production, sameSite: "strict" as const, path: "/app/settings", maxAge: 60 };
}

/** The key to show, or null when the cookie is missing or is not one of our keys. */
export function readNewApiKey(value: string | undefined): string | null {
  return value && /^poskoo_[A-Za-z0-9_-]+$/.test(value) ? value : null;
}
