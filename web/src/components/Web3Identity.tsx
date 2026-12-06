import type { Bot } from '@shared/types';
import { useConfigUI } from '../configStore';
import { Glyph } from './config/glyphs';
import { EnsMark, EnsNameLink } from './EnsMark';
import { HederaAccountLink, ServiceEndpointLinks } from './IdentityLinkRow';

export function hasWeb3Identity(bot: Bot) {
  return !!(bot.ensName || bot.hederaAccount || bot.deskRole || bot.evmAddress);
}

export function Web3IdentityCard({ bot, compact }: { bot: Bot; compact?: boolean }) {
  if (!hasWeb3Identity(bot)) {
    return (
      <div className={`web3-card${compact ? ' web3-card--compact' : ''}`}>
        <p className="web3-card__empty">
          <EnsMark size={16} title="ENS" /> No ENS name or Hedera identity yet. Add a subname and account in Bot settings, or open Web3 Desk to set up the fleet.
        </p>
        <button type="button" className="web3-card__cta" onClick={() => useConfigUI.getState().setView('desk')}>
          <Glyph name="desk" size={16} />
          Open Web3 Desk
        </button>
      </div>
    );
  }
  return (
    <div className={`web3-card${compact ? ' web3-card--compact' : ''}`}>
      {bot.ensName ? (
        <p className="web3-card__ens">
          <EnsNameLink name={bot.ensName} markSize={22} className="web3-card__ens-link" />
          {bot.onSepolia ? <span className="web3-card__ens-badge">Live on Sepolia</span> : null}
        </p>
      ) : null}
      <ServiceEndpointLinks mcpUrl={bot.mcpUrl} a2aUrl={bot.a2aUrl} x402Url={bot.x402Url} endpoint={bot.endpoint} />
      <dl className="web3-card__grid">
        {bot.deskRole ? (
          <Web3Row dt="Desk role" dd={bot.deskRole} />
        ) : null}
        {bot.hederaAccount ? (
          <div>
            <dt>Hedera</dt>
            <dd>
              <HederaAccountLink account={bot.hederaAccount} />
            </dd>
          </div>
        ) : null}
        {bot.evmAddress ? (
          <Web3Row dt="EVM" dd={bot.evmAddress} mono />
        ) : null}
        {bot.hcs14 ? (
          <Web3Row dt="Registry (HCS-14)" dd={bot.hcs14} mono />
        ) : null}
        {bot.payAsset ? (
          <Web3Row dt="Prefers pay" dd={`${bot.payAsset} on ${bot.payChain || 'hedera:testnet'}`} />
        ) : null}
      </dl>
      {!compact ? (
        <button type="button" className="web3-card__cta" onClick={() => useConfigUI.getState().setView('desk')}>
          <Glyph name="desk" size={16} />
          Open 3D desk
        </button>
      ) : null}
    </div>
  );
}

function Web3Row({ dt, dd, mono }: { dt: string; dd: string; mono?: boolean }) {
  return (
    <div>
      <dt>{dt}</dt>
      <dd className={mono ? 'web3-card__mono' : undefined}>{dd}</dd>
    </div>
  );
}