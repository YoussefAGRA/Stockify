import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { seedDatabase } from "@/lib/supabase/seed";

export const Route = createFileRoute("/test-seed")({
  component: TestSeedPage,
});

function TestSeedPage() {
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSeed() {
    setLoading(true);
    setSuccess(false);
    setError(null);

    try {
      await seedDatabase();
      setSuccess(true);
    } catch (err) {
      console.error(err);

      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(JSON.stringify(err, null, 2));
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl p-6">
      <h1 className="text-3xl font-semibold mb-4">Seed Database</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        Cette page est dédiée au remplissage du jeu de données de développement.
      </p>

      <button
        type="button"
        className="inline-flex items-center justify-center rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
        onClick={handleSeed}
        disabled={loading}
      >
        {loading ? "En cours..." : "🌱 Seed Database"}
      </button>

      <div className="mt-6 space-y-4">
        {success && (
          <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-green-900">
            ✅ Base de données remplie avec succès
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-900">
            <p className="font-medium">❌ {error}</p>
          </div>
        )}
      </div>
    </div>
  );
}
