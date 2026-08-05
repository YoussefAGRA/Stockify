import { ArrowRight } from "lucide-react";
import { mainFeatures } from "@/data/landing";
import { useTranslation } from "react-i18next";

export function Features() {
  const { t } = useTranslation("marketing");
  
  return (
    <section id="features" className="bg-muted/30 px-4 py-24 sm:py-32">
      <div className="mx-auto max-w-7xl">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <span className="inline-flex rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary mb-4">
            {t("features.badge")}
          </span>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t("features.title")}
          </h2>
          <p className="mt-4 text-lg text-muted-foreground">
            {t("features.description")}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {mainFeatures.map((feature) => (
            <div key={feature.id} className="group flex flex-col rounded-2xl border border-border bg-card p-8 shadow-sm transition-all hover:shadow-md hover:border-primary/30">
              <div className="mb-6 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                <feature.icon className="h-6 w-6" />
              </div>
              <h3 className="mb-3 text-xl font-semibold text-foreground">{t(`features.items.${feature.id}.title`)}</h3>
              <p className="mb-6 flex-1 text-muted-foreground leading-relaxed">
                {t(`features.items.${feature.id}.description`)}
              </p>
              <a href={feature.link} className="inline-flex items-center text-sm font-medium text-primary hover:underline">
                {t("features.learnMore")}
                <ArrowRight className="ml-1 h-4 w-4 transition-transform group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1 rtl:mr-1 rtl:ml-0" />
              </a>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
