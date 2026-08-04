import { XCircle, CheckCircle2, ArrowRight } from "lucide-react";
import { problemsSolved } from "@/data/landing";
import { useTranslation } from "react-i18next";

export function ProblemsSolved() {
  const { t } = useTranslation("marketing");
  
  return (
    <section className="px-4 py-24 sm:py-32">
      <div className="mx-auto max-w-7xl">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t("problems.title")}
          </h2>
          <p className="mt-4 text-lg text-muted-foreground">
            {t("problems.description")}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {problemsSolved.map((item) => (
            <div key={item.id} className="flex flex-col rounded-2xl border border-border bg-card p-6 shadow-sm sm:flex-row sm:items-center sm:p-8">
              <div className="flex-1">
                <div className="flex items-start gap-3 text-destructive">
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
                  <p className="font-medium text-foreground">{t(`problems.items.${item.id}.problem`)}</p>
                </div>
              </div>
              
              <div className="my-4 hidden sm:block">
                <ArrowRight className="h-5 w-5 text-muted-foreground/40 mx-4 rtl:rotate-180" />
              </div>
              <div className="my-4 sm:hidden">
                <ArrowRight className="h-5 w-5 text-muted-foreground/40 rotate-90 mx-auto" />
              </div>

              <div className="flex-1">
                <div className="flex items-start gap-3 text-stock-healthy">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                  <p className="font-medium text-foreground">{t(`problems.items.${item.id}.solution`)}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
