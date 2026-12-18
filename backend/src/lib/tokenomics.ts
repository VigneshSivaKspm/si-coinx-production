import { siLaunch } from '@sicoin/shared';
import { prisma } from './prisma';

export interface AllocationRow {
  id?: string;
  category: string;
  percentage: number;
  tokenAmount: string;
  vestingDescription: string;
  unlockSchedule: string;
  colorHex: string;
  displayOrder: number;
}

/**
 * The allocations shown on the website: whatever the admin saved on the Tokenomics page, or, until they save
 * something, the launch plan built into the code. The admin editor starts from the same list.
 */
export async function currentAllocations(): Promise<{ rows: AllocationRow[]; saved: boolean }> {
  const saved = await prisma.tokenAllocation.findMany({ orderBy: { displayOrder: 'asc' } });
  if (saved.length > 0) {
    return {
      saved: true,
      rows: saved.map((a: any) => ({
        id: a.id,
        category: a.category,
        percentage: a.percentage,
        tokenAmount: a.tokenAmount,
        vestingDescription: a.vestingDescription,
        unlockSchedule: a.unlockSchedule,
        colorHex: a.colorHex,
        displayOrder: a.displayOrder,
      })),
    };
  }
  return {
    saved: false,
    rows: siLaunch.allocations.map((a, index) => ({
      category: a.category,
      percentage: a.percentage,
      tokenAmount: String(a.tokenAmount),
      vestingDescription: 'To be announced',
      unlockSchedule: 'To be announced',
      colorHex: a.color,
      displayOrder: index + 1,
    })),
  };
}
