import { Check, ArrowRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { pricingTiers } from "@/data/landing";
import { useTranslation } from "react-i18next";

export function Pricing() {
  const { t } = useTranslation("marketing");
  
  return (
    <section id="pricing" className="scroll-mt-20 px-4 py-24 sm:py-32">
      <div className="mx-auto max-w-7xl">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <span className="inline-flex rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary mb-4">
            {t("pricing.badge")}
          </span>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t("pricing.title")}
          </h2>
          <p className="mt-4 text-lg text-muted-foreground">
            {t("pricing.description")}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-6 lg:gap-8">
          {pricingTiers.map((tier) => (
            <div
              key={tier.id}
              className={`relative flex flex-col rounded-3xl p-8 shadow-sm ring-1 ${
                tier.popular
                  ? "bg-primary/5 ring-primary/40 md:-mt-4 md:mb-4"
                  : "bg-card ring-border"
              }`}
            >
              {tier.popular && (
                <div className="absolute -top-4 left-0 right-0 mx-auto w-32 rounded-full bg-primary px-3 py-1 text-center text-xs font-semibold text-primary-foreground shadow-sm">
                  {t("pricing.growth.mostPopular")}
                </div>
              )}
              <h3 className="text-xl font-bold text-foreground">{t(`pricing.tiers.${tier.id}.name`)}</h3>
              <p className="mt-2 text-sm text-muted-foreground line-clamp-2 min-h-[40px]">{t(`pricing.tiers.${tier.id}.description`)}</p>
              
              <div className="mt-6 flex items-baseline gap-2">
                <span className="text-2xl font-semibold tracking-tight text-foreground/80">{tier.id === "business" ? t("pricing.tiers.business.price") : t(`pricing.tiers.${tier.id}.price`)}</span>
              </div>
              
              <Link
                to="/register"
                className={`mt-8 inline-flex w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-semibold shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  tier.popular
                    ? "bg-primary text-primary-foreground hover:brightness-110"
                    : "bg-muted text-foreground hover:bg-muted/80"
                }`}
              >
                {t("pricing.startTrial")}
                <ArrowRight className="ml-2 h-4 w-4 rtl:rotate-180 rtl:mr-2 rtl:ml-0" />
              </Link>
              
              <ul className="mt-8 space-y-4 text-sm text-muted-foreground flex-1">
                {Array.from({ length: tier.featuresCount }).map((_, idx) => (
                  <li key={idx} className="flex gap-3">
                    <Check className="h-5 w-5 text-primary shrink-0" />
                    <span className="text-foreground">{t(`pricing.tiers.${tier.id}.features.${idx}`)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
