import { Package } from "lucide-react";
import { footerNavigation } from "@/data/landing";
import { useTranslation } from "react-i18next";
import { LanguageSelector } from "@/components/shared/LanguageSelector";

function FooterLink({ item }: { item: { id: string; name: string; href: string; disabled: boolean } }) {
  const { t } = useTranslation("marketing");
  if (item.disabled) {
    return (
      <span className="inline-flex items-center gap-2 text-sm leading-6 text-muted-foreground/60 cursor-not-allowed" title="Coming soon">
        {t(`footer.${item.id}`)}
        <span className="inline-block rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium leading-none text-muted-foreground">
          {t("footer.soon", { defaultValue: "Soon" })}
        </span>
      </span>
    );
  }
  return (
    <a href={item.href} className="text-sm leading-6 text-muted-foreground hover:text-foreground transition-colors">
      {t(`footer.${item.id}`)}
    </a>
  );
}

export function Footer() {
  const { t } = useTranslation(["marketing", "common"]);
  return (
    <footer className="bg-background border-t border-border" aria-labelledby="footer-heading">
      <h2 id="footer-heading" className="sr-only">
        Footer
      </h2>
      <div className="mx-auto max-w-7xl px-6 pb-8 pt-16 sm:pt-24 lg:px-8 lg:pt-32">
        <div className="xl:grid xl:grid-cols-3 xl:gap-8">
          <div className="space-y-8 xl:col-span-1">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary shadow-sm">
                <Package className="h-5 w-5 text-primary-foreground" />
              </div>
              <span className="text-xl font-bold tracking-tight text-foreground">Stockify</span>
            </div>
            <p className="text-sm leading-6 text-muted-foreground max-w-xs">
              {t("hero.description")}
            </p>
            <div className="flex items-center gap-2">
              <LanguageSelector />
            </div>
          </div>
          <div className="mt-16 grid grid-cols-2 gap-8 xl:col-span-2 xl:mt-0">
            <div className="md:grid md:grid-cols-2 md:gap-8">
              <div>
                <h3 className="text-sm font-semibold leading-6 text-foreground">{t("footer.product")}</h3>
                <ul className="mt-6 space-y-4">
                  {footerNavigation.product.map((item) => (
                    <li key={item.id}>
                      <FooterLink item={item} />
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-10 md:mt-0">
                <h3 className="text-sm font-semibold leading-6 text-foreground">{t("footer.solutions")}</h3>
                <ul className="mt-6 space-y-4">
                  {footerNavigation.solutions.map((item) => (
                    <li key={item.id}>
                      <FooterLink item={item} />
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="md:grid md:grid-cols-3 md:gap-8">
              <div>
                <h3 className="text-sm font-semibold leading-6 text-foreground">{t("footer.resources")}</h3>
                <ul className="mt-6 space-y-4">
                  {footerNavigation.resources.map((item) => (
                    <li key={item.id}>
                      <FooterLink item={item} />
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-10 md:mt-0">
                <h3 className="text-sm font-semibold leading-6 text-foreground">{t("footer.company")}</h3>
                <ul className="mt-6 space-y-4">
                  {footerNavigation.company.map((item) => (
                    <li key={item.id}>
                      <FooterLink item={item} />
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-10 md:mt-0">
                <h3 className="text-sm font-semibold leading-6 text-foreground">{t("footer.legal")}</h3>
                <ul className="mt-6 space-y-4">
                  {footerNavigation.legal.map((item) => (
                    <li key={item.id}>
                      <FooterLink item={item} />
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
        <div className="mt-16 border-t border-border pt-8 sm:mt-20 lg:mt-24">
          <p className="text-xs leading-5 text-muted-foreground text-center">
            {t("footer.rights", { year: new Date().getFullYear(), defaultValue: `© ${new Date().getFullYear()} Stockify Inc. All rights reserved.` })}
          </p>
        </div>
      </div>
    </footer>
  );
}
