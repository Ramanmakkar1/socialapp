// Signatures, the pure part: a workspace keeps short reusable caption endings; one may be "auto add"
// (appended to the caption of every NEW post in the composer). Client-safe: no database here
// (see src/lib/signatureStore.ts). Table: socialapp.signatures (migration 058).
import { insertAtCursor } from "@/lib/captionInsert";

export const SIGNATURE_NAME_MAX = 80;
export const SIGNATURE_MAX_CHARS = 2000;
/** Signatures a workspace can keep. */
export const SIGNATURE_LIMIT = 20;

export type Signature = {
  id: string;
  name: string;
  content: string;
  auto_add: boolean;
};

export type SignatureInput = { name: string; content: string };
export type SignatureCheck = { ok: true; name: string; content: string } | { ok: false; error: string };

/** Line endings to "\n", no trailing spaces on lines, no blank lines at either end. */
function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .replace(/^\n+|\n+$/g, "");
}

/** Validates and cleans what the settings form sends. Never trusts types: it is called from server actions. */
export function cleanSignatureInput(input: { name?: unknown; content?: unknown }): SignatureCheck {
  const name = typeof input.name === "string" ? input.name.replace(/\s+/g, " ").trim() : "";
  const content = typeof input.content === "string" ? tidy(input.content) : "";
  if (!name) return { ok: false, error: "Give the signature a short name." };
  if (name.length > SIGNATURE_NAME_MAX) return { ok: false, error: `Signature names must be ${SIGNATURE_NAME_MAX} characters or fewer.` };
  if (!content.trim()) return { ok: false, error: "Write the signature text." };
  if (content.length > SIGNATURE_MAX_CHARS) return { ok: false, error: "A signature can be up to 2,000 characters." };
  return { ok: true, name, content };
}

/**
 * The caption with the signature at the end, one blank line after the text. A caption that already
 * ends with this signature is returned unchanged, so adding it twice (auto add + a click, or two
 * effect runs) never doubles it.
 */
export function appendSignature(caption: string, signature: string): string {
  const sig = tidy(signature ?? "");
  if (!sig.trim()) return caption;
  const body = caption.replace(/\s+$/, "");
  if (body.endsWith(sig)) return caption;
  const piece = body === "" ? sig : `\n\n${sig}`;
  return insertAtCursor(body, body.length, body.length, piece).text;
}

/** The workspace's auto-add signature, if one is set. */
export function autoSignature(signatures: Signature[]): Signature | null {
  return signatures.find((s) => s.auto_add) ?? null;
}

/** One-line preview for lists and menus. */
export function signaturePreview(content: string, max = 90): string {
  const text = content.replace(/\s+/g, " ").trim();
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}
