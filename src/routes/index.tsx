import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import { useDemo } from "@/hooks/useDemo";
import { useScrollReveal } from "@/hooks/useScrollReveal";
import { useState, useEffect } from "react";
import { flushSync } from "react-dom";
import {
  Package,
  Menu,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { LanguageSelector } from "@/components/shared/LanguageSelector";
import { Hero } from "@/components/public/Hero";
import { SocialProof } from "@/components/public/SocialProof";
import { ProblemsSolved } from "@/components/public/ProblemsSolved";
import { Features } from "@/components/public/Features";
import { ProductShowcase } from "@/components/public/ProductShowcase";
import { UseCases } from "@/components/public/UseCases";
import { HowItWorks } from "@/components/public/HowItWorks";
import { Pricing } from "@/components/public/Pricing";
import { Faq } from "@/components/public/Faq";
import { FinalCta } from "@/components/public/FinalCta";
import { Footer } from "@/components/public/Footer";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export const Route = createFileRoute("/")({
  component: LandingPage,
  head: () => ({
    meta: [
      { title: "Stockify — Intelligent Inventory Platform" },
      {
        name: "description",
        content:
          "An intelligent inventory management platform that helps businesses track, organize, and optimize their stock in real time.",
      },
      { property: "og:title", content: "Stockify — Intelligent Inventory Platform" },
      {
        property: "og:description",
        content:
          "An intelligent inventory management platform that helps businesses track, organize, and optimize their stock in real time.",
      },
    ],
  }),
});

/* ─── Data ──────────────────────────────────────────── */
// Moved to external components

/* ─── Components ────────────────────────────────────── */

function RevealSection({
  children,
  className = "",
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const { ref, isVisible } = useScrollReveal();
  return (
    <div
      ref={ref}
      className={`transition-all duration-700 ease-out ${
        isVisible ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"
      } ${className}`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

function StickyNav({ onTryDemo }: { onTryDemo: () => void }) {
  const { t, i18n } = useTranslation(["marketing", "common"]);
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("");

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
      
      // Highlight active section
      const sections = ["product", "features", "pricing", "faq"];
      let current = "";
      for (const section of sections) {
        const el = document.getElementById(section);
        if (el && window.scrollY >= el.offsetTop - 200) {
          current = section;
        }
      }
      setActiveSection(current);
    };
    
    window.addEventListener("scroll", handleScroll, { passive: true });
    // Initial check
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const navItems = [
    { label: t("nav.product"), href: "#product", id: "product" },
    { label: t("nav.features"), href: "#features", id: "features" },
    { label: t("nav.pricing"), href: "#pricing", id: "pricing" },
    { label: t("nav.faq"), href: "#faq", id: "faq" },
  ];

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        scrolled
          ? "bg-background/95 backdrop-blur-md border-b border-border shadow-sm py-2"
          : "bg-background/60 backdrop-blur-sm py-4"
      }`}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Left: Logo */}
        <Link 
          to="/" 
          className="flex items-center gap-2.5 outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-md"
          aria-label="Stockify Home"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary shadow-sm">
            <Package className="h-5 w-5 text-primary-foreground" />
          </div>
          <span className="text-xl font-bold tracking-tight text-foreground">Stockify</span>
        </Link>

        {/* Center: Desktop Nav */}
        <nav className="hidden md:flex items-center gap-1 lg:gap-2">
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <a
                key={item.label}
                href={item.href}
                aria-current={isActive ? "location" : undefined}
                className={`px-4 py-2 text-sm font-medium rounded-md transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isActive 
                    ? "bg-muted text-foreground" 
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Right: Actions */}
        <div className="hidden md:flex items-center gap-2 lg:gap-3">
          <LanguageSelector />
          
          <div className="ms-1 flex items-center gap-1.5">
            <button
              type="button"
              onClick={onTryDemo}
              className="px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 rounded-md transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {t("hero.viewDemo")}
            </button>
            <Link
              to="/login"
              className="px-4 py-2 text-sm font-medium text-foreground hover:bg-muted rounded-md transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {t("nav.signIn")}
            </Link>
            <Link
              to="/register"
              className="px-4 py-2 text-sm font-medium bg-primary text-primary-foreground hover:brightness-110 rounded-md transition-all shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              {t("hero.startTrial")}
            </Link>
          </div>
        </div>

        {/* Mobile Hamburger */}
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger asChild>
            <button
              type="button"
              className="-me-2 rounded-md p-2 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary md:hidden"
              aria-label={t("nav.openMenu")}
            >
              <Menu className="h-6 w-6" />
            </button>
          </SheetTrigger>
          <SheetContent
            side={i18n.dir() === "rtl" ? "left" : "right"}
            className="w-[min(22rem,90vw)] pt-14 md:hidden"
            aria-describedby={undefined}
          >
            <SheetTitle className="sr-only">{t("nav.mobileTitle")}</SheetTitle>
            <nav className="flex flex-col gap-1">
              {navItems.map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-md px-4 py-3 text-lg font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {item.label}
                </a>
              ))}
            </nav>
            <hr className="my-6 border-border" />
            <div className="flex flex-col gap-3">
              <Link to="/login" onClick={() => setMobileOpen(false)} className="flex min-h-12 items-center justify-center rounded-lg border border-border bg-card px-4 font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {t("nav.signIn")}
              </Link>
              <Link to="/register" onClick={() => setMobileOpen(false)} className="flex min-h-12 items-center justify-center rounded-lg bg-primary px-4 font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {t("hero.startTrial")}
              </Link>
              <button type="button" onClick={() => { setMobileOpen(false); onTryDemo(); }} className="min-h-12 rounded-lg px-4 font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {t("hero.viewDemo")}
              </button>
              <div className="flex justify-center pt-3"><LanguageSelector /></div>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}

// BrowserFrame and FeatureTabsSection moved to external components

/* ─── Page ───────────────────────────────────────────── */
function LandingPage() {
  const { user } = useAuth();
  const { enterDemoMode } = useDemo();
  const navigate = useNavigate();

  useEffect(() => {
    if (user) {
      navigate({ to: "/app/dashboard" });
    }
  }, [user, navigate]);

  const handleTryDemo = () => {
    // Commit demo context before mounting the protected app route.
    flushSync(() => enterDemoMode());
    navigate({ to: "/app/dashboard" });
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <StickyNav onTryDemo={handleTryDemo} />

      {/* ── Premium Hero ─────────────────────────────────── */}
      <Hero onTryDemo={handleTryDemo} />

      {/* ── Main Marketing Path ───────────────────────── */}
      <SocialProof />
      <ProblemsSolved />
      <Features />
      <ProductShowcase />
      <UseCases />
      <HowItWorks />

      <Pricing />
      <Faq />
      <FinalCta onTryDemo={handleTryDemo} />
      <Footer onTryDemo={handleTryDemo} />
    </div>
  );
}
