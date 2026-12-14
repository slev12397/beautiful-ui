import fs from "node:fs";
import path from "node:path";
import Link from "next/link";
import type { Metadata } from "next";
import { Nav } from "@/components/site/Nav";
import { ThemeToggle } from "@/components/site/ThemeToggle";
import { ProposalGrids } from "@/components/site/ProposalGrids";
import { ALL_PROPOSALS } from "@/lib/proposals-meta";

export const metadata: Metadata = {
  title: "Proposals — Beautiful UI",
  robots: { index: false },
};

/* Proposed components, kept off the main gallery until they're ready.
 * Same shell and card as the gallery; sources read at build time. */
function readSources(): Record<string, string> {
  const dir = path.join(process.cwd(), "components", "proposals");
  return Object.fromEntries(
    ALL_PROPOSALS.map((entry) => [
      entry.id,
      fs.readFileSync(path.join(dir, entry.file), "utf8"),
    ]),
  );
}

export default function Proposals() {
  const sources = readSources();

  return (
    <main className="relative mx-auto max-w-[960px] bg-page shadow-[0_0_0_1px_var(--line)]">
      <div className="lg:grid lg:grid-cols-[288px_minmax(0,1fr)]">
        <aside className="flex flex-col border-b border-dashed border-line px-5 pt-12 pb-6 sm:px-7 sm:pt-16 sm:pb-7 lg:sticky lg:top-0 lg:h-screen lg:overflow-hidden lg:border-r lg:border-b-0 lg:pt-[clamp(2.5rem,8vh,5rem)]">
          <div className="shrink-0">
            <div className="flex items-center justify-between">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo.png"
                alt="Beautiful UI"
                className="-ml-3 size-20 shrink-0 lg:ml-0"
              />
              <ThemeToggle />
            </div>

            <h1 className="mt-12 text-[21px] leading-snug font-semibold tracking-[-0.02em] text-ink text-balance lg:mt-[clamp(1.5rem,5vh,3rem)]">
              Proposals
            </h1>
            <p className="mt-2 text-[12.5px] leading-relaxed text-ink-2 text-pretty">
              New variants and components, drawn from the Adapt UI Lab and
              rebuilt in Beautiful UI. Not in the gallery yet.
            </p>
          </div>

          <div className="relative mt-7 hidden border-t border-dashed border-line pt-6 lg:block lg:min-h-0 lg:flex-1 lg:overflow-hidden lg:pt-0">
            <div className="component-nav-scroll lg:h-full lg:overflow-y-auto lg:overscroll-contain lg:pt-6 lg:pb-16">
              <Nav items={ALL_PROPOSALS} label="Proposals" />
            </div>
          </div>

          <div className="mt-8 shrink-0 lg:mt-6">
            <Link
              href="/"
              className="inline-flex h-7 items-center gap-1.5 rounded-full bg-field px-2.5 text-[11.5px] font-medium text-ink
                shadow-btn transition-[background-color,transform,translate,scale] duration-150 hover:bg-hover active:scale-[0.96]"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M19 12H5M11 6l-6 6 6 6" />
              </svg>
              Back to gallery
            </Link>
          </div>
        </aside>

        <div className="min-w-0">
          <ProposalGrids sources={sources} />
          <footer className="flex items-center justify-between gap-4 border-t border-dashed border-line px-5 py-6 sm:px-8">
            <span className="text-[12px] text-ink-3">Proposals · not published</span>
            <Link
              href="/"
              className="text-[12px] text-ink-3 transition-colors duration-150 hover:text-ink"
            >
              Gallery
            </Link>
          </footer>
        </div>
      </div>
    </main>
  );
}
