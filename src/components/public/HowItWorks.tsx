import { howItWorksSteps } from "@/data/landing";
import { useScrollReveal } from "@/hooks/useScrollReveal";
import { useTranslation } from "react-i18next";

function StepCard({ step, index }: { step: typeof howItWorksSteps[0]; index: number }) {
  const { ref, isVisible } = useScrollReveal();
  const { t } = useTranslation("marketing");
  
  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${index * 150}ms` }}
      className={`relative flex flex-col items-center text-center transition-all duration-700 ease-out motion-reduce:transition-none motion-reduce:opacity-100 motion-reduce:translate-y-0 ${
        isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
      }`}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full border-4 border-background bg-primary text-primary-foreground font-bold shadow-md z-10 mb-6">
        {step.id}
      </div>
      <div className="mb-4 inline-flex rounded-xl bg-primary/10 p-4 text-primary">
        <step.icon className="h-6 w-6" />
      </div>
      <h3 className="mb-2 text-xl font-semibold text-foreground">{t(`howitworks.steps.${step.id}.title`)}</h3>
      <p className="text-sm text-muted-foreground leading-relaxed">{t(`howitworks.steps.${step.id}.description`)}</p>
    </div>
  );
}

export function HowItWorks() {
  const { t } = useTranslation("marketing");
  
  return (
    <section className="px-4 py-24 sm:py-32">
      <div className="mx-auto max-w-7xl">
        <div className="text-center max-w-3xl mx-auto mb-20">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t("howitworks.title")}
          </h2>
          <p className="mt-4 text-lg text-muted-foreground">
            {t("howitworks.description")}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-12 md:grid-cols-2 lg:grid-cols-4 relative">
          {/* Connecting line for desktop */}
          <div className="hidden lg:block absolute top-6 left-12 right-12 h-0.5 bg-border -z-10" />
          
          {howItWorksSteps.map((step, index) => (
            <StepCard key={step.id} step={step} index={index} />
          ))}
        </div>
      </div>
    </section>
  );
}
