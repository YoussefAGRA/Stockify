import { Link } from "@tanstack/react-router";
import { Package } from "lucide-react";
import { useTranslation } from "react-i18next";
import { footerNavigation } from "@/data/landing";
import { LanguageSelector } from "@/components/shared/LanguageSelector";

type FooterItem = (typeof footerNavigation.product)[number];

function FooterLink({ item, onTryDemo }: { item: FooterItem; onTryDemo: () => void }) {
  const { t } = useTranslation("marketing");

  if (item.id === "demo") {
    return (
      <button type="button" onClick={onTryDemo} className="text-sm leading-6 text-muted-foreground transition-colors hover:text-foreground">
        {t("footer.demo")}
      </button>
    );
  }

  return (
    <a href={item.href} className="text-sm leading-6 text-muted-foreground transition-colors hover:text-foreground">
      {t(`footer.${item.id}`)}
    </a>
  );
}

export function Footer({ onTryDemo }: { onTryDemo: () => void }) {
  const { t } = useTranslation(["marketing", "common"]);

  return (
    <footer className="border-t border-border bg-background" aria-labelledby="footer-heading">
      <h2 id="footer-heading" className="sr-only">{t("footer.label", { defaultValue: "Footer" })}</h2>
      <div className="mx-auto max-w-7xl px-6 pb-8 pt-16 sm:pt-24 lg:px-8">
        <div className="grid gap-12 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
          <div className="space-y-8">
            <Link to="/" className="inline-flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Stockify">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary shadow-sm">
                <Package className="h-5 w-5 text-primary-foreground" />
              </span>
              <span className="text-xl font-bold tracking-tight text-foreground">Stockify</span>
            </Link>
            <p className="max-w-xs text-sm leading-6 text-muted-foreground">{t("hero.description")}</p>
            <LanguageSelector />
          </div>

          <div>
            <h3 className="text-sm font-semibold leading-6 text-foreground">{t("footer.product")}</h3>
            <ul className="mt-6 space-y-4">
              {footerNavigation.product.map((item) => (
                <li key={item.id}><FooterLink item={item} onTryDemo={onTryDemo} /></li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-16 border-t border-border pt-8 sm:mt-20">
          <p className="text-center text-xs leading-5 text-muted-foreground">
            {t("footer.rights", { year: new Date().getFullYear(), defaultValue: `© ${new Date().getFullYear()} Stockify Inc. All rights reserved.` })}
          </p>
        </div>
      </div>
    </footer>
  );
}
