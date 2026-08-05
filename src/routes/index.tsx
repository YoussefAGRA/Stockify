import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import { useDemo } from "@/hooks/useDemo";
import { useScrollReveal } from "@/hooks/useScrollReveal";
import { useState, useEffect } from "react";
import {
  Package,
  Globe,
  Menu,
  X,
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
  const { t } = useTranslation(["marketing", "common"]);
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("");

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
      
      // Highlight active section
      const sections = ["features", "solutions", "analytics"];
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

  // Lock body scroll and handle Escape key for mobile menu
  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = "hidden";
      const handleEsc = (e: KeyboardEvent) => {
        if (e.key === "Escape") setMobileOpen(false);
      };
      window.addEventListener("keydown", handleEsc);
      return () => {
        document.body.style.overflow = "";
        window.removeEventListener("keydown", handleEsc);
      };
    }
  }, [mobileOpen]);

  const navItems = [
    { label: t("footer.product"), href: "#features", id: "features" },
    { label: t("footer.solutions"), href: "#solutions", id: "solutions" },
    { label: t("footer.pricing"), href: "#" },
    { label: t("footer.resources"), href: "#" },
  ];

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (href.startsWith("#") && href !== "#") {
      e.preventDefault();
      setMobileOpen(false);
      const target = document.querySelector(href);
      if (target) {
        target.scrollIntoView({ behavior: "smooth" });
      }
    }
  };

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
                onClick={(e) => handleNavClick(e, item.href)}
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
          
          <div className="flex items-center gap-1.5 ml-1 rtl:mr-1 rtl:ml-0">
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
              {t("common:login.submit", { defaultValue: "Sign in" })}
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
        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="md:hidden p-2 -mr-2 text-foreground rounded-md outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
        >
          {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {/* Mobile Menu Panel */}
      {mobileOpen && (
        <div className="absolute top-full left-0 right-0 h-[calc(100vh-100%)] min-h-screen border-t border-border bg-background/95 backdrop-blur-xl md:hidden overflow-y-auto pb-32">
          <div className="flex flex-col px-4 py-6 space-y-6">
            <nav className="flex flex-col space-y-1">
              {navItems.map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={(e) => handleNavClick(e, item.href)}
                  className="px-4 py-3 text-lg font-medium text-foreground rounded-md hover:bg-muted transition-colors"
                >
                  {item.label}
                </a>
              ))}
            </nav>
            
            <hr className="border-border" />
            
            <div className="flex flex-col space-y-3 px-2">
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className="flex items-center justify-center w-full px-4 py-3 text-base font-medium border border-border bg-card text-foreground rounded-lg hover:bg-muted transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {t("common:login.submit", { defaultValue: "Sign in" })}
              </Link>
              <Link
                to="/register"
                onClick={() => setMobileOpen(false)}
                className="flex items-center justify-center w-full px-4 py-3 text-base font-medium bg-primary text-primary-foreground rounded-lg hover:brightness-110 transition-all shadow-md outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                {t("hero.startTrial")}
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onTryDemo();
                }}
                className="flex items-center justify-center w-full px-4 py-3 text-base font-medium text-muted-foreground hover:text-foreground transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {t("hero.viewDemo")}
              </button>
            </div>
            
            <div className="flex items-center justify-center pt-4">
              <LanguageSelector />
            </div>
          </div>
        </div>
      )}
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
    enterDemoMode();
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
      <FinalCta />
      <Footer />
    </div>
  );
}
