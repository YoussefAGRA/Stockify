import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { faqsData } from "@/data/landing";
import { useTranslation } from "react-i18next";

export function Faq() {
  const { t } = useTranslation("marketing");
  
  return (
    <section id="faq" className="scroll-mt-20 bg-muted/30 px-4 py-24 sm:py-32">
      <div className="mx-auto max-w-3xl">
        <div className="text-center mb-16">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t("faq.title")}
          </h2>
          <p className="mt-4 text-lg text-muted-foreground">
            {t("faq.description")}
          </p>
        </div>

        <Accordion type="single" collapsible className="w-full">
          {faqsData.map((faq) => (
            <AccordionItem key={faq.id} value={`item-${faq.id}`} className="border-border px-1">
              <AccordionTrigger className="text-left rtl:text-right text-base font-semibold hover:no-underline hover:text-primary transition-colors">
                {t(`faq.items.${faq.id}.question`)}
              </AccordionTrigger>
              <AccordionContent className="text-muted-foreground leading-relaxed text-sm md:text-base">
                {t(`faq.items.${faq.id}.answer`)}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}
