import { ExternalLink } from 'lucide-react';
import type { SiLaunch } from '@sicoin/shared';

export function SiLaunchLinks({ links }: { links: SiLaunch['links'] }) {
  const actions = [
    { label: 'Buy SI Token', href: links.buy },
    { label: 'Contract Address', href: links.contract },
    { label: 'Liquidity Lock Proof', href: links.liquidityLock },
  ];

  return (
    <div className="flex flex-wrap gap-3">
      {actions.map(({ label, href }) => href ? (
        <a key={label} href={href} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-xl bg-[#175CFF] px-4 py-2 text-sm font-semibold text-white hover:bg-[#123B9A]">
          {label}<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      ) : (
        <button key={label} type="button" disabled
          className="rounded-xl border border-[#DFE8F5] bg-[#F7FAFF] px-4 py-2 text-left text-sm font-semibold text-[#475569]">
          {label}
          <span className="block text-xs font-normal">Coming soon</span>
        </button>
      ))}
    </div>
  );
}
