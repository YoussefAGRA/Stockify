import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";

export const Route = createFileRoute("/test-supabase")({
  component: TestSupabasePage,
});

function TestSupabasePage() {
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<unknown[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    async function fetchCategories() {
      setLoading(true);
      const { data, error } = await supabase.from("categories").select("*");

      if (!mounted) {
        return;
      }

      if (error) {
        setError(error.message);
        setCategories(data ?? null);
      } else {
        setCategories(data ?? []);
      }

      setLoading(false);
    }

    fetchCategories();

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-4xl p-6">
      <h1 className="text-3xl font-semibold mb-4">Diagnostic Supabase</h1>

      {loading ? (
        <p className="text-base text-muted-foreground">Chargement...</p>
      ) : error ? (
        <div className="space-y-3 rounded-lg border border-destructive/20 bg-destructive/5 p-4">
          <p className="text-lg font-semibold text-destructive">Connexion échouée ❌</p>
          <pre className="whitespace-pre-wrap rounded-md bg-slate-950/5 p-3 text-sm text-slate-900">{error}</pre>
        </div>
      ) : (
        <div className="space-y-4 rounded-lg border border-success/20 bg-success/5 p-4">
          <p className="text-lg font-semibold text-success">Connexion à Supabase réussie ✅</p>
          <p className="text-sm text-muted-foreground">Nombre de catégories récupérées : {categories?.length ?? 0}</p>
          <div className="rounded-md bg-slate-950/5 p-3 text-sm">
            <pre className="whitespace-pre-wrap">{JSON.stringify(categories, null, 2)}</pre>
          </div>
        </div>
      )}
    </div>
  );
}
