import { useMemo } from 'react';
import { RetroOffice3D } from '@/features/retro-office/RetroOffice3D';
import type { OfficeAgent as RetroOfficeAgent } from '@/features/retro-office/core/types';
import { createDefaultAgentAvatarProfile } from '@/lib/avatars/profile';

/**
 * Claw3D retro office (MIT, Luke The Dev). Adapted for Tribe desk agents.
 * @see web/src/features/retro-office
 */

export type OfficeAgent = {
  role: string;
  title: string;
  name: string;
  color: string;
  pose: string;
  line: string;
};

const ROLE_COLORS: Record<string, string> = {
  researcher: '#c4a574',
  scout: '#7eb6ff',
  cfo: '#e07a5f',
};

const ITEMS = [
  'globe',
  'books',
  'coffee',
  'palette',
  'camera',
  'music',
  'plant',
  'laptop',
  'chart',
  'code',
] as const;

function stringToColor(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = id.charCodeAt(i) + ((hash << 5) - hash);
  const c = (hash & 0x00ffffff).toString(16).toUpperCase();
  return `#${'00000'.substring(0, 6 - c.length)}${c}`;
}

function getDeterministicItem(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = id.charCodeAt(i) + ((hash << 5) - hash);
  return ITEMS[Math.abs(hash) % ITEMS.length];
}

function isWorkingPose(pose: string) {
  return pose === 'reading' || pose === 'comparing' || pose === 'staking';
}

function mapToRetroAgent(agent: OfficeAgent): RetroOfficeAgent {
  const id = agent.role;
  const roleKey = id.replace(/^bot:/, '').split(':')[0];
  const tint = ROLE_COLORS[roleKey] ?? agent.color ?? stringToColor(id);
  return {
    id,
    name: agent.name || agent.title || roleKey,
    subtitle: agent.title && agent.name !== agent.title ? agent.title : roleKey,
    status: isWorkingPose(agent.pose) ? 'working' : 'idle',
    color: tint,
    item: getDeterministicItem(id),
    avatarProfile: createDefaultAgentAvatarProfile(`${roleKey}:${agent.name}`),
  };
}

export function Office3D({
  agents,
  selected,
  onSelect,
}: {
  agents: OfficeAgent[];
  selected: string | null;
  onSelect: (role: string) => void;
}) {
  const retroAgents = useMemo(() => agents.map(mapToRetroAgent), [agents]);
  const streamingTextByAgentId = useMemo(() => {
    const map: Record<string, string | null> = {};
    for (const a of agents) {
      if (a.line) map[a.role] = a.line;
    }
    return map;
  }, [agents]);

  return (
    <div className="office3d office3d--retro">
      <RetroOffice3D
        agents={retroAgents}
        readOnly
        storageNamespace="tribe-desk"
        layoutPreset="office"
        officeTitle="Tribe Desk"
        officeTitleLoaded
        deskHoldByAgentId={Object.fromEntries(
          agents.filter((a) => isWorkingPose(a.pose)).map((a) => [a.role, true]),
        )}
        streamingTextByAgentId={streamingTextByAgentId}
        onAgentChatSelect={onSelect}
        monitorAgentId={selected}
        onMonitorSelect={(id) => {
          if (id) onSelect(id);
        }}
      />
    </div>
  );
}