import Link from "next/link";

type Crumb = { label: string; href?: string };

export default function GalleryShell({
  crumbs,
  children,
  actions,
}: {
  crumbs?: Crumb[];
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0a0a0a]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <Link
              href="/gallery"
              className="text-[10px] uppercase tracking-[0.35em] text-white/55 hover:text-white"
            >
              Lees Jewellers · Gallery
            </Link>
            {crumbs && crumbs.length > 0 && (
              <nav className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/45">
                {crumbs.map((crumb, index) => (
                  <span key={`${crumb.label}-${index}`} className="inline-flex items-center gap-2">
                    {index > 0 && <span className="text-white/25">/</span>}
                    {crumb.href ? (
                      <Link href={crumb.href} className="truncate hover:text-white/80">
                        {crumb.label}
                      </Link>
                    ) : (
                      <span className="truncate text-white/80">{crumb.label}</span>
                    )}
                  </span>
                ))}
              </nav>
            )}
          </div>
          {actions}
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">{children}</div>
    </div>
  );
}
