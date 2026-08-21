import { Link } from "@tanstack/react-router";
import { Shield, Zap, X } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { StockifyBoxScrollVideo } from "@/components/public/StockifyBoxScrollVideo";

interface HeroProps {
  onTryDemo: () => void;
}

function HeroActions({ onTryDemo }: HeroProps) {
  const { t } = useTranslation("marketing");

  return (
    <div className="mt-8 flex w-full flex-col gap-3 sm:mt-10 sm:w-auto sm:flex-row sm:gap-4">
      <Link
        to="/register"
        className="inline-flex min-h-12 items-center justify-center rounded-lg bg-primary px-8 py-3.5 text-base font-semibold text-primary-foreground shadow-lg transition-all hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        {t("hero.startTrial")}
      </Link>
      <button
        type="button"
        onClick={onTryDemo}
        className="inline-flex min-h-12 items-center justify-center rounded-lg border border-border bg-card px-8 py-3.5 text-base font-medium text-foreground shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {t("hero.viewDemo")}
      </button>
    </div>
  );
}

export function Hero({ onTryDemo }: HeroProps) {
  const { t } = useTranslation("marketing");
  const sectionRef = useRef<HTMLElement>(null);

  return (
    <section ref={sectionRef} className="stockify-scroll-hero">
      <div className="stockify-hero-sticky">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-primary/10 via-background to-background" />

        <div className="stockify-hero-layout mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="stockify-hero-copy">
            <div className="stockify-hero-intro">
              <div className="stockify-hero-primary">
                <div
                  className="animate-fade-in mb-4 inline-flex items-center rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs font-medium text-primary motion-reduce:animate-none sm:mb-6 sm:text-sm"
                  style={{ animationDuration: "800ms", animationFillMode: "backwards" }}
                >
                  {t("hero.badge")}
                </div>

                <h1
                  className="animate-fade-in text-3xl font-bold tracking-tight text-foreground motion-reduce:animate-none sm:text-5xl lg:text-6xl"
                  style={{ animationDelay: "150ms", animationDuration: "800ms", animationFillMode: "backwards" }}
                >
                  {t("hero.title1")}
                  <br className="hidden lg:block" />
                  <span className="mt-1 block text-muted-foreground sm:mt-2">
                    {t("hero.title2")}
                  </span>
                </h1>
              </div>

              <div className="stockify-hero-secondary">
                <p className="mt-4 max-w-lg text-base text-muted-foreground sm:mt-6 sm:text-xl">
                  {t("hero.description")}
                </p>

                <HeroActions onTryDemo={onTryDemo} />

                <div className="stockify-hero-reassurance mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-medium text-muted-foreground sm:mt-8 sm:text-sm lg:justify-start rtl:lg:justify-start">
                  <div className="flex items-center gap-2">
                    <Shield className="h-4 w-4 text-primary/70" />
                    {t("hero.noCreditCard")}
                  </div>
                  <div className="flex items-center gap-2">
                    <Zap className="h-4 w-4 text-primary/70" />
                    {t("hero.setupMinutes")}
                  </div>
                  <div className="flex items-center gap-2">
                    <X className="h-4 w-4 text-primary/70" />
                    {t("hero.cancelAnytime")}
                  </div>
                </div>
              </div>
            </div>

            <div className="stockify-hero-final" aria-live="polite">
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">
                Stockify
              </p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-foreground sm:text-4xl lg:text-5xl">
                {t("finalCta.title")}
              </h2>
              <p className="mt-4 max-w-lg text-base text-muted-foreground sm:text-lg">
                {t("finalCta.description")}
              </p>
              <HeroActions onTryDemo={onTryDemo} />
            </div>
          </div>

          <StockifyBoxScrollVideo scrollSectionRef={sectionRef} />
        </div>
      </div>
    </section>
  );
}
