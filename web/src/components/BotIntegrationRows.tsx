import { useEffect, useState } from 'react';
import type { BotIntegration } from '@shared/types';
import { api } from '../lib/api';
import { useStore } from '../store';
import { Icon } from './Icon';
import { ToolkitLogo } from './ToolkitLogo';

function IntegrationRow({ item, onApps }: { item: BotIntegration; onApps: () => void }) {
  const openApps = item.id === 'composio' || item.kind === 'composio';
  const title = item.badge ? `${item.name} (${item.badge})` : item.name;
  const body = (
    <>
      <span className="panel-row__glyph">
        <ToolkitLogo name={item.name} logo={item.logo} size={24} radius={6} />
      </span>
      <span className="panel-row__text">
        <span className="panel-row__title">{title}</span>
        {item.description ? <span className="panel-row__sub">{item.description}</span> : null}
      </span>
      {openApps ? <Icon name="chev_right" size={12} opacity={0.56} /> : null}
    </>
  );
  if (openApps) {
    return (
      <button type="button" className="panel-row panel-row--link" onClick={onApps} title={item.description}>
        {body}
      </button>
    );
  }
  return (
    <div className="panel-row" title={item.description}>
      {body}
    </div>
  );
}

/** Plugin / connector rows for the Suggested panel card (below Add to Slack). */
export function BotIntegrationRows({ botId, onApps }: { botId: string; onApps: () => void }) {
  const connectionsVersion = useStore((s) => s.connectionsVersion);
  const [items, setItems] = useState<BotIntegration[]>([]);

  useEffect(() => {
    let cancelled = false;
    api.integrations(botId).then(({ integrations }) => {
      if (!cancelled) setItems(integrations);
    }).catch(() => {
      if (!cancelled) setItems([]);
    });
    return () => { cancelled = true; };
  }, [botId, connectionsVersion]);

  return (
    <>
      {items.map((item) => (
        <IntegrationRow key={item.id} item={item} onApps={onApps} />
      ))}
    </>
  );
}