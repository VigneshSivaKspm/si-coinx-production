const totalSupply = 1_000_000_000;

export const siLaunch = {
  name: 'SI Token',
  symbol: 'SI',
  network: 'Solana (SPL)',
  launchPriceUsd: '0.005',
  totalSupply,
  initialCirculatingSupply: 1_200_000,
  initialLiquidityUsd: 10_000,
  liquidityPairAssets: ['USDT', 'SOL'],
  allocations: [
    { category: 'Liquidity Pool (DEX/CEX)', percentage: 30, color: '#175CFF' },
    { category: 'Ecosystem & User Rewards', percentage: 25, color: '#0F766E' },
    { category: 'Public Sale / Presale', percentage: 20, color: '#7C3AED' },
    { category: 'Team & Founders (Locked / Vested)', percentage: 15, color: '#B45309' },
    { category: 'Marketing & Partnerships', percentage: 10, color: '#BE185D' },
  ].map((allocation) => ({
    ...allocation,
    tokenAmount: totalSupply * allocation.percentage / 100,
  })),
};

export type SiLaunch = typeof siLaunch & {
  links: {
    buy: string | null;
    contract: string | null;
    liquidityLock: string | null;
  };
};
