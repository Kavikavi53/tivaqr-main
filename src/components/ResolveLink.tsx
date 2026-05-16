import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { resolveLink } from "@/lib/links.functions";
import { Lock, FileText, Loader2, AlertTriangle, Clock } from "lucide-react";

type State =
  | { kind: "loading" }
  | { kind: "password"; fileName: string; error?: string }
  | { kind: "error"; title: string; message: string };

export default function ResolveLink({
  lookupKey,
  lookupType,
}: {
  lookupKey: string;
  lookupType: "id" | "slug";
}) {
  const resolve = useServerFn(resolveLink);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [pwd, setPwd] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const doResolve = async (password?: string) => {
    try {
      const r = await resolve({ data: { key: lookupKey, type: lookupType, password } });
      switch (r.status) {
        case "ok":
          window.location.replace(r.url);
          return;
        case "password_required":
          setState({ kind: "password", fileName: r.file_name });
          return;
        case "wrong_password":
          setState({ kind: "password", fileName: r.file_name, error: "Wrong password. Try again." });
          return;
        case "expired":
          setState({ kind: "error", title: "Link expired", message: "This link has expired and is no longer available." });
          return;
        case "exhausted":
          setState({ kind: "error", title: "Scan limit reached", message: "This link has reached its maximum number of opens." });
          return;
        case "not_found":
        default:
          setState({ kind: "error", title: "Not found", message: "This link doesn't exist or was removed." });
      }
    } catch {
      setState({ kind: "error", title: "Something went wrong", message: "Please try again in a moment." });
    }
  };

  useEffect(() => {
    doResolve();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookupKey]);

  return (
    <div className="min-h-screen flex items-center justify-center px-6">
      <div className="w-full max-w-md glass-strong neon-border rounded-3xl p-8 text-center">
        {state.kind === "loading" && (
          <>
            <div className="size-14 mx-auto rounded-full btn-neon grid place-items-center pulse-ring mb-4">
              <Loader2 className="size-6 animate-spin" />
            </div>
            <h1 className="text-xl font-semibold neon-text">Opening your PDF…</h1>
            <p className="text-xs text-muted-foreground mt-2">Tiva QR · Scan · Access · Share</p>
          </>
        )}

        {state.kind === "password" && (
          <>
            <div className="size-14 mx-auto rounded-2xl btn-neon grid place-items-center mb-4">
              <Lock className="size-6" />
            </div>
            <h1 className="text-xl font-semibold">Password required</h1>
            <p className="text-sm text-muted-foreground mt-1 flex items-center justify-center gap-1.5">
              <FileText className="size-3.5" />
              <span className="truncate max-w-[18rem]">{state.fileName}</span>
            </p>
            <form
              className="mt-6 space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!pwd || submitting) return;
                setSubmitting(true);
                await doResolve(pwd);
                setSubmitting(false);
              }}
            >
              <input
                type="password"
                autoFocus
                value={pwd}
                onChange={(e) => setPwd(e.target.value)}
                placeholder="Enter password"
                className="w-full glass rounded-xl px-4 py-3 text-sm outline-none focus:neon-border"
              />
              {state.error && <p className="text-xs text-destructive">{state.error}</p>}
              <button
                type="submit"
                disabled={!pwd || submitting}
                className="btn-neon w-full py-3 rounded-xl font-semibold disabled:opacity-50"
              >
                {submitting ? "Unlocking…" : "Unlock & Open"}
              </button>
            </form>
          </>
        )}

        {state.kind === "error" && (
          <>
            <div className="size-14 mx-auto rounded-2xl glass grid place-items-center mb-4">
              {state.title === "Link expired" ? (
                <Clock className="size-6 text-secondary" />
              ) : (
                <AlertTriangle className="size-6 text-secondary" />
              )}
            </div>
            <h1 className="text-xl font-semibold">{state.title}</h1>
            <p className="text-sm text-muted-foreground mt-2">{state.message}</p>
            <a href="/" className="mt-6 inline-block btn-neon px-5 py-2.5 rounded-xl font-semibold text-sm">
              Create your own QR →
            </a>
          </>
        )}
      </div>
    </div>
  );
}
