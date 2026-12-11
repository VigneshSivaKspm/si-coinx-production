import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { SiLaunchLinks } from '../../components/common/SiLaunchLinks';
import { formatLaunchNumber, useSiLaunch } from '../../lib/useSiLaunch';

export function TokenomicsPage() {
  const launch = useSiLaunch();
  const totalPercentage = launch.allocations.reduce((sum, item) => sum + item.percentage, 0);

  const metrics = [
    { label: 'Initial Launch Price', value: `$${launch.launchPriceUsd}`, detail: 'USD per SI' },
    { label: 'Total Supply', value: `${formatLaunchNumber(launch.totalSupply)} SI` },
    { label: 'Initial Circulating Supply', value: `${formatLaunchNumber(launch.initialCirculatingSupply)} SI`, detail: 'DEX pool' },
    { label: 'Initial Liquidity Pool', value: `$${formatLaunchNumber(launch.initialLiquidityUsd)}`, detail: launch.liquidityPairAssets.join(' / ') },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-16 sm:px-6 lg:px-8">
      <header className="space-y-4">
        <h1 className="text-4xl font-extrabold tracking-tight text-[#10213A] sm:text-5xl">{launch.name} Tokenomics</h1>
        <p className="text-[#475569]">{launch.symbol} · {launch.network}</p>
        <SiLaunchLinks links={launch.links} />
      </header>

      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map(({ label, value, detail }) => (
          <div key={label} className="space-y-1 rounded-2xl border border-[#DFE8F5] bg-white p-5">
            <dt className="text-sm text-[#475569]">{label}</dt>
            <dd className="text-xl font-bold tabular-nums text-[#10213A]">{value}</dd>
            {detail && <dd className="text-xs text-[#475569]">{detail}</dd>}
          </div>
        ))}
      </dl>

      <section className="grid gap-6 rounded-3xl border border-[#DFE8F5] bg-white p-5 sm:p-8 lg:grid-cols-[1fr_2fr]" aria-labelledby="si-allocation-title">
        <h2 id="si-allocation-title" className="text-xl font-bold text-[#10213A] lg:col-span-2">Token Allocation</h2>
        <div className="h-64 min-w-0" aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={launch.allocations} dataKey="percentage" nameKey="category" innerRadius={62} outerRadius={98}
                paddingAngle={2} isAnimationActive={false}>
                {launch.allocations.map(({ category, color }) => <Cell key={category} fill={color} />)}
              </Pie>
              <Tooltip formatter={(value) => `${value}%`} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#DFE8F5] bg-[#F7FAFF] text-[#475569]">
              <tr><th scope="col" className="p-3">Category</th><th scope="col" className="p-3 text-right">Allocation</th><th scope="col" className="p-3 text-right">Tokens (SI)</th></tr>
            </thead>
            <tbody className="divide-y divide-[#DFE8F5]">
              {launch.allocations.map(({ category, percentage, tokenAmount, color }) => (
                <tr key={category}>
                  <th scope="row" className="p-3 font-medium text-[#10213A]">
                    <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />{category}
                  </th>
                  <td className="p-3 text-right tabular-nums">{percentage}%</td>
                  <td className="p-3 text-right tabular-nums">{formatLaunchNumber(tokenAmount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-[#DFE8F5] bg-[#F7FAFF] font-bold">
              <tr><th scope="row" className="p-3">Total</th><td className="p-3 text-right">{totalPercentage}%</td><td className="p-3 text-right">{formatLaunchNumber(launch.totalSupply)}</td></tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
