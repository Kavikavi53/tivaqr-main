import { createFileRoute } from "@tanstack/react-router";
import ResolveLink from "@/components/ResolveLink";

export const Route = createFileRoute("/s/$slug")({
  component: SlugRedirect,
  head: () => ({
    meta: [
      { title: "Opening — Tiva QR" },
      { name: "description", content: "Opening shared file via Tiva QR." },
    ],
  }),
});

function SlugRedirect() {
  const { slug } = Route.useParams();
  return <ResolveLink lookupKey={slug} lookupType="slug" />;
}
