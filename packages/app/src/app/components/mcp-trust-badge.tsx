import { Shield } from "lucide-solid";
import type { TrustTier } from "../types";

export type McpTrustBadgeProps = {
  tier: TrustTier;
  tooltip?: boolean;
};

const tierConfig: Record<TrustTier, { bg: string; text: string; border: string; label: string; tooltip?: string }> = {
  official: {
    bg: "bg-green-3",
    text: "text-green-11",
    border: "border-green-6",
    label: "Official",
    tooltip: "Curated by OpenWork",
  },
  registry: {
    bg: "bg-amber-3",
    text: "text-amber-11",
    border: "border-amber-6",
    label: "Registry",
  },
  user: {
    bg: "bg-blue-3",
    text: "text-blue-11",
    border: "border-blue-6",
    label: "User",
  },
  agent: {
    bg: "bg-purple-3",
    text: "text-purple-11",
    border: "border-purple-6",
    label: "Agent",
  },
};

export default function McpTrustBadge(props: McpTrustBadgeProps) {
  const config = () => tierConfig[props.tier];

  return (
    <span
      class={`inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-md border ${config().bg} ${config().text} ${config().border}`}
      title={props.tooltip !== false ? config().tooltip : undefined}
    >
      <Shield size={10} />
      {config().label}
    </span>
  );
}
