import { createFileRoute } from "@tanstack/react-router";
import ResolveLink from "@/components/ResolveLink";

export const Route = createFileRoute("/file/$id")({
  component: FileRedirect,
  head: () => ({
    meta: [
      { title: "Opening PDF — Tiva QR" },
      { name: "description", content: "Redirecting to your shared PDF." },
    ],
  }),
});

function FileRedirect() {
  const { id } = Route.useParams();
  return <ResolveLink lookupKey={id} lookupType="id" />;
}
