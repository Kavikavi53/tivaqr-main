import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type QRCodeStyling from "qr-code-styling";
import { useServerFn } from "@tanstack/react-start";
import {
  UploadCloud,
  FileText,
  Download,
  Link as LinkIcon,
  Image as ImageIcon,
  Sparkles,
  QrCode,
  Loader2,
  Check,
  X,
  Zap,
  Palette,
  Shapes,
  Settings2,
  Wand2,
  Shuffle,
  RotateCcw,
  MessageCircle,
  Lock,
  Clock,
  Eye,
  Link2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import QrPreview, { type QrConfig } from "@/components/QrPreview";
import tivaLogo from "@/assets/tiva-qr-logo.png";
import { checkSlugAvailable, createPdfLink } from "@/lib/links.functions";

export const Route = createFileRoute("/")({
  component: Index,
});

type Uploaded = { id: string; url: string; name: string; size: number; slug: string | null; hasPassword: boolean; expiresAt: string | null; maxScans: number | null };

type LinkSettings = {
  slug: string;
  password: string;
  expiry: "never" | "1h" | "24h" | "7d" | "30d";
  maxScans: string; // string for input
};

const DEFAULT_LINK_SETTINGS: LinkSettings = {
  slug: "",
  password: "",
  expiry: "never",
  maxScans: "",
};

function expiryToDate(e: LinkSettings["expiry"]): string | null {
  const ms: Record<LinkSettings["expiry"], number> = {
    never: 0,
    "1h": 60 * 60 * 1000,
    "24h": 24 * 60 * 60 * 1000,
    "7d": 7 * 24 * 60 * 60 * 1000,
    "30d": 30 * 24 * 60 * 60 * 1000,
  };
  if (e === "never") return null;
  return new Date(Date.now() + ms[e]).toISOString();
}

const DEFAULT_CONFIG: QrConfig = {
  data: "https://tivaqr.app",
  size: 420,
  margin: 8,
  fgColor: "#000000",
  fgColor2: "#000000",
  useGradient: false,
  gradientType: "linear",
  gradientRotation: 45,
  bgColor: "#ffffff",
  bgColor2: "#ffffff",
  useBgGradient: false,
  bgTransparent: false,
  dotType: "square",
  cornerSquareType: "square",
  cornerDotType: "square",
  eyeColor: "#000000",
  errorCorrection: "H",
  logo: undefined,
  logoSize: 0.25,
  hideBgDots: true,
};

type Preset = {
  name: string;
  fg: string;
  fg2: string;
  bg: string;
  bg2: string;
  bgGradient: boolean;
  eye: string;
};

const PRESETS: Preset[] = [
  { name: "Cyber", fg: "#22d3ee", fg2: "#e879f9", bg: "#0a0a17", bg2: "#1a0a2e", bgGradient: false, eye: "#22d3ee" },
  { name: "Sunset", fg: "#ff6b35", fg2: "#f7d038", bg: "#1a0a0a", bg2: "#2e0a1a", bgGradient: true, eye: "#ff6b35" },
  { name: "Ocean", fg: "#06b6d4", fg2: "#3b82f6", bg: "#ffffff", bg2: "#e0f2fe", bgGradient: false, eye: "#0ea5e9" },
  { name: "Forest", fg: "#10b981", fg2: "#84cc16", bg: "#0a1a14", bg2: "#0f2922", bgGradient: true, eye: "#10b981" },
  { name: "Royal", fg: "#a855f7", fg2: "#ec4899", bg: "#0f0a1a", bg2: "#1a0a2e", bgGradient: true, eye: "#c084fc" },
  { name: "Mono", fg: "#000000", fg2: "#000000", bg: "#ffffff", bg2: "#ffffff", bgGradient: false, eye: "#000000" },
  { name: "Gold", fg: "#fbbf24", fg2: "#f59e0b", bg: "#0a0a0a", bg2: "#1a1a0a", bgGradient: true, eye: "#fde047" },
  { name: "Coral", fg: "#fb7185", fg2: "#f472b6", bg: "#fff1f2", bg2: "#ffe4e6", bgGradient: true, eye: "#e11d48" },
];

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function Index() {
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploaded, setUploaded] = useState<Uploaded | null>(null);
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState<"style" | "colors" | "advanced">("style");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const qrInstance = useRef<QRCodeStyling | null>(null);

  const [config, setConfig] = useState<QrConfig>(DEFAULT_CONFIG);

  useEffect(() => {
    if (uploaded) setConfig((c) => ({ ...c, data: uploaded.url }));
  }, [uploaded]);

  const [linkSettings, setLinkSettings] = useState<LinkSettings>(DEFAULT_LINK_SETTINGS);
  const [slugStatus, setSlugStatus] = useState<"idle" | "checking" | "ok" | "taken" | "invalid" | "reserved">("idle");

  const checkSlug = useServerFn(checkSlugAvailable);
  const createLink = useServerFn(createPdfLink);

  // Debounced slug availability check
  useEffect(() => {
    const s = linkSettings.slug.trim().toLowerCase();
    if (!s) { setSlugStatus("idle"); return; }
    if (!/^[a-z0-9][a-z0-9-]{2,31}$/.test(s)) { setSlugStatus("invalid"); return; }
    setSlugStatus("checking");
    const t = setTimeout(async () => {
      try {
        const r = await checkSlug({ data: { slug: s } });
        if (r.available) setSlugStatus("ok");
        else if (r.reason === "reserved") setSlugStatus("reserved");
        else setSlugStatus("taken");
      } catch { setSlugStatus("idle"); }
    }, 350);
    return () => clearTimeout(t);
  }, [linkSettings.slug, checkSlug]);

  const handleFiles = useCallback(async (files: FileList | null) => {
    if (!files || !files[0]) return;
    const file = files[0];
    if (file.type !== "application/pdf") return toast.error("Please upload a PDF file.");
    if (file.size > 1024 * 1024 * 1024) return toast.error("File too large (1 GB max).");

    const slugRaw = linkSettings.slug.trim().toLowerCase();
    if (slugRaw && !["ok"].includes(slugStatus)) {
      return toast.error("Pick an available short link first.");
    }
    if (linkSettings.password && linkSettings.password.length < 4) {
      return toast.error("Password must be at least 4 characters.");
    }
    const maxScans = linkSettings.maxScans ? parseInt(linkSettings.maxScans, 10) : null;
    if (maxScans !== null && (isNaN(maxScans) || maxScans < 1)) {
      return toast.error("Max scans must be a positive number.");
    }

    setUploading(true);
    try {
      const id = crypto.randomUUID();
      const path = `${id}.pdf`;
      const { error: upErr } = await supabase.storage
        .from("pdfs")
        .upload(path, file, { contentType: "application/pdf", upsert: false });
      if (upErr) throw upErr;

      const expiresAt = expiryToDate(linkSettings.expiry);
      const created = await createLink({
        data: {
          id,
          file_name: file.name,
          file_size: file.size,
          storage_path: path,
          slug: slugRaw || null,
          password: linkSettings.password || null,
          expires_at: expiresAt,
          max_scans: maxScans,
        },
      });
      const url = created.slug
        ? `${window.location.origin}/s/${created.slug}`
        : `${window.location.origin}/file/${id}`;
      setUploaded({
        id,
        url,
        name: file.name,
        size: file.size,
        slug: created.slug,
        hasPassword: !!linkSettings.password,
        expiresAt,
        maxScans,
      });
      toast.success("QR code generated!");
    } catch (e: unknown) {
      console.error(e);
      const msg = e instanceof Error ? e.message : "Upload failed. Please try again.";
      toast.error(msg);
    } finally {
      setUploading(false);
    }
  }, [linkSettings, slugStatus, createLink]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    handleFiles(e.dataTransfer.files);
  };

  const download = (ext: "png" | "svg" | "jpeg") => {
    qrInstance.current?.download({ name: `tivaqr-${uploaded?.id ?? "preview"}`, extension: ext });
  };

  const copyLink = async () => {
    if (!uploaded) return;
    await navigator.clipboard.writeText(uploaded.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const onLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => setConfig((c) => ({ ...c, logo: reader.result as string }));
    reader.readAsDataURL(f);
  };

  const reset = () => {
    setUploaded(null);
    setConfig(DEFAULT_CONFIG);
    setLinkSettings(DEFAULT_LINK_SETTINGS);
    setSlugStatus("idle");
  };

  const applyPreset = (p: Preset) => {
    setConfig((c) => ({
      ...c,
      fgColor: p.fg,
      fgColor2: p.fg2,
      bgColor: p.bg,
      bgColor2: p.bg2,
      useBgGradient: p.bgGradient,
      bgTransparent: false,
      eyeColor: p.eye,
      useGradient: p.fg !== p.fg2,
    }));
  };

  const randomize = () => {
    const dots = ["square", "dots", "rounded", "extra-rounded", "classy", "classy-rounded"] as const;
    const eyes = ["square", "dot", "extra-rounded"] as const;
    const eyeDots = ["square", "dot"] as const;
    const p = PRESETS[Math.floor(Math.random() * PRESETS.length)];
    setConfig((c) => ({
      ...c,
      fgColor: p.fg,
      fgColor2: p.fg2,
      bgColor: p.bg,
      bgColor2: p.bg2,
      useBgGradient: p.bgGradient,
      eyeColor: p.eye,
      useGradient: true,
      dotType: dots[Math.floor(Math.random() * dots.length)],
      cornerSquareType: eyes[Math.floor(Math.random() * eyes.length)],
      cornerDotType: eyeDots[Math.floor(Math.random() * eyeDots.length)],
      gradientRotation: Math.floor(Math.random() * 360),
    }));
  };

  const dotStyles = useMemo(
    () =>
      [
        { v: "square", label: "Square" },
        { v: "rounded", label: "Rounded" },
        { v: "dots", label: "Dots" },
        { v: "extra-rounded", label: "Soft" },
        { v: "classy", label: "Classy" },
        { v: "classy-rounded", label: "Classy+" },
      ] as const,
    []
  );

  const eyeStyles = [
    { v: "square", label: "Square" },
    { v: "extra-rounded", label: "Rounded" },
    { v: "dot", label: "Dot" },
  ] as const;

  const eyeDotStyles = [
    { v: "square", label: "Square" },
    { v: "dot", label: "Dot" },
  ] as const;

  const ecLevels = [
    { v: "L", label: "L · 7%" },
    { v: "M", label: "M · 15%" },
    { v: "Q", label: "Q · 25%" },
    { v: "H", label: "H · 30%" },
  ] as const;

  return (
    <div className="min-h-screen relative overflow-hidden">
      {/* Animated background */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-40 -left-40 size-[520px] rounded-full bg-[var(--neon)] opacity-20 blur-[120px] animate-floaty" />
        <div className="absolute top-1/3 -right-40 size-[480px] rounded-full bg-[var(--neon-2)] opacity-20 blur-[120px] animate-floaty" style={{ animationDelay: "1.2s" }} />
        <div className="absolute -bottom-40 left-1/3 size-[420px] rounded-full bg-[var(--neon)] opacity-15 blur-[120px] animate-floaty" style={{ animationDelay: "2.4s" }} />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,oklch(1_0_0/3%)_1px,transparent_1px),linear-gradient(to_bottom,oklch(1_0_0/3%)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
      </div>

      <header className="px-6 sm:px-10 py-6 flex items-center justify-between max-w-7xl mx-auto">
        <a href="/" className="flex items-center gap-3 group">
          <div className="size-12 rounded-2xl grid place-items-center neon-glow pulse-ring overflow-hidden bg-black/40">
            <img src={tivaLogo} alt="Tiva QR logo" className="size-full object-contain group-hover:scale-105 transition" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">
              TIVA <span className="neon-text">QR</span>
            </h1>
            <p className="text-[11px] text-muted-foreground">Scan · Access · Share</p>
          </div>
        </a>
        <nav className="hidden md:flex items-center gap-1 glass rounded-full px-2 py-1 text-xs">
          <a href="#features" className="px-3 py-1.5 rounded-full hover:bg-white/10 transition">Features</a>
          <a href="#how" className="px-3 py-1.5 rounded-full hover:bg-white/10 transition">How it works</a>
          <a href="#faq" className="px-3 py-1.5 rounded-full hover:bg-white/10 transition">FAQ</a>
        </nav>
        <div className="hidden sm:flex items-center gap-2 text-xs glass px-3 py-1.5 rounded-full neon-border">
          <Zap className="size-3.5 text-primary" />
          <span className="font-semibold">Ultra Pro Max</span>
        </div>
      </header>

      <section className="px-6 sm:px-10 pt-8 pb-12 text-center max-w-5xl mx-auto">
        <div className="inline-flex items-center gap-2 glass px-3 py-1.5 rounded-full text-xs mb-6 neon-border">
          <span className="size-1.5 rounded-full bg-primary animate-pulse" />
          <Sparkles className="size-3.5 text-secondary" />
          No login · Unlimited QRs · 1 GB PDFs
        </div>
        <h2 className="text-5xl sm:text-7xl font-bold leading-[1] tracking-tight">
          Turn any PDF into a
          <br />
          <span className="neon-text">smart QR code</span>
        </h2>
        <p className="mt-6 text-base sm:text-lg text-muted-foreground max-w-2xl mx-auto">
          Upload, customize, and share in seconds. Studio-grade QR designer with WhatsApp-ready
          links — production polish, zero friction.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3 text-xs text-muted-foreground">
          {[
            { k: "1 GB", v: "Max upload" },
            { k: "0", v: "Logins required" },
            { k: "∞", v: "QRs generated" },
            { k: "<2s", v: "QR build time" },
          ].map((s) => (
            <div key={s.v} className="glass rounded-2xl px-4 py-2.5 flex items-center gap-2">
              <span className="font-bold text-base neon-text">{s.k}</span>
              <span>{s.v}</span>
            </div>
          ))}
        </div>
      </section>

      <main className="px-6 sm:px-10 pb-20 max-w-7xl mx-auto grid lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 space-y-6">
          {/* Upload */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            className={`glass-strong rounded-3xl p-8 sm:p-12 text-center transition-all relative overflow-hidden ${
              dragOver ? "neon-border neon-glow scale-[1.01]" : ""
            }`}
          >
            {dragOver && <div className="absolute inset-0 shimmer pointer-events-none" />}
            {!uploaded ? (
              <>
                <div
                  className={`mx-auto size-20 rounded-2xl btn-neon grid place-items-center mb-6 ${
                    uploading ? "" : "animate-floaty"
                  }`}
                >
                  {uploading ? <Loader2 className="size-9 animate-spin" /> : <UploadCloud className="size-9" />}
                </div>
                <h3 className="text-2xl font-semibold">
                  {uploading ? "Generating QR…" : "Drop your PDF here"}
                </h3>
                <p className="text-muted-foreground mt-2">or click to browse · max 1 GB</p>
                <button
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-neon mt-6 px-6 py-3 rounded-xl font-semibold disabled:opacity-50"
                >
                  {uploading ? "Uploading…" : "Choose PDF"}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={(e) => handleFiles(e.target.files)}
                />
              </>
            ) : (
              <div className="flex items-center gap-4 text-left">
                <div className="size-14 shrink-0 rounded-xl glass grid place-items-center">
                  <FileText className="size-7 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Check className="size-4 text-primary" />
                    <span className="text-xs uppercase tracking-wider text-primary">Ready</span>
                  </div>
                  <p className="font-medium truncate">{uploaded.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatBytes(uploaded.size)} · {uploaded.url.replace(/^https?:\/\//, "")}
                  </p>
                </div>
                <button
                  onClick={reset}
                  className="size-9 grid place-items-center rounded-lg glass hover:bg-white/10 transition"
                  aria-label="Upload another"
                >
                  <X className="size-4" />
                </button>
              </div>
            )}
          </div>

          {/* Link Settings — short link, password, expiry, scan limit */}
          {!uploaded ? (
            <div className="glass-strong rounded-3xl p-6 sm:p-8 space-y-5">
              <div className="flex items-center gap-2">
                <div className="size-8 rounded-lg btn-neon grid place-items-center">
                  <Link2 className="size-4" />
                </div>
                <div>
                  <h3 className="font-semibold leading-tight">Link settings</h3>
                  <p className="text-[11px] text-muted-foreground">Smart link controls — all optional</p>
                </div>
              </div>

              {/* Custom slug */}
              <div>
                <Label>Custom short link</Label>
                <div className="mt-2 flex items-center glass rounded-xl overflow-hidden focus-within:neon-border">
                  <span className="px-3 py-3 text-xs text-muted-foreground border-r border-white/10 select-none">
                    tivaqr/s/
                  </span>
                  <input
                    type="text"
                    value={linkSettings.slug}
                    onChange={(e) =>
                      setLinkSettings((s) => ({
                        ...s,
                        slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 32),
                      }))
                    }
                    placeholder="your-name"
                    className="flex-1 bg-transparent px-3 py-3 text-sm outline-none"
                  />
                  <span className="px-3 text-xs">
                    {slugStatus === "checking" && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
                    {slugStatus === "ok" && <Check className="size-4 text-primary" />}
                    {slugStatus === "taken" && <span className="text-destructive">Taken</span>}
                    {slugStatus === "reserved" && <span className="text-destructive">Reserved</span>}
                    {slugStatus === "invalid" && <span className="text-secondary">3–32 a–z 0–9 -</span>}
                  </span>
                </div>
              </div>

              {/* Password */}
              <div>
                <Label>Password protect</Label>
                <div className="mt-2 flex items-center glass rounded-xl overflow-hidden focus-within:neon-border">
                  <Lock className="size-4 ml-3 text-muted-foreground" />
                  <input
                    type="password"
                    value={linkSettings.password}
                    onChange={(e) => setLinkSettings((s) => ({ ...s, password: e.target.value.slice(0, 128) }))}
                    placeholder="Optional · min 4 chars"
                    className="flex-1 bg-transparent px-3 py-3 text-sm outline-none"
                  />
                </div>
              </div>

              {/* Expiry */}
              <div>
                <Label>Expiry</Label>
                <div className="mt-2 grid grid-cols-5 gap-2">
                  {([
                    { v: "never", label: "Never" },
                    { v: "1h", label: "1 h" },
                    { v: "24h", label: "24 h" },
                    { v: "7d", label: "7 d" },
                    { v: "30d", label: "30 d" },
                  ] as const).map((o) => (
                    <button
                      key={o.v}
                      onClick={() => setLinkSettings((s) => ({ ...s, expiry: o.v }))}
                      className={`px-2 py-2 rounded-lg text-xs transition ${
                        linkSettings.expiry === o.v ? "btn-neon font-semibold" : "glass hover:bg-white/10"
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Max scans */}
              <div>
                <Label>Max scans (optional)</Label>
                <div className="mt-2 flex items-center glass rounded-xl overflow-hidden focus-within:neon-border">
                  <Eye className="size-4 ml-3 text-muted-foreground" />
                  <input
                    type="number"
                    min={1}
                    value={linkSettings.maxScans}
                    onChange={(e) => setLinkSettings((s) => ({ ...s, maxScans: e.target.value.slice(0, 7) }))}
                    placeholder="Unlimited"
                    className="flex-1 bg-transparent px-3 py-3 text-sm outline-none"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="glass-strong rounded-3xl p-5 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-muted-foreground mr-1">Active:</span>
              {uploaded.slug && (
                <span className="px-3 py-1.5 rounded-full glass flex items-center gap-1.5">
                  <Link2 className="size-3.5 text-primary" /> /s/{uploaded.slug}
                </span>
              )}
              {uploaded.hasPassword && (
                <span className="px-3 py-1.5 rounded-full glass flex items-center gap-1.5">
                  <Lock className="size-3.5 text-secondary" /> Password
                </span>
              )}
              {uploaded.expiresAt && (
                <span className="px-3 py-1.5 rounded-full glass flex items-center gap-1.5">
                  <Clock className="size-3.5 text-secondary" /> Expires {new Date(uploaded.expiresAt).toLocaleDateString()}
                </span>
              )}
              {uploaded.maxScans && (
                <span className="px-3 py-1.5 rounded-full glass flex items-center gap-1.5">
                  <Eye className="size-3.5 text-primary" /> Max {uploaded.maxScans}
                </span>
              )}
              {!uploaded.slug && !uploaded.hasPassword && !uploaded.expiresAt && !uploaded.maxScans && (
                <span className="text-muted-foreground">Permanent public link · no restrictions</span>
              )}
            </div>
          )}

          {/* Customize — ULTRA PRO MAX */}
          <div className="glass-strong rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2">
                <div className="size-8 rounded-lg btn-neon grid place-items-center">
                  <Wand2 className="size-4" />
                </div>
                <div>
                  <h3 className="font-semibold leading-tight">Customize</h3>
                  <p className="text-[11px] text-muted-foreground">Studio-grade QR designer</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={randomize}
                  className="glass hover:bg-white/10 transition px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5"
                >
                  <Shuffle className="size-3.5" /> Surprise
                </button>
                <button
                  onClick={() => setConfig(DEFAULT_CONFIG)}
                  className="glass hover:bg-white/10 transition px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5"
                >
                  <RotateCcw className="size-3.5" /> Reset
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div className="glass rounded-xl p-1 grid grid-cols-3 text-xs">
              {[
                { id: "style", label: "Style", Icon: Shapes },
                { id: "colors", label: "Colors", Icon: Palette },
                { id: "advanced", label: "Advanced", Icon: Settings2 },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id as typeof tab)}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg transition font-medium ${
                    tab === t.id ? "btn-neon" : "hover:bg-white/5 text-muted-foreground"
                  }`}
                >
                  <t.Icon className="size-3.5" />
                  <span className="hidden sm:inline">{t.label}</span>
                </button>
              ))}
            </div>

            {/* STYLE */}
            {tab === "style" && (
              <div className="space-y-5 animate-in fade-in-50">
                <div>
                  <Label>Dot style</Label>
                  <div className="mt-2 grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {dotStyles.map((s) => (
                      <button
                        key={s.v}
                        onClick={() => setConfig((c) => ({ ...c, dotType: s.v }))}
                        className={`px-2 py-2.5 rounded-lg text-xs transition ${
                          config.dotType === s.v ? "btn-neon font-semibold" : "glass hover:bg-white/10"
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <Label>Eye frame</Label>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {eyeStyles.map((s) => (
                        <button
                          key={s.v}
                          onClick={() => setConfig((c) => ({ ...c, cornerSquareType: s.v }))}
                          className={`px-2 py-2.5 rounded-lg text-xs transition ${
                            config.cornerSquareType === s.v ? "btn-neon font-semibold" : "glass hover:bg-white/10"
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <Label>Eye pupil</Label>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {eyeDotStyles.map((s) => (
                        <button
                          key={s.v}
                          onClick={() => setConfig((c) => ({ ...c, cornerDotType: s.v }))}
                          className={`px-2 py-2.5 rounded-lg text-xs transition ${
                            config.cornerDotType === s.v ? "btn-neon font-semibold" : "glass hover:bg-white/10"
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <RangeRow
                  label="Size"
                  value={config.size}
                  unit="px"
                  min={200}
                  max={1024}
                  step={8}
                  onChange={(v) => setConfig((c) => ({ ...c, size: v }))}
                />
                <RangeRow
                  label="Margin"
                  value={config.margin}
                  unit="px"
                  min={0}
                  max={40}
                  step={1}
                  onChange={(v) => setConfig((c) => ({ ...c, margin: v }))}
                />
              </div>
            )}

            {/* COLORS */}
            {tab === "colors" && (
              <div className="space-y-5 animate-in fade-in-50">
                <div className="grid sm:grid-cols-2 gap-3">
                  <ColorRow
                    label={config.useGradient ? "Dots · 1" : "Dots color"}
                    value={config.fgColor}
                    onChange={(v) => setConfig((c) => ({ ...c, fgColor: v }))}
                  />
                  {config.useGradient && (
                    <ColorRow
                      label="Dots · 2"
                      value={config.fgColor2}
                      onChange={(v) => setConfig((c) => ({ ...c, fgColor2: v }))}
                    />
                  )}
                  <ColorRow
                    label="Eyes"
                    value={config.eyeColor}
                    onChange={(v) => setConfig((c) => ({ ...c, eyeColor: v }))}
                  />
                  <ColorRow
                    label={config.useBgGradient ? "Bg · 1" : "Background"}
                    value={config.bgColor}
                    onChange={(v) => setConfig((c) => ({ ...c, bgColor: v }))}
                    disabled={config.bgTransparent}
                  />
                  {config.useBgGradient && (
                    <ColorRow
                      label="Bg · 2"
                      value={config.bgColor2}
                      onChange={(v) => setConfig((c) => ({ ...c, bgColor2: v }))}
                      disabled={config.bgTransparent}
                    />
                  )}
                </div>

                <div className="grid sm:grid-cols-3 gap-2">
                  <Toggle
                    label="Dot gradient"
                    checked={config.useGradient}
                    onChange={(v) => setConfig((c) => ({ ...c, useGradient: v }))}
                  />
                  <Toggle
                    label="Bg gradient"
                    checked={config.useBgGradient}
                    onChange={(v) => setConfig((c) => ({ ...c, useBgGradient: v }))}
                    disabled={config.bgTransparent}
                  />
                  <Toggle
                    label="Transparent"
                    checked={config.bgTransparent}
                    onChange={(v) => setConfig((c) => ({ ...c, bgTransparent: v }))}
                  />
                </div>

                {config.useGradient && (
                  <>
                    <div>
                      <Label>Gradient type</Label>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        {(["linear", "radial"] as const).map((t) => (
                          <button
                            key={t}
                            onClick={() => setConfig((c) => ({ ...c, gradientType: t }))}
                            className={`px-3 py-2 rounded-lg text-xs capitalize transition ${
                              config.gradientType === t ? "btn-neon font-semibold" : "glass hover:bg-white/10"
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>
                    <RangeRow
                      label="Rotation"
                      value={config.gradientRotation}
                      unit="°"
                      min={0}
                      max={360}
                      step={1}
                      onChange={(v) => setConfig((c) => ({ ...c, gradientRotation: v }))}
                    />
                  </>
                )}
              </div>
            )}

            {/* ADVANCED */}
            {tab === "advanced" && (
              <div className="space-y-5 animate-in fade-in-50">
                <div>
                  <Label>Error correction</Label>
                  <div className="mt-2 grid grid-cols-4 gap-2">
                    {ecLevels.map((s) => (
                      <button
                        key={s.v}
                        onClick={() => setConfig((c) => ({ ...c, errorCorrection: s.v }))}
                        className={`px-2 py-2.5 rounded-lg text-xs transition ${
                          config.errorCorrection === s.v ? "btn-neon font-semibold" : "glass hover:bg-white/10"
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-2">
                    Higher = more scannable with logos & damage.
                  </p>
                </div>

                <div className="space-y-3">
                  <Label>Center logo</Label>
                  <div className="flex items-center gap-3 flex-wrap">
                    <button
                      onClick={() => logoInputRef.current?.click()}
                      className="glass hover:bg-white/10 transition px-4 py-2.5 rounded-xl text-sm flex items-center gap-2"
                    >
                      <ImageIcon className="size-4" />
                      {config.logo ? "Change logo" : "Upload logo"}
                    </button>
                    {config.logo && (
                      <>
                        <div className="size-10 rounded-lg glass overflow-hidden">
                          <img src={config.logo} alt="logo" className="size-full object-contain" />
                        </div>
                        <button
                          onClick={() => setConfig((c) => ({ ...c, logo: undefined }))}
                          className="text-xs text-muted-foreground hover:text-foreground transition"
                        >
                          Remove
                        </button>
                      </>
                    )}
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={onLogo}
                    />
                  </div>
                  {config.logo && (
                    <>
                      <RangeRow
                        label="Logo size"
                        value={Math.round(config.logoSize * 100)}
                        unit="%"
                        min={10}
                        max={50}
                        step={1}
                        onChange={(v) => setConfig((c) => ({ ...c, logoSize: v / 100 }))}
                      />
                      <Toggle
                        label="Hide dots behind logo"
                        checked={config.hideBgDots}
                        onChange={(v) => setConfig((c) => ({ ...c, hideBgDots: v }))}
                      />
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Live QR */}
        <aside className="lg:col-span-2 lg:sticky lg:top-6 self-start space-y-4">
          <QrPreview config={config} instanceRef={qrInstance} />

          <div className="grid grid-cols-4 gap-2">
            <button
              onClick={() => download("png")}
              disabled={!uploaded}
              className="btn-neon py-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Download className="size-3.5" /> PNG
            </button>
            <button
              onClick={() => download("svg")}
              disabled={!uploaded}
              className="glass hover:bg-white/10 transition py-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Download className="size-3.5" /> SVG
            </button>
            <button
              onClick={() => download("jpeg")}
              disabled={!uploaded}
              className="glass hover:bg-white/10 transition py-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Download className="size-3.5" /> JPG
            </button>
            <button
              onClick={copyLink}
              disabled={!uploaded}
              className="glass hover:bg-white/10 transition py-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {copied ? <Check className="size-3.5 text-primary" /> : <LinkIcon className="size-3.5" />}
              {copied ? "Copied" : "Link"}
            </button>
          </div>

          {uploaded ? (
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`📄 ${uploaded.name}\n\nScan or open: ${uploaded.url}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 bg-[#25D366] text-black hover:brightness-110 hover:shadow-[0_0_30px_rgba(37,211,102,0.55)] transition"
            >
              <MessageCircle className="size-4 fill-current" />
              Send on WhatsApp
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="w-full py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 glass opacity-40 cursor-not-allowed"
            >
              <MessageCircle className="size-4" />
              Send on WhatsApp
            </button>
          )}

          {uploaded && (
            <div className="glass rounded-xl p-3 text-xs text-muted-foreground break-all">
              <span className="text-primary">→</span> {uploaded.url}
            </div>
          )}
          {!uploaded && (
            <p className="text-center text-xs text-muted-foreground">
              Upload a PDF to activate downloads & sharing
            </p>
          )}
        </aside>
      </main>

      {/* Features */}
      <section id="features" className="px-6 sm:px-10 py-20 max-w-7xl mx-auto">
        <div className="text-center mb-12">
          <p className="text-xs uppercase tracking-[0.2em] text-primary font-semibold mb-3">Features</p>
          <h3 className="text-3xl sm:text-5xl font-bold tracking-tight">Everything you need.<br /><span className="neon-text">Nothing you don't.</span></h3>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            { Icon: UploadCloud, title: "1 GB uploads", desc: "Drop in massive PDFs — brochures, manuals, portfolios. We handle it." },
            { Icon: Wand2, title: "Studio designer", desc: "8 presets, dot styles, gradients, eye frames, custom logos. Pixel control." },
            { Icon: MessageCircle, title: "WhatsApp-ready", desc: "One-tap share to WhatsApp with file name and live link baked in." },
            { Icon: Download, title: "PNG · SVG · JPG", desc: "Export crisp QR codes in any format, ready for print or web." },
            { Icon: Zap, title: "Instant & free", desc: "No login, no email, no waiting. Generate unlimited QR codes." },
            { Icon: Shapes, title: "Smart link", desc: "Your QR points to a clean, permanent URL — never breaks." },
          ].map((f) => (
            <div key={f.title} className="glass-strong rounded-3xl p-6 hover:neon-border transition group relative overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-br from-[var(--neon)]/5 to-transparent opacity-0 group-hover:opacity-100 transition" />
              <div className="size-11 rounded-xl btn-neon grid place-items-center mb-4 group-hover:neon-glow transition">
                <f.Icon className="size-5" />
              </div>
              <h4 className="font-semibold text-lg">{f.title}</h4>
              <p className="text-sm text-muted-foreground mt-1.5">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="px-6 sm:px-10 py-20 max-w-6xl mx-auto">
        <div className="text-center mb-14">
          <p className="text-xs uppercase tracking-[0.2em] text-secondary font-semibold mb-3">Workflow</p>
          <h3 className="text-3xl sm:text-5xl font-bold tracking-tight">Three steps to a <span className="neon-text">smart QR</span></h3>
        </div>
        <div className="grid md:grid-cols-3 gap-4 relative">
          {[
            { n: "01", Icon: UploadCloud, title: "Upload your PDF", desc: "Drag, drop, done. Up to 1 GB." },
            { n: "02", Icon: Palette, title: "Customize the QR", desc: "Pick a preset or design from scratch." },
            { n: "03", Icon: MessageCircle, title: "Share anywhere", desc: "WhatsApp, download, or copy link." },
          ].map((s) => (
            <div key={s.n} className="glass-strong rounded-3xl p-7 relative overflow-hidden">
              <div className="absolute -top-4 -right-2 text-7xl font-bold neon-text opacity-20 select-none">{s.n}</div>
              <div className="size-12 rounded-2xl btn-neon grid place-items-center mb-5">
                <s.Icon className="size-6" />
              </div>
              <h4 className="font-semibold text-xl">{s.title}</h4>
              <p className="text-sm text-muted-foreground mt-2">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="px-6 sm:px-10 py-20 max-w-3xl mx-auto">
        <div className="text-center mb-12">
          <p className="text-xs uppercase tracking-[0.2em] text-primary font-semibold mb-3">FAQ</p>
          <h3 className="text-3xl sm:text-5xl font-bold tracking-tight">Quick answers</h3>
        </div>
        <div className="space-y-3">
          {[
            { q: "Is Tiva QR really free?", a: "Yes. No login, no credit card, no limits on the number of QR codes you create." },
            { q: "How big can my PDF be?", a: "Up to 1 GB per file. Perfect for high-resolution catalogs, books, and portfolios." },
            { q: "Will my QR code expire?", a: "No — your link is permanent. Re-print, re-share, re-scan anytime." },
            { q: "Can I add my logo?", a: "Yes. Upload any image as a center logo with adjustable size and clear background." },
            { q: "What formats can I download?", a: "PNG, SVG (vector for print), and JPG. Everything is high-resolution and ready to use." },
          ].map((f, i) => (
            <details key={i} className="glass-strong rounded-2xl px-5 py-4 group cursor-pointer">
              <summary className="flex items-center justify-between font-semibold list-none">
                {f.q}
                <span className="size-7 rounded-full glass grid place-items-center group-open:rotate-45 transition">+</span>
              </summary>
              <p className="text-sm text-muted-foreground mt-3">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="px-6 sm:px-10 py-20 max-w-4xl mx-auto text-center">
        <div className="glass-strong neon-border rounded-[2rem] p-10 sm:p-14 relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-[var(--neon)]/10 via-transparent to-[var(--neon-2)]/10" />
          <div className="relative">
            <h3 className="text-3xl sm:text-5xl font-bold tracking-tight">Ready to <span className="neon-text">go live?</span></h3>
            <p className="mt-4 text-muted-foreground max-w-md mx-auto">Upload your first PDF and ship a beautiful QR code in seconds.</p>
            <a href="#top" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="inline-flex items-center gap-2 btn-neon mt-7 px-7 py-3.5 rounded-xl font-semibold">
              <UploadCloud className="size-4" /> Generate my QR
            </a>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/5 mt-10">
        <div className="max-w-7xl mx-auto px-6 sm:px-10 py-10 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="size-8 rounded-lg btn-neon grid place-items-center">
              <QrCode className="size-4" />
            </div>
            <span className="text-sm font-semibold">TIVA <span className="neon-text">QR</span></span>
          </div>
          <p className="text-xs text-muted-foreground">© {new Date().getFullYear()} Tiva QR · Ultra Pro Max Smart QR Platform</p>
        </div>
      </footer>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
      {children}
    </label>
  );
}

function ColorRow({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <label
      className={`flex items-center justify-between gap-3 glass rounded-xl px-4 py-3 cursor-pointer ${
        disabled ? "opacity-40 pointer-events-none" : ""
      }`}
    >
      <span className="text-sm">{label}</span>
      <div className="flex items-center gap-2">
        <span className="font-mono text-xs text-muted-foreground">{value.toUpperCase()}</span>
        <div
          className="size-8 rounded-lg border border-border overflow-hidden relative"
          style={{ background: value }}
        >
          <input
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="absolute inset-0 opacity-0 cursor-pointer"
          />
        </div>
      </div>
    </label>
  );
}

function Toggle({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label
      className={`flex items-center justify-between gap-3 glass rounded-xl px-4 py-3 cursor-pointer ${
        disabled ? "opacity-40 pointer-events-none" : ""
      }`}
    >
      <span className="text-xs">{label}</span>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        className={`relative w-9 h-5 rounded-full transition ${
          checked ? "bg-gradient-to-r from-[var(--neon)] to-[var(--neon-2)]" : "bg-white/10"
        }`}
      >
        <span
          className={`absolute top-0.5 size-4 rounded-full bg-white transition-transform ${
            checked ? "translate-x-4" : "translate-x-0.5"
          }`}
        />
      </button>
    </label>
  );
}

function RangeRow({
  label,
  value,
  unit,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between">
        <Label>{label}</Label>
        <span className="text-sm font-mono text-primary">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full mt-2 accent-primary"
      />
    </div>
  );
}
