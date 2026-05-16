import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,31}$/;
const RESERVED_SLUGS = new Set([
  "admin", "api", "app", "auth", "file", "files", "s", "static",
  "assets", "public", "login", "signup", "settings", "dashboard",
  "tivaqr", "tiva", "qr", "help", "about", "contact", "privacy", "terms",
]);

async function hashPassword(password: string, saltHex: string) {
  const enc = new TextEncoder();
  const data = enc.encode(`${saltHex}:${password}`);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function randomSaltHex(bytes = 16) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* ---------- check slug availability ---------- */
export const checkSlugAvailable = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z.object({ slug: z.string().min(3).max(32) }).parse(input),
  )
  .handler(async ({ data }) => {
    const slug = data.slug.toLowerCase().trim();
    if (!SLUG_RE.test(slug)) return { available: false, reason: "format" as const };
    if (RESERVED_SLUGS.has(slug)) return { available: false, reason: "reserved" as const };
    const { data: row, error } = await supabaseAdmin
      .from("pdf_files")
      .select("id")
      .ilike("slug", slug)
      .maybeSingle();
    if (error) throw error;
    return { available: !row, reason: row ? ("taken" as const) : null };
  });

/* ---------- create / register a PDF link ---------- */
export const createPdfLink = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z.object({
      id: z.string().uuid(),
      file_name: z.string().min(1).max(500),
      file_size: z.number().int().min(1).max(1024 * 1024 * 1024),
      storage_path: z.string().min(1).max(500),
      slug: z.string().min(3).max(32).optional().nullable(),
      password: z.string().min(4).max(128).optional().nullable(),
      expires_at: z.string().datetime().optional().nullable(),
      max_scans: z.number().int().min(1).max(1_000_000).optional().nullable(),
    }).parse(input),
  )
  .handler(async ({ data }) => {
    let slug: string | null = null;
    if (data.slug) {
      slug = data.slug.toLowerCase().trim();
      if (!SLUG_RE.test(slug)) throw new Error("Invalid slug format");
      if (RESERVED_SLUGS.has(slug)) throw new Error("This slug is reserved");
      const { data: existing } = await supabaseAdmin
        .from("pdf_files")
        .select("id")
        .ilike("slug", slug)
        .maybeSingle();
      if (existing) throw new Error("That slug is already taken");
    }

    let password_hash: string | null = null;
    let password_salt: string | null = null;
    if (data.password) {
      password_salt = randomSaltHex();
      password_hash = await hashPassword(data.password, password_salt);
    }

    const { error } = await supabaseAdmin.from("pdf_files").insert({
      id: data.id,
      file_name: data.file_name,
      file_size: data.file_size,
      storage_path: data.storage_path,
      slug,
      password_hash,
      password_salt,
      expires_at: data.expires_at,
      max_scans: data.max_scans,
    });
    if (error) throw error;
    return { id: data.id, slug };
  });

/* ---------- resolve / unlock a link ---------- */
type ResolveResult =
  | { status: "ok"; url: string; file_name: string }
  | { status: "password_required"; file_name: string }
  | { status: "wrong_password"; file_name: string }
  | { status: "expired" }
  | { status: "exhausted" }
  | { status: "not_found" };

export const resolveLink = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z.object({
      key: z.string().min(1).max(120),
      type: z.enum(["id", "slug"]),
      password: z.string().max(128).optional(),
    }).parse(input),
  )
  .handler(async ({ data }): Promise<ResolveResult> => {
    const query = supabaseAdmin
      .from("pdf_files")
      .select("id, file_name, storage_path, password_hash, password_salt, expires_at, max_scans, scan_count");

    const { data: row, error } =
      data.type === "id"
        ? await query.eq("id", data.key).maybeSingle()
        : await query.ilike("slug", data.key).maybeSingle();

    if (error || !row) return { status: "not_found" };

    if (row.expires_at && new Date(row.expires_at).getTime() < Date.now())
      return { status: "expired" };
    if (row.max_scans != null && row.scan_count >= row.max_scans)
      return { status: "exhausted" };

    if (row.password_hash && row.password_salt) {
      if (!data.password) return { status: "password_required", file_name: row.file_name };
      const hashed = await hashPassword(data.password, row.password_salt);
      if (hashed !== row.password_hash)
        return { status: "wrong_password", file_name: row.file_name };
    }

    // increment scan_count (best effort)
    await supabaseAdmin
      .from("pdf_files")
      .update({ scan_count: (row.scan_count ?? 0) + 1 })
      .eq("id", row.id);

    const { data: signed, error: signErr } = await supabaseAdmin
      .storage
      .from("pdfs")
      .createSignedUrl(row.storage_path, 60 * 10); // 10 minutes
    if (signErr || !signed?.signedUrl) return { status: "not_found" };
    return { status: "ok", url: signed.signedUrl, file_name: row.file_name };
  });
