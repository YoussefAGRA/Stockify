import { keyBenefits } from "@/data/landing";
import { useTranslation } from "react-i18next";

export function SocialProof() {
  const { t } = useTranslation("marketing");
  
  return (
    <section className="border-y border-border bg-muted/30 px-4 py-12">
      <div className="mx-auto max-w-7xl">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {keyBenefits.map((benefit) => (
            <div key={benefit.id} className="flex flex-col items-center text-center sm:items-start sm:text-left rtl:sm:text-right">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <benefit.icon className="h-6 w-6" />
              </div>
              <h3 className="mb-2 text-base font-semibold text-foreground">{t(`benefits.${benefit.id}.title`)}</h3>
              <p className="text-sm text-muted-foreground">{t(`benefits.${benefit.id}.description`)}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
