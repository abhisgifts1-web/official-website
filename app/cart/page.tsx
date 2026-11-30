'use client';

import React, { useState, useEffect } from 'react';
import { FrameStockSettings } from '@/types';
import { INITIAL_SETTINGS } from '@/lib/data/settings';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Tag,
  ArrowLeft,
  AlertCircle,
} from 'lucide-react';
import { useCart } from '@/context/CartContext';

export default function CartPage() {
  const router = useRouter();
  const {
    items,
    subtotal,
    shippingFee,
    discountAmount,
    totalAmount,
    appliedCoupon,
    couponError,
    freeShippingThreshold,
    freeShippingProgress,
    removeFromCart,
    updateQuantity,
    applyCoupon,
    removeCoupon,
  } = useCart();

  const [couponInput, setCouponInput] = useState('');
  const [applying, setApplying] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [frameStock, setFrameStock] = useState<FrameStockSettings>(
    INITIAL_SETTINGS.frameStock || {
      gold: { name: 'Copper Rose Gold', inStock: true, stockCount: 850 },
      black: { name: 'Black', inStock: true, stockCount: 720 },
    }
  );

  useEffect(() => {
    fetch('/api/settings')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.settings?.frameStock) {
          setFrameStock(data.settings.frameStock);
        }
      })
      .catch(() => {});
  }, []);

  const outOfStockCartItems = items.filter((item) => {
    const text = `${item.finish || ''} ${item.customization?.frameType || ''}`.toLowerCase();
    const isGold = text.includes('gold');
    const isBlack = text.includes('black');
    if (isGold && (!frameStock.gold?.inStock || (frameStock.gold?.stockCount ?? 0) <= 0)) return true;
    if (isBlack && (!frameStock.black?.inStock || (frameStock.black?.stockCount ?? 0) <= 0)) return true;
    return false;
  });

  const hasOutOfStockFrame = outOfStockCartItems.length > 0;


  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponInput.trim()) return;
    setApplying(true);
    setStatusMessage(null);
    const result = await applyCoupon(couponInput);
    setApplying(false);
    setStatusMessage(result.message);
    if (result.success) setCouponInput('');
  };

  const amountNeeded = Math.max(0, freeShippingThreshold - subtotal);

  if (items.length === 0) {
    return (
      <div className="w-full max-w-[1760px] mx-auto px-4 sm:px-8 lg:px-12 xl:px-16 py-16 text-center space-y-6 bg-white min-h-[60vh] flex flex-col items-center justify-center">
        <div className="w-20 h-20 rounded-full bg-stone-100 flex items-center justify-center mx-auto text-stone-400">
          <ShoppingBag className="w-10 h-10" />
        </div>
        <div>
          <h1 className="font-serif font-bold text-2xl sm:text-3xl text-stone-900">Your Shopping Bag is Empty</h1>
          <p className="text-xs sm:text-sm text-stone-600 mt-2 max-w-md mx-auto">
            You haven’t added any wall art yet. Explore our sacred devotional and illuminated LED collections.
          </p>
        </div>
        <Link
          href="/shop"
          className="inline-flex items-center gap-2 bg-stone-900 hover:bg-stone-800 text-white font-semibold text-xs sm:text-sm px-8 py-3.5 rounded-full shadow-warm transition-colors"
        >
          <span>Explore All Artworks</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1760px] mx-auto px-4 sm:px-8 lg:px-12 xl:px-16 py-8 sm:py-12 space-y-8 bg-white text-stone-900">
      <div className="flex items-center justify-between border-b border-stone-200 pb-4">
        <div>
          <h1 className="font-serif font-bold text-2xl sm:text-3xl text-stone-900">Shopping Bag</h1>
          <p className="text-xs text-stone-500 mt-0.5">{items.length} unique artwork selections</p>
        </div>
        <Link href="/shop" className="text-xs font-semibold text-amber-700 hover:underline flex items-center gap-1">
          <ArrowLeft className="w-3.5 h-3.5" /> Continue Shopping
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* LEFT: Items List (8 cols) */}
        <div className="lg:col-span-8 bg-white rounded-3xl border border-stone-200 shadow-sm p-4 sm:p-6 divide-y divide-stone-200">
          {items.map((item) => (
            <div key={item.id} className="py-4 sm:py-6 flex gap-4 first:pt-0 last:pb-0">
              <img
                src={item.customization?.previewUrl || item.image}
                alt={item.title}
                className="w-20 h-20 sm:w-28 sm:h-28 object-cover rounded-2xl border border-stone-200 shrink-0"
              />

              <div className="flex-1 min-w-0 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/product/${item.slug}`}
                      className="font-serif font-bold text-sm sm:text-base text-stone-900 hover:text-amber-700 line-clamp-1"
                    >
                      {item.title}
                    </Link>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.id)}
                      className="text-stone-400 hover:text-red-600 transition-colors w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-lg hover:bg-red-50 cursor-pointer"
                      title="Remove"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="text-xs text-stone-600 mt-1 space-y-0.5">
                    <p>Size: <span className="font-semibold text-stone-900">{item.size}</span></p>
                    <p>Finish: <span className="font-semibold text-stone-900">{item.finish}</span></p>
                    {item.lighting && !item.lighting.includes('No Light') && (
                      <span className="inline-block bg-amber-100 text-amber-900 px-2 py-0.5 rounded text-[10px] font-bold mt-1">
                        ✨ LED Backlit
                      </span>
                    )}
                    {item.customization?.customText && (
                      <p className="text-amber-800 italic font-serif mt-1">
                        Inscription: &ldquo;{item.customization.customText}&rdquo;
                      </p>
                    )}
                    {item.customization?.photoUrls && item.customization.photoUrls.length > 1 && (
                      <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-900 border border-amber-300 px-2 py-0.5 rounded text-[10px] font-bold">
                          📸 {item.customization.photoUrls.length} Photos Attached
                        </span>
                        <div className="flex -space-x-1">
                          {item.customization.photoUrls.slice(0, 4).map((pUrl, idx) => (
                            <img
                              key={idx}
                              src={pUrl}
                              alt={`Thumb ${idx + 1}`}
                              className="w-5 h-5 rounded-full object-cover border border-amber-400 bg-stone-900"
                            />
                          ))}
                          {item.customization.photoUrls.length > 4 && (
                            <span className="w-5 h-5 rounded-full bg-stone-900 text-white text-[9px] font-bold flex items-center justify-center border border-amber-400">
                              +{item.customization.photoUrls.length - 4}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-stone-200 mt-2">
                  <div className="flex items-center border border-stone-300 rounded-xl bg-stone-50">
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.id, item.quantity - 1)}
                      className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center text-stone-700 hover:bg-stone-200 rounded-l-xl cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-3 text-xs font-bold text-stone-900 min-w-8 text-center">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.id, item.quantity + 1)}
                      className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center text-stone-700 hover:bg-stone-200 rounded-r-xl cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="text-right">
                    <span className="font-serif font-bold text-base sm:text-lg text-stone-900">
                      ₹{(item.unitPrice * item.quantity).toLocaleString('en-IN')}
                    </span>
                    {item.unitMrp > item.unitPrice && (
                      <span className="block text-xs text-stone-400 line-through">
                        ₹{(item.unitMrp * item.quantity).toLocaleString('en-IN')}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* RIGHT: Order Summary (4 cols) */}
        <div className="lg:col-span-4 bg-white p-6 sm:p-7 rounded-3xl border border-stone-200 shadow-sm space-y-5">
          <h3 className="font-serif font-bold text-lg text-stone-900 border-b border-stone-200 pb-3">
            Order Summary
          </h3>

          {/* Coupon Box */}
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-stone-900 block">
              Discount Coupon
            </label>
            {appliedCoupon ? (
              <div className="flex items-center justify-between bg-amber-50 border border-amber-300 text-stone-900 px-3 py-2 rounded-xl text-xs font-medium">
                <span className="flex items-center gap-1.5">
                  <Tag className="w-4 h-4 text-amber-600" />
                  <strong>{appliedCoupon.code}</strong> (-₹{discountAmount.toLocaleString('en-IN')})
                </span>
                <button
                  type="button"
                  onClick={removeCoupon}
                  className="text-xs text-red-600 hover:underline font-bold cursor-pointer"
                >
                  Remove
                </button>
              </div>
            ) : (
              <form onSubmit={handleApplyCoupon} className="flex gap-2">
                <input
                  type="text"
                  placeholder="WELCOME10 or ABHI500"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  className="flex-1 px-3 py-2 text-xs bg-white border border-stone-300 rounded-xl uppercase outline-none focus:border-amber-500 text-stone-900 font-medium"
                />
                <button
                  type="submit"
                  disabled={applying || !couponInput.trim()}
                  className="bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white text-xs font-semibold px-4 py-2 rounded-xl transition-colors cursor-pointer"
                >
                  {applying ? 'Checking...' : 'Apply'}
                </button>
              </form>
            )}
            {couponError && <p className="text-xs text-red-600">{couponError}</p>}
            {statusMessage && !couponError && <p className="text-xs text-stone-600">{statusMessage}</p>}
          </div>

          {/* Price Breakdown */}
          <div className="space-y-2 text-xs text-stone-600 pt-2 border-t border-stone-200">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="font-semibold text-stone-900">₹{subtotal.toLocaleString('en-IN')}</span>
            </div>

            {discountAmount > 0 && (
              <div className="flex justify-between text-amber-700 font-semibold">
                <span>Coupon Savings</span>
                <span>-₹{discountAmount.toLocaleString('en-IN')}</span>
              </div>
            )}

            <div className="flex justify-between text-base font-serif font-bold text-stone-900 pt-3 border-t border-stone-200">
              <span>Final Total</span>
              <span className="text-stone-900 font-serif font-extrabold text-lg">₹{totalAmount.toLocaleString('en-IN')}</span>
            </div>
          </div>

          <div className="space-y-2 pt-2">
            {hasOutOfStockFrame && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>
                  {outOfStockCartItems.length === 1
                    ? `An item in your cart has an Out of Stock frame finish (${outOfStockCartItems[0].title}). Please remove it to proceed.`
                    : 'Some items in your cart have an Out of Stock frame finish. Please remove them to proceed to checkout.'}
                </span>
              </div>
            )}

            <button
              type="button"
              disabled={hasOutOfStockFrame}
              onClick={() => {
                if (hasOutOfStockFrame) {
                  alert('Some items in your cart have an Out of Stock frame finish. Please remove them to proceed.');
                  return;
                }
                router.push('/checkout');
              }}
              className={`w-full py-3.5 rounded-xl text-sm flex items-center justify-center gap-2 uppercase tracking-wider ${
                hasOutOfStockFrame
                  ? 'bg-stone-200 text-stone-400 border border-stone-300 cursor-not-allowed shadow-none font-bold'
                  : 'btn-luxury-primary btn-shimmer-sweep btn-press-bounce group cursor-pointer shadow-md hover:shadow-xl transition-all duration-300'
              }`}
            >
              <span>{hasOutOfStockFrame ? 'Cannot Checkout (Out of Stock Frame)' : 'Proceed to Checkout'}</span>
              <ArrowRight className="w-4 h-4 text-stone-950 group-hover:translate-x-1.5 transition-transform duration-300 shrink-0" />
            </button>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-stone-500 text-center">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
              <span>Razorpay 256-Bit SSL Secure Checkout • Protective Packaging</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
