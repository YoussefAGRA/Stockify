import { useCasesData } from "@/data/landing";
import { useTranslation } from "react-i18next";

export function UseCases() {
  const { t } = useTranslation("marketing");
  
  return (
    <section className="bg-muted/30 px-4 py-24 sm:py-32 border-y border-border">
      <div className="mx-auto max-w-7xl">
        <div className="text-center max-w-2xl mx-auto mb-16">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t("usecases.title")}
          </h2>
          <p className="mt-4 text-lg text-muted-foreground">
            {t("usecases.description")}
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-6">
          {useCasesData.map((useCase) => (
            <div key={useCase.id} className="flex w-full sm:w-[calc(50%-1.5rem)] lg:w-[calc(33.333%-1.5rem)] flex-col rounded-2xl border border-border bg-card p-6 shadow-sm transition-all hover:shadow-md hover:border-primary/20">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <useCase.icon className="h-6 w-6" />
              </div>
              <h3 className="mb-2 text-lg font-semibold text-foreground">{t(`usecases.items.${useCase.id}.title`)}</h3>
              <p className="text-sm text-muted-foreground">{t(`usecases.items.${useCase.id}.description`)}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
