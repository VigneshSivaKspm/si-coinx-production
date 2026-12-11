import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import {
  CreditCard,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Smartphone,
  Building,
} from 'lucide-react';
import Decimal from 'decimal.js';

export const BuyCoinsPage: React.FC = () => {
  const [rates, setRates] = useState<any>(null);
  const [coinAmount, setCoinAmount] = useState<string>('100');
  const [paymentMethod, setPaymentMethod] = useState<'RAZORPAY_UPI' | 'RAZORPAY_CARD' | 'RAZORPAY_NETBANKING'>('RAZORPAY_UPI');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchRates();
  }, []);

  const fetchRates = async () => {
    try {
      const res = await api.get('/trade/rates');
      setRates(res);
    } catch (err: any) {
      console.error('Failed to fetch trade rates', err);
    }
  };

  const buyPriceInr = rates?.buyPriceInr || '105.00';
  const parsedCoins = parseFloat(coinAmount) || 0;
  const totalInr = (parsedCoins * parseFloat(buyPriceInr)).toFixed(2);
  const buyingUnavailable = rates?.enableBuying === false;

  const handleInitiateBuy = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await api.post('/trade/buy/create-order', {
        coinAmount: new Decimal(coinAmount).toFixed(6),
        paymentMethod,
      });

      // The payment page runs Razorpay Checkout, then brings the customer back to their payments.
      window.location.assign(res.checkoutUrl);
    } catch (err: any) {
      setError(err.message || 'Failed to initiate purchase order.');
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-[#10213A]">Buy SIcoinX</h1>
        <p className="text-sm text-[#64748B]">
          Purchase digital coins with immediate credit to your SIcoinX wallet via Razorpay (UPI, Cards & Net Banking).
        </p>
      </div>

      {/* Live Rate Pill */}
      <div className="flex flex-wrap items-center justify-between p-4 rounded-2xl bg-gradient-to-r from-[#EDF4FF] to-white border border-[#DFE8F5]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#175CFF] text-white flex items-center justify-center font-bold">
            SI
          </div>
          <div>
            <div className="text-xs font-semibold text-[#64748B]">Current Reference Buy Rate</div>
            <div className="text-lg font-black text-[#10213A]">
              1 SI = ₹{buyPriceInr} INR <span className="text-xs text-[#64748B] font-normal">(${(parseFloat(buyPriceInr) / (rates?.inrPerUsd ? parseFloat(rates.inrPerUsd) : 84)).toFixed(2)} USD)</span>
            </div>
          </div>
        </div>
        <div className="text-xs font-semibold text-[#15803D] bg-[#15803D]/10 px-3 py-1.5 rounded-full flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5" /> Instant Automatic Wallet Credit
        </div>
      </div>

      {buyingUnavailable && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center gap-3 text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>Coin purchases are not available at the moment.</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-center gap-3 text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Form Container */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
        {/* Left: Purchase Calculator & Inputs (3 cols) */}
        <div className="md:col-span-3 bg-white border border-[#DFE8F5] rounded-2xl p-6 shadow-xs space-y-6">
          <form onSubmit={handleInitiateBuy} className="space-y-6">
            <div>
              <label className="block text-xs font-bold text-[#10213A] mb-2 uppercase tracking-wide">
                Coins to Purchase (SI)
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={coinAmount}
                  onChange={(e) => setCoinAmount(e.target.value)}
                  required
                  className="w-full text-2xl font-bold text-[#10213A] px-4 py-3 rounded-xl border border-[#DFE8F5] focus:outline-none focus:ring-2 focus:ring-[#175CFF]"
                  placeholder="100"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-bold text-[#64748B]">
                  SI
                </span>
              </div>
              <div className="flex gap-2 mt-2">
                {[50, 100, 250, 500, 1000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCoinAmount(preset.toString())}
                    className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-[#DFE8F5] text-[#64748B] hover:border-[#175CFF] hover:text-[#175CFF] transition-colors"
                  >
                    +{preset} SI
                  </button>
                ))}
              </div>
            </div>

            {/* Payment Method Selector */}
            <div>
              <label className="block text-xs font-bold text-[#10213A] mb-2 uppercase tracking-wide">
                Select Payment Method
              </label>
              <div className="grid grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('RAZORPAY_UPI')}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    paymentMethod === 'RAZORPAY_UPI'
                      ? 'border-[#175CFF] bg-[#EDF4FF] text-[#175CFF] ring-2 ring-[#175CFF]/20'
                      : 'border-[#DFE8F5] hover:border-gray-300 text-[#64748B]'
                  }`}
                >
                  <Smartphone className="w-5 h-5 mb-1 text-[#175CFF]" />
                  <div className="text-xs font-bold text-[#10213A]">UPI Apps</div>
                  <div className="text-[10px] text-[#64748B]">GPay, PhonePe, Paytm</div>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMethod('RAZORPAY_CARD')}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    paymentMethod === 'RAZORPAY_CARD'
                      ? 'border-[#175CFF] bg-[#EDF4FF] text-[#175CFF] ring-2 ring-[#175CFF]/20'
                      : 'border-[#DFE8F5] hover:border-gray-300 text-[#64748B]'
                  }`}
                >
                  <CreditCard className="w-5 h-5 mb-1 text-[#175CFF]" />
                  <div className="text-xs font-bold text-[#10213A]">Cards</div>
                  <div className="text-[10px] text-[#64748B]">Debit / Credit / RuPay</div>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMethod('RAZORPAY_NETBANKING')}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    paymentMethod === 'RAZORPAY_NETBANKING'
                      ? 'border-[#175CFF] bg-[#EDF4FF] text-[#175CFF] ring-2 ring-[#175CFF]/20'
                      : 'border-[#DFE8F5] hover:border-gray-300 text-[#64748B]'
                  }`}
                >
                  <Building className="w-5 h-5 mb-1 text-[#175CFF]" />
                  <div className="text-xs font-bold text-[#10213A]">Net Banking</div>
                  <div className="text-[10px] text-[#64748B]">50+ Indian Banks</div>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || parsedCoins <= 0 || buyingUnavailable}
              className="w-full py-3.5 px-4 rounded-xl bg-[#175CFF] hover:bg-[#123B9A] text-white font-bold text-sm shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {loading ? 'Generating Order...' : `Proceed to Pay ₹${totalInr}`}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>

        {/* Right: Order Summary Card (2 cols) */}
        <div className="md:col-span-2 bg-[#F7FAFF] border border-[#DFE8F5] rounded-2xl p-6 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <h3 className="font-bold text-sm text-[#10213A]">Order Summary</h3>
            <div className="space-y-2.5 text-xs text-[#64748B]">
              <div className="flex justify-between">
                <span>Quantity</span>
                <span className="font-bold text-[#10213A]">{parsedCoins.toFixed(2)} SI</span>
              </div>
              <div className="flex justify-between">
                <span>Rate per coin</span>
                <span className="font-bold text-[#10213A]">₹{buyPriceInr} INR</span>
              </div>
              <div className="flex justify-between">
                <span>Payment Gateway</span>
                <span className="font-bold text-[#10213A]">Razorpay Secured</span>
              </div>
              <div className="flex justify-between">
                <span>Processing Fee</span>
                <span className="font-bold text-[#15803D]">FREE</span>
              </div>
              <div className="border-t border-[#DFE8F5] pt-3 flex justify-between text-sm">
                <span className="font-bold text-[#10213A]">Total Amount</span>
                <span className="font-extrabold text-[#175CFF] text-base">₹{totalInr} INR</span>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-white border border-[#DFE8F5] space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#10213A]">
              <ShieldCheck className="w-4 h-4 text-[#15803D]" /> 256-bit Bank Grade Security
            </div>
            <p className="text-[11px] text-[#64748B] leading-relaxed">
              Upon successful payment, SIcoinX coins are automatically credited to your centralized digital wallet. An official transaction receipt is generated instantly.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
