"use client";

import type { ComponentType } from "react";
import type { Meta } from "./meta";
import { PROPOSAL_META } from "./proposals-meta";
import TaskRowsPlan from "@/components/proposals/TaskRowsPlan";
import TaskRowsRecovered from "@/components/proposals/TaskRowsRecovered";
import ApprovalPermission from "@/components/proposals/ApprovalPermission";
import ApprovalExpired from "@/components/proposals/ApprovalExpired";
import PromptBarDictation from "@/components/proposals/PromptBarDictation";
import PromptBarAutocomplete from "@/components/proposals/PromptBarAutocomplete";
import ChatQueued from "@/components/proposals/ChatQueued";
import FilterSentence from "@/components/proposals/FilterSentence";
import SidebarThreads from "@/components/proposals/SidebarThreads";
import AgentAsk from "@/components/proposals/AgentAsk";
import CredentialSetup from "@/components/proposals/CredentialSetup";
import AutomationSentence from "@/components/proposals/AutomationSentence";
import AgentAvatar from "@/components/proposals/AgentAvatar";
import ConnectedTools from "@/components/proposals/ConnectedTools";

type Entry = Meta & { Demo: ComponentType<{ variant?: string }> };

const DEMOS: Record<string, Entry["Demo"]> = {
  "task-rows-plan": TaskRowsPlan,
  "task-rows-recovered": TaskRowsRecovered,
  "approval-permission": ApprovalPermission,
  "approval-expired": ApprovalExpired,
  "prompt-bar-dictation": PromptBarDictation,
  "prompt-bar-autocomplete": PromptBarAutocomplete,
  "chat-queued": ChatQueued,
  "filter-sentence": FilterSentence,
  "sidebar-threads": SidebarThreads,
  "agent-ask": AgentAsk,
  "credential-setup": CredentialSetup,
  "automation-sentence": AutomationSentence,
  "agent-avatar": AgentAvatar,
  "connected-tools": ConnectedTools,
};

const withDemo = (m: (typeof PROPOSAL_META)["variants"][number]): Entry => ({
  ...m,
  Demo: DEMOS[m.id],
});

export const PROPOSAL_VARIANTS: Entry[] = PROPOSAL_META.variants.map(withDemo);
export const PROPOSAL_NEW: Entry[] = PROPOSAL_META.added.map(withDemo);
