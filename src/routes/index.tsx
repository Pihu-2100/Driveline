import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Car, ShieldCheck, Search } from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Driveline — Car Dealership Inventory" },
      {
        name: "description",
        content:
          "Browse, purchase, and manage a full car dealership inventory. Admin tools for restock and catalog management.",
      },
      { property: "og:title", content: "Driveline — Car Dealership Inventory" },
      {
        property: "og:description",
        content: "Browse, purchase, and manage a full car dealership inventory.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2 font-semibold">
            <Car className="h-5 w-5" />
            Driveline
          </div>
          <div className="flex gap-2">
            <Button asChild variant="ghost">
              <Link to="/auth">Sign in</Link>
            </Button>
            <Button asChild>
              <Link to="/dashboard">Enter dashboard</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-24">
        <h1 className="text-5xl font-bold tracking-tight">
          The complete dealership inventory system.
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-muted-foreground">
          Manage vehicles, track stock, and let buyers purchase from a live catalog — with
          admin-only controls for adding, restocking, and removing inventory.
        </p>
        <div className="mt-8 flex gap-3">
          <Button asChild size="lg">
            <Link to="/auth">Get started</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link to="/dashboard">View inventory</Link>
          </Button>
        </div>

        <div className="mt-24 grid gap-6 md:grid-cols-3">
          {[
            { icon: Car, title: "Live inventory", body: "Real-time stock counts across the catalog." },
            { icon: Search, title: "Fast search", body: "Filter by make, model, or category instantly." },
            { icon: ShieldCheck, title: "Admin controls", body: "Add, update, delete, and restock — role-gated." },
          ].map(({ icon: Icon, title, body }) => (
            <div key={title} className="rounded-lg border p-6">
              <Icon className="h-6 w-6" />
              <h3 className="mt-4 font-semibold">{title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
