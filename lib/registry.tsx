"use client";

import type { ComponentType } from "react";
import { META, type Meta } from "./meta";
import LoadingState from "@/components/primitives/LoadingState";
import ThinkingState from "@/components/primitives/ThinkingState";
import StreamingText from "@/components/primitives/StreamingText";
import ChatComposer from "@/components/primitives/ChatComposer";
import PromptBar from "@/components/primitives/PromptBar";
import ApprovalCard from "@/components/primitives/ApprovalCard";
import TaskRows from "@/components/primitives/TaskRows";
import RecommendationCard from "@/components/primitives/RecommendationCard";
import ContextCards from "@/components/primitives/ContextCards";
import DiffTable from "@/components/primitives/DiffTable";
import FineTuneCard from "@/components/primitives/FineTuneCard";
import FilterTable from "@/components/primitives/FilterTable";
import RecordsTable from "@/components/primitives/RecordsTable";
import SidebarNav from "@/components/primitives/SidebarNav";
import Flowchart from "@/components/primitives/Flowchart";
import InsightCards from "@/components/primitives/InsightCards";
import CodeBlock from "@/components/primitives/CodeBlock";
import ToolChips from "@/components/primitives/ToolChips";
import SearchList from "@/components/primitives/SearchList";
import SelectionActions from "@/components/primitives/SelectionActions";
import AgentScreen from "@/components/primitives/AgentScreen";
import ApprovalExpired from "@/components/primitives/ApprovalExpired";
import AgentAsk from "@/components/primitives/AgentAsk";
import TaskRowsPlan from "@/components/primitives/TaskRowsPlan";
import AgentAvatar from "@/components/primitives/AgentAvatar";
import ConnectedTools from "@/components/primitives/ConnectedTools";
import CredentialSetup from "@/components/primitives/CredentialSetup";
import AutomationSentence from "@/components/primitives/AutomationSentence";

export type Entry = Meta & { Demo: ComponentType<{ variant?: string }> };

const DEMOS: Record<string, ComponentType<{ variant?: string }>> = {
  "loading-state": LoadingState,
  "thinking-state": ThinkingState,
  "streaming-text": StreamingText,
  "chat-composer": ChatComposer,
  "prompt-bar": PromptBar,
  "approval-card": ApprovalCard,
  "task-rows": TaskRows,
  "recommendation-card": RecommendationCard,
  "context-cards": ContextCards,
  "diff-table": DiffTable,
  "fine-tune-card": FineTuneCard,
  "filter-table": FilterTable,
  "records-table": RecordsTable,
  "sidebar-nav": SidebarNav,
  "flowchart": Flowchart,
  "insight-cards": InsightCards,
  "code-block": CodeBlock,
  "tool-chips": ToolChips,
  "search": SearchList,
  "selection-actions": SelectionActions,
  "agent-screen": AgentScreen,
  "approval-expired": ApprovalExpired,
  "agent-ask": AgentAsk,
  "task-rows-plan": TaskRowsPlan,
  "agent-avatar": AgentAvatar,
  "connected-tools": ConnectedTools,
  "credential-setup": CredentialSetup,
  "automation-sentence": AutomationSentence,
};

export const REGISTRY: Entry[] = META.map((m) => ({ ...m, Demo: DEMOS[m.id] }));
