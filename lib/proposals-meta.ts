import type { Meta } from "./meta";

/* Proposed additions, drawn from ideas in the Adapt UI Lab and rebuilt
 * in Beautiful UI's tokens and motion. Nothing here is in the gallery
 * yet — edit freely, then move a component into components/primitives
 * (or merge it into its base primitive as a variant) when it's ready. */

type Proposal = Meta & { tag: string };

const variants: Proposal[] = [
  { id: "task-rows-plan", title: "Plan", tag: "Task Rows variant", caption: "Approve a plan, then watch the same card run it.", file: "TaskRowsPlan.tsx" },
  { id: "task-rows-recovered", title: "Recovered", tag: "Task Rows variant", caption: "A step hits a problem, finds a workaround, and settles.", file: "TaskRowsRecovered.tsx" },
  { id: "approval-permission", title: "Permission", tag: "Approval Card variant", caption: "Always allow, once, or deny — then a quiet result line.", file: "ApprovalPermission.tsx" },
  { id: "approval-expired", title: "Expired", tag: "Approval Card variant", caption: "An unanswered request lapses with one way forward.", file: "ApprovalExpired.tsx" },
  { id: "prompt-bar-dictation", title: "Dictation", tag: "Prompt Bar variant", caption: "Live waveform, words firming up as they're heard, and a timer.", file: "PromptBarDictation.tsx" },
  { id: "prompt-bar-autocomplete", title: "Autocomplete", tag: "Prompt Bar variant", caption: "Ghost text finishes tools and channels; Tab makes a token.", file: "PromptBarAutocomplete.tsx" },
  { id: "chat-queued", title: "Queued", tag: "Chat variant", caption: "Messages sent mid-run wait above the composer.", file: "ChatQueued.tsx" },
  { id: "filter-sentence", title: "Sentence", tag: "Filter Table variant", caption: "Filters that read as sentences, with editable pills.", file: "FilterSentence.tsx" },
  { id: "sidebar-threads", title: "Threads", tag: "Sidebar Nav variant", caption: "Chats grouped by agent, with a gliding thread line.", file: "SidebarThreads.tsx" },
];

const added: Proposal[] = [
  { id: "agent-ask", title: "Agent Ask", tag: "New", caption: "The agent asks for one thing; the rest wait behind it.", file: "AgentAsk.tsx" },
  { id: "credential-setup", title: "Credential Setup", tag: "New", caption: "Paste two keys in any order, then connect.", file: "CredentialSetup.tsx" },
  { id: "automation-sentence", title: "Automation Sentence", tag: "New", caption: "Write an automation as a sentence of editable tokens.", file: "AutomationSentence.tsx" },
  { id: "agent-avatar", title: "Agent Avatar", tag: "New", caption: "A glass orb grown from the agent's name, alive with what it's doing.", file: "AgentAvatar.tsx", variants: ["Orb", "Keycap"] },
  { id: "connected-tools", title: "Connected Tools", tag: "New", caption: "Tool logos that swell under the pointer, like the Dock.", file: "ConnectedTools.tsx" },
];

export const PROPOSAL_META = { variants, added };
export const ALL_PROPOSALS: Proposal[] = [...variants, ...added];
