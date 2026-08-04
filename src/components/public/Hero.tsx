import { Link } from "@tanstack/react-router";
import { Shield, Zap, X, Bell, CheckCircle2, Package, TrendingUp } from "lucide-react";
import uiScreenshot from "@/assets/ui-screenshot-dashboard-v2.png";
import { useTranslation, Trans } from "react-i18next";

interface HeroProps {
  onTryDemo: () => void;
}

export function Hero({ onTryDemo }: HeroProps) {
  const { t } = useTranslation("marketing");

  return (
    <section className="relative overflow-hidden pt-32 pb-16 md:pt-40 md:pb-24 lg:pt-48 lg:pb-32">
      {/* Subtle background gradients */}
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-primary/10 via-background to-background" />
      <div className="absolute top-0 right-0 -z-10 w-full max-w-3xl aspect-square bg-primary/5 rounded-full blur-3xl opacity-60 transform translate-x-1/3 rtl:-translate-x-1/3 -translate-y-1/4" />

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-16 lg:grid-cols-2 lg:gap-8 items-center">
          
          {/* Left Column: Text & CTA */}
          <div className="flex flex-col items-center text-center lg:items-start lg:text-left rtl:lg:text-right">
            {/* Badge */}
            <div 
              className="animate-fade-in inline-flex items-center rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-sm font-medium text-primary mb-6 motion-reduce:animate-none" 
              style={{ animationDuration: '800ms', animationFillMode: 'backwards' }}
            >
              {t("hero.badge")}
            </div>

            {/* Title */}
            <h1 
              className="animate-fade-in text-4xl font-bold tracking-tight text-foreground sm:text-5xl lg:text-6xl motion-reduce:animate-none" 
              style={{ animationDelay: '150ms', animationFillMode: 'backwards', animationDuration: '800ms' }}
            >
              {t("hero.title1")}<br className="hidden lg:block" />
              <span className="text-muted-foreground mt-2 block">{t("hero.title2")}</span>
            </h1>

            {/* Description */}
            <p 
              className="animate-fade-in mt-6 max-w-lg text-lg text-muted-foreground sm:text-xl motion-reduce:animate-none" 
              style={{ animationDelay: '300ms', animationFillMode: 'backwards', animationDuration: '800ms' }}
            >
              {t("hero.description")}
            </p>

            {/* Buttons */}
            <div 
              className="animate-fade-in mt-10 flex flex-col sm:flex-row gap-4 w-full sm:w-auto motion-reduce:animate-none" 
              style={{ animationDelay: '450ms', animationFillMode: 'backwards', animationDuration: '800ms' }}
            >
              <Link
                to="/register"
                className="inline-flex items-center justify-center rounded-lg bg-primary px-8 py-3.5 text-base font-semibold text-primary-foreground shadow-lg hover:brightness-110 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                {t("hero.startTrial")}
              </Link>
              <button
                type="button"
                onClick={onTryDemo}
                className="inline-flex items-center justify-center rounded-lg border border-border bg-card px-8 py-3.5 text-base font-medium text-foreground shadow-sm hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {t("hero.viewDemo")}
              </button>
            </div>

            {/* Reassurance */}
            <div 
              className="animate-fade-in mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm font-medium text-muted-foreground lg:justify-start rtl:lg:justify-start motion-reduce:animate-none" 
              style={{ animationDelay: '600ms', animationFillMode: 'backwards', animationDuration: '800ms' }}
            >
              <div className="flex items-center gap-2"><Shield className="h-4 w-4 text-primary/70" /> {t("hero.noCreditCard")}</div>
              <div className="flex items-center gap-2"><Zap className="h-4 w-4 text-primary/70" /> {t("hero.setupMinutes")}</div>
              <div className="flex items-center gap-2"><X className="h-4 w-4 text-primary/70" /> {t("hero.cancelAnytime")}</div>
            </div>
          </div>

          {/* Right Column: Visual */}
          <div className="relative w-full max-w-2xl mx-auto lg:max-w-none mt-8 lg:mt-0">
            <div 
              className="animate-fade-in motion-reduce:animate-none" 
              style={{ animationDelay: '300ms', animationFillMode: 'backwards', animationDuration: '1000ms' }}
            >
              {/* Main Dashboard UI Frame */}
              <div className="relative rounded-2xl border border-border/50 bg-background/50 p-2 shadow-2xl backdrop-blur-sm lg:p-4">
                <div className="overflow-hidden rounded-xl border border-border shadow-inner bg-card">
                  {/* Browser-like header */}
                  <div className="flex items-center gap-2 border-b border-border bg-muted/30 px-4 py-3">
                    <div className="flex gap-1.5">
                      <div className="h-3 w-3 rounded-full bg-destructive/80" />
                      <div className="h-3 w-3 rounded-full bg-amber-accent/80" />
                      <div className="h-3 w-3 rounded-full bg-stock-healthy/80" />
                    </div>
                  </div>
                  {/* Mockup image */}
                  <img
                    src={uiScreenshot}
                    alt="Stockify dashboard interface showing inventory metrics"
                    className="w-full object-cover"
                    loading="eager"
                  />
                </div>
              </div>

              {/* Floating Cards (hidden on mobile, subtle pulse motion) */}
              <div className="absolute -left-12 top-12 hidden lg:block animate-pulse-subtle motion-reduce:animate-none rtl:-right-12 rtl:left-auto" style={{ animationDelay: '0.5s' }}>
                <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-card/95 backdrop-blur-md p-3 shadow-xl">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
                    <Bell className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">Low stock alert</p>
                    <p className="text-xs text-muted-foreground">iPhone 15 Pro (2 left)</p>
                  </div>
                </div>
              </div>

              <div className="absolute -right-8 top-1/4 hidden lg:block animate-pulse-subtle motion-reduce:animate-none rtl:-left-8 rtl:right-auto" style={{ animationDelay: '1.2s' }}>
                <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-card/95 backdrop-blur-md p-3 shadow-xl">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-stock-healthy/10 text-stock-healthy">
                    <CheckCircle2 className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">Order approved</p>
                    <p className="text-xs text-muted-foreground">PO-2026-0042</p>
                  </div>
                </div>
              </div>

              <div className="absolute -left-6 bottom-1/4 hidden lg:block animate-pulse-subtle motion-reduce:animate-none rtl:-right-6 rtl:left-auto" style={{ animationDelay: '0.8s' }}>
                <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-card/95 backdrop-blur-md p-3 shadow-xl">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Package className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">Inventory updated</p>
                    <p className="text-xs text-muted-foreground">+50 Units (MacBook Pro)</p>
                  </div>
                </div>
              </div>

              <div className="absolute -right-12 bottom-12 hidden lg:block animate-pulse-subtle motion-reduce:animate-none rtl:-left-12 rtl:right-auto" style={{ animationDelay: '1.5s' }}>
                <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-card/95 backdrop-blur-md p-3 shadow-xl">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-accent/10 text-amber-accent">
                    <TrendingUp className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">Monthly turnover</p>
                    <p className="text-xs text-muted-foreground">+24% vs last month</p>
                  </div>
                </div>
              </div>
              
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

