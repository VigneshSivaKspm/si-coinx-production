import { Router } from 'express';
import { siLaunch, type SiLaunch } from '@sicoin/shared';
import { currentAllocations } from '../lib/tokenomics';

export const siLaunchRouter = Router();

function httpsLink(value: string | undefined): string | null {
  if (!value) return null;

  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

siLaunchRouter.get('/si-token', async (_req, res, next) => {
  try {
    const { rows, saved } = await currentAllocations();
    const savedSupply = rows.reduce((sum, row) => sum + (Number(row.tokenAmount) || 0), 0);
    const data: SiLaunch = {
      ...siLaunch,
      // What the admin saved on the Tokenomics page (the supply is the sum of the allocations).
      ...(saved && savedSupply > 0
        ? {
            totalSupply: savedSupply,
            allocations: rows.map((row) => ({
              category: row.category,
              percentage: row.percentage,
              color: row.colorHex,
              tokenAmount: Number(row.tokenAmount) || 0,
            })),
          }
        : {}),
      links: {
        buy: httpsLink(process.env.SI_TOKEN_BUY_URL),
        contract: httpsLink(process.env.SI_TOKEN_CONTRACT_URL),
        liquidityLock: httpsLink(process.env.SI_TOKEN_LIQUIDITY_LOCK_URL),
      },
    };

    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
});
