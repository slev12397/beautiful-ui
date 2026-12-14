"use client";

import { Showcase } from "@/components/site/Showcase";
import { PROPOSAL_NEW, PROPOSAL_VARIANTS } from "@/lib/proposals";

function SectionHeading({ title, caption }: { title: string; caption: string }) {
  return (
    <div className="border-b border-dashed border-line px-5 pt-10 pb-5 sm:px-8 lg:pt-12">
      <h2 className="text-[13px] font-semibold text-ink">{title}</h2>
      <p className="mt-0.5 text-[12.5px] text-ink-3 text-pretty">{caption}</p>
    </div>
  );
}

export function ProposalGrids({ sources }: { sources: Record<string, string> }) {
  return (
    <>
      <SectionHeading
        title="New variants"
        caption="Extra tabs for components already in the gallery."
      />
      <Showcase sources={sources} entries={PROPOSAL_VARIANTS} pin dir="components/proposals" />
      <SectionHeading
        title="New components"
        caption="Ideas the gallery doesn't cover yet."
      />
      <Showcase
        sources={sources}
        entries={PROPOSAL_NEW}
        pin
        startIndex={PROPOSAL_VARIANTS.length}
        dir="components/proposals"
      />
    </>
  );
}
