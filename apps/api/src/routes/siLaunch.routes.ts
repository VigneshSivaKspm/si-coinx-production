import { Router } from 'express';
import { siLaunch, type SiLaunch } from '@sicoin/shared';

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

siLaunchRouter.get('/si-token', (_req, res) => {
  const data: SiLaunch = {
    ...siLaunch,
    links: {
      buy: httpsLink(process.env.SI_TOKEN_BUY_URL),
      contract: httpsLink(process.env.SI_TOKEN_CONTRACT_URL),
      liquidityLock: httpsLink(process.env.SI_TOKEN_LIQUIDITY_LOCK_URL),
    },
  };

  res.json({ success: true, data });
});
