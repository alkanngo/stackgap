import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

/** Header, main and footer around the one rule at 70 % of the content width. */
export function PageFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="shell">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:bg-ink focus:px-4 focus:py-3 focus:text-surface"
      >
        Skip to content
      </a>
      <div className="frame">
        <SiteHeader />
        <div id="main" tabIndex={-1} className="flex-1">
          {children}
        </div>
        <SiteFooter />
      </div>
    </div>
  );
}
