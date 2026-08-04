import { ArrowRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useDemo } from "@/hooks/useDemo";
import { useTranslation } from "react-i18next";

export function FinalCta() {
  const { enterDemoMode } = useDemo();
  const { t } = useTranslation("marketing");

  return (
    <section className="px-4 py-24 sm:py-32 bg-primary text-primary-foreground relative overflow-hidden">
      {/* Decorative background shapes */}
      <div className="absolute top-0 right-0 -translate-y-12 translate-x-1/3 rtl:-translate-x-1/3 rtl:left-0 rtl:right-auto transform opacity-10">
        <svg width="404" height="404" fill="none" viewBox="0 0 404 404" aria-hidden="true">
          <defs>
            <pattern id="85737c0e-0916-41d7-917f-596dc7edfa27" x="0" y="0" width="20" height="20" patternUnits="userSpaceOnUse">
              <rect x="0" y="0" width="4" height="4" fill="currentColor" />
            </pattern>
          </defs>
          <rect width="404" height="404" fill="url(#85737c0e-0916-41d7-917f-596dc7edfa27)" />
        </svg>
      </div>
      <div className="absolute bottom-0 left-0 translate-y-1/3 -translate-x-1/3 rtl:translate-x-1/3 rtl:right-0 rtl:left-auto transform opacity-10">
        <svg width="404" height="404" fill="none" viewBox="0 0 404 404" aria-hidden="true">
          <defs>
            <pattern id="bottom-pattern" x="0" y="0" width="20" height="20" patternUnits="userSpaceOnUse">
              <rect x="0" y="0" width="4" height="4" fill="currentColor" />
            </pattern>
          </defs>
          <rect width="404" height="404" fill="url(#bottom-pattern)" />
        </svg>
      </div>

      <div className="relative mx-auto max-w-4xl text-center">
        <h2 className="text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl">
          {t("cta.title")}
        </h2>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-primary-foreground/80 sm:text-xl">
          {t("cta.description")}
        </p>
        
        <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link
            to="/register"
            className="inline-flex w-full sm:w-auto items-center justify-center rounded-xl bg-background px-8 py-3.5 text-base font-semibold text-foreground shadow-sm transition-all hover:bg-background/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-background focus-visible:ring-offset-2 focus-visible:ring-offset-primary"
          >
            {t("hero.startTrial")}
          </Link>
          <button
            type="button"
            onClick={enterDemoMode}
            className="group inline-flex w-full sm:w-auto items-center justify-center rounded-xl border border-primary-foreground/30 px-8 py-3.5 text-base font-semibold text-primary-foreground shadow-sm transition-all hover:bg-primary-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-background"
          >
            {t("hero.viewDemo")}
            <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1 rtl:mr-2 rtl:ml-0" />
          </button>
        </div>
      </div>
    </section>
  );
}
