import type { AgentAvatarProfile } from "@/lib/avatars/profile";

/** Subset of Claw3D AgentState used by RetroOffice3D task board props. */
export type AgentState = {
  agentId: string;
  name: string;
  role?: string | null;
  status: string;
  runId?: string | null;
  avatarProfile?: AgentAvatarProfile | null;
};