import { useQuery } from '@tanstack/react-query';
import { siLaunch, type SiLaunch } from '@sicoin/shared';
import { api } from './api';

const launchPreview: SiLaunch = {
  ...siLaunch,
  links: { buy: null, contract: null, liquidityLock: null },
};

export function useSiLaunch(): SiLaunch {
  const { data } = useQuery({
    queryKey: ['si-token-launch'],
    queryFn: ({ signal }) => api.get<SiLaunch>('/public/si-token', { signal }),
    staleTime: 60_000,
  });

  return data ?? launchPreview;
}

export const formatLaunchNumber = new Intl.NumberFormat('en-US').format;
