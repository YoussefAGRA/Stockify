import { Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { supportedLanguages, type SupportedLanguage } from "@/i18n/language";
import { changeLanguageAndDirection } from "@/i18n";
import { useTranslation } from "react-i18next";
import { useRouter } from "@tanstack/react-router";

export function LanguageSelector() {
  const { i18n } = useTranslation();
  const router = useRouter();

  const handleLanguageChange = (lang: SupportedLanguage) => {
    changeLanguageAndDirection(lang);
    
    // In TanStack Start, invalidating the router helps re-run `beforeLoad` and root context,
    // ensuring SSR and client contexts remain perfectly aligned.
    router.invalidate();
  };

  const currentLang = supportedLanguages.find(l => l.code === i18n.language) || supportedLanguages[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="flex items-center gap-2">
          <Globe className="h-4 w-4" />
          <span className="hidden sm:inline-block">{currentLang.name}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {supportedLanguages.map((lang) => (
          <DropdownMenuItem
            key={lang.code}
            onClick={() => handleLanguageChange(lang.code)}
            className={i18n.language === lang.code ? "bg-accent" : ""}
          >
            {lang.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
