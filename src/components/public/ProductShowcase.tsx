import { useState } from "react";
import { showcaseModules } from "@/data/landing";
import { useTranslation } from "react-i18next";

export function ProductShowcase() {
  const { t } = useTranslation("marketing");
  const [activeModule, setActiveModule] = useState(0);

  return (
    <section id="product" className="scroll-mt-20 px-4 py-24 sm:py-32">
      <div className="mx-auto max-w-7xl">
        <div className="mb-16 md:text-center max-w-3xl md:mx-auto">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t("showcase.title")}
          </h2>
          <p className="mt-4 text-lg text-muted-foreground">
            {t("showcase.description")}
          </p>
        </div>

        <div className="flex flex-col lg:flex-row gap-12 lg:gap-16 items-start">
          {/* Left: Navigation (Desktop) / Horizontal Tabs (Mobile) */}
          <div className="w-full lg:w-1/3 shrink-0 flex flex-row lg:flex-col gap-2 overflow-x-auto pb-4 lg:pb-0 scrollbar-hide">
            {showcaseModules.map((mod, index) => {
              const isActive = activeModule === index;
              return (
                <button
                  key={mod.id}
                  onClick={() => setActiveModule(index)}
                  className={`flex shrink-0 flex-col items-start p-5 rounded-xl text-left rtl:text-right transition-all ${
                    isActive
                      ? "bg-primary/5 border border-primary/20 shadow-sm"
                      : "hover:bg-muted border border-transparent"
                  }`}
                >
                  <h3 className={`text-lg font-semibold ${isActive ? "text-primary" : "text-foreground"}`}>
                    {t(`showcase.modules.${mod.id}.title`)}
                  </h3>
                  {isActive && (
                    <p className="mt-2 text-sm text-muted-foreground hidden lg:block animate-in fade-in slide-in-from-top-1">
                      {t(`showcase.modules.${mod.id}.description`)}
                    </p>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right: Product Visual */}
          <div className="w-full lg:w-2/3">
            <div className="relative rounded-2xl border border-border bg-card shadow-2xl overflow-hidden bg-muted/30">
              {/* Browser Header */}
              <div className="flex items-center gap-2 border-b border-border bg-background/50 px-4 py-3 backdrop-blur-md">
                <div className="h-3 w-3 rounded-full bg-destructive/80" />
                <div className="h-3 w-3 rounded-full bg-amber-accent/80" />
                <div className="h-3 w-3 rounded-full bg-stock-healthy/80" />
              </div>
              
              {/* Module Content */}
              <div className="p-2 sm:p-4 transition-opacity duration-500">
                <img
                  key={showcaseModules[activeModule].id}
                  src={showcaseModules[activeModule].image}
                  alt={`Stockify ${t(`showcase.modules.${showcaseModules[activeModule].id}.title`)} interface`}
                  className="w-full rounded-lg border border-border shadow-sm animate-in fade-in zoom-in-95 duration-500"
                  loading="lazy"
                />
              </div>
            </div>
            {/* Mobile description (shows below image on mobile) */}
            <p className="mt-6 text-base text-muted-foreground lg:hidden text-center">
              {t(`showcase.modules.${showcaseModules[activeModule].id}.description`)}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
