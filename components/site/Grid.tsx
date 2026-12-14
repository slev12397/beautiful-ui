"use client";

import { REGISTRY } from "@/lib/registry";
import { Showcase } from "./Showcase";

/* The gallery grid — every registered primitive, live. */
export function Grid({ sources }: { sources: Record<string, string> }) {
  return <Showcase sources={sources} entries={REGISTRY} />;
}
