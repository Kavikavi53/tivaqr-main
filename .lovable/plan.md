
# Tiva QR – Next-level upgrades

Three workstreams based on your picks. All keep the no-login, single-page feel.

---

## 1. Smart short link (custom slug + password + expiry)

Today every PDF gets a random UUID URL. We'll upgrade the link itself.

**What you'll see in the UI** (new "Link settings" card under the upload box, before Customize):
- **Custom short link**: `tivaqr.app/s/your-name` — auto-validated (3–32 chars, lowercase letters/numbers/dashes, availability check while typing).
- **Password protect** (toggle): set a password; scanners get a clean lock screen asking for it before the PDF opens.
- **Expiry**: choose "Never / 1 hour / 24 hours / 7 days / 30 days / Custom date".
- **Max scans** (optional): auto-disable after N opens.
- After upload, a "Link settings" badge row shows current state (🔒 Password · ⏰ Expires in 6d · 👁 47/100 scans).

**Technical details**
- Add columns to `pdf_files`: `slug` (unique, nullable), `password_hash` (text, nullable), `expires_at` (timestamptz, nullable), `max_scans` (int, nullable), `scan_count` (int, default 0).
- New route `src/routes/s.$slug.tsx` (and keep `/file/$id` working for old links). Resolves slug → file, checks expiry/scan-cap, renders password gate or redirects to signed PDF URL.
- Server fns in `src/lib/links.functions.ts`:
  - `checkSlugAvailable({ slug })` — public read.
  - `createPdfLink({ id, slug?, password?, expiresAt?, maxScans? })` — replaces the current direct insert; hashes password with Web Crypto SHA-256 + salt.
  - `unlockLink({ slug, password })` — verifies hash, increments `scan_count`, returns the signed PDF URL.
- Tighten RLS: drop the current "Anyone can view pdf_files" policy and route reads through the server fn (admin client) so password hashes and storage paths never reach the browser. Public insert stays.

---

## 2. Installable app (manifest-only, no service worker)

You picked "PWA + offline install". Recommended approach: **installable web app via manifest only** — no service worker. This gives you the "Add to Home Screen" experience on iOS/Android and a standalone window on desktop, without the cache-staleness problems a service worker causes inside Lovable's preview.

**Trade-off**: full offline-while-no-network support requires a service worker, which is risky in this preview environment. If you really need offline PDF viewing later, we can add it as a guarded follow-up — say the word.

**Technical details**
- Add `public/manifest.webmanifest` with name "Tiva QR", short_name "TivaQR", `display: "standalone"`, theme/background colors matching the neon palette, and icon entries.
- Generate `public/icon-192.png`, `public/icon-512.png`, `public/icon-maskable.png`, and `public/apple-touch-icon.png` from the existing Tiva QR logo (premium image gen, square crop).
- Wire `<link rel="manifest">`, `<link rel="apple-touch-icon">`, `<meta name="theme-color">`, `<meta name="apple-mobile-web-app-capable">` into the `__root.tsx` head.
- Add a subtle "Install app" button in the header that calls the captured `beforeinstallprompt` event on supported browsers; hide it once installed.

---

## 3. Landing page enhancements

Sharpen the marketing surface around the (already great) generator:

- **Live demo strip in hero** — animated mock QR that morphs through the preset styles every 2s, so visitors immediately get what the product does without scrolling.
- **Animated counter row** — replace the static stat chips with count-up animation on scroll (Total PDFs converted, Avg build time, Countries reached, Uptime).
- **"Loved by creators" testimonial carousel** — 4–6 short quotes with avatars (placeholder personas), neon glass cards, auto-advancing.
- **Use-case grid** — 6 mini cards: Restaurants (menus), Real estate (brochures), Educators (notes), Weddings (invites), Events (tickets), Resumes. Each links/scrolls to the uploader.
- **Comparison table** — "Tiva QR vs typical free QR sites" (3 columns of green/red checkmarks: 1 GB uploads, password protect, expiry, custom slug, no login, no watermark).
- **Sticky scroll CTA** — slim bar appearing after the hero leaves view: "Generate your QR →" jumping back to the uploader.
- **Theme toggle** — neon dark (current) ↔ daylight glass theme, persisted in localStorage.
- **Polish pass** — scroll-reveal fade-ups on every section, smoother section dividers, refined FAQ open/close animation.

---

## Build order

1. Database migration + new server fns + route for short links (foundation, requires your approval on the migration).
2. UI: "Link settings" card, password unlock page, scan badges.
3. Manifest + icons + install button.
4. Landing page enhancements (hero live demo → counters → testimonials → use cases → comparison → sticky CTA → theme toggle).

Approve the plan and I'll start with the migration.
