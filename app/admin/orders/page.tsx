'use client';

import React, { useState, useEffect } from 'react';
import {
  Search,
  Printer,
  Download,
  Camera,
  Eye,
  X,
  MessageCircle,
  ShoppingBag,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Sparkles,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { Order, OrderStatus, PaymentStatus } from '@/types';
import { getAdminOrderNotificationUrl } from '@/lib/whatsapp';
import { formatSizeWithSqFt } from '@/lib/utils/sizeFormat';

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  // Status update states
  const [updatingStatus, setUpdatingStatus] = useState<OrderStatus>('Confirmed');
  const [updatingPaymentStatus, setUpdatingPaymentStatus] = useState<PaymentStatus>('Pending');
  const [courierPartner, setCourierPartner] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);

  // Order deletion states
  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);
  const [deletingOrder, setDeletingOrder] = useState(false);

  const handleConfirmDeleteOrder = async () => {
    if (!orderToDelete) return;
    setDeletingOrder(true);
    try {
      const res = await fetch(`/api/orders/${orderToDelete.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setOrders((prev) => prev.filter((o) => o.id !== orderToDelete.id));
        if (selectedOrder?.id === orderToDelete.id) {
          setSelectedOrder(null);
        }
        setOrderToDelete(null);
      } else {
        alert(data.error || 'Failed to delete order');
      }
    } catch (err: any) {
      alert('Error deleting order: ' + (err.message || 'Network error'));
    } finally {
      setDeletingOrder(false);
    }
  };

  const fetchOrders = async () => {
    try {
      const res = await fetch(`/api/orders?t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.success) {
        setOrders(data.orders);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchOrders();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const searchParam = params.get('search');
      if (searchParam) setSearch(searchParam);
    }
  }, []);

  const handleOpenDetail = (order: Order) => {
    setSelectedOrder(order);
    setUpdatingStatus(order.orderStatus);
    setUpdatingPaymentStatus(order.paymentStatus || 'Pending');
    setCourierPartner(order.courierPartner || 'Direct Workshop Dispatch');
    setTrackingNumber(order.trackingNumber || '');
  };

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setSavingStatus(true);

    try {
      const res = await fetch(`/api/orders/${selectedOrder.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderStatus: updatingStatus,
          courierPartner,
          trackingNumber,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setSelectedOrder(data.order);
        await fetchOrders();
        alert(`✓ Order ${selectedOrder.id} status updated to "${updatingStatus}"!`);
      } else {
        alert('Failed to update order: ' + (data?.error || 'Server error'));
      }
    } catch {
      // ignore
    } finally {
      setSavingStatus(false);
    }
  };

  const handleExportCSV = () => {
    if (orders.length === 0) return;

    const headers = ['Order ID', 'Customer Name', 'Phone', 'City', 'Total Amount', 'Payment', 'Status', 'Date'];
    const rows = orders.map((o) => [
      o.id,
      `"${o.customer.fullName}"`,
      o.customer.mobile,
      `"${o.customer.city}"`,
      o.totalAmount,
      `${o.paymentMethod}-${o.paymentStatus}`,
      o.orderStatus,
      new Date(o.createdAt).toLocaleDateString('en-IN'),
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `abhi_gifts_orders_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const filtered = orders.filter((o) => {
    const matchesSearch =
      !search ||
      o.id.toLowerCase().includes(search.toLowerCase()) ||
      o.customer.fullName.toLowerCase().includes(search.toLowerCase()) ||
      o.customer.mobile.includes(search);
    const matchesStatus = statusFilter === 'All' || o.orderStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <AdminLayout>
      <div className="space-y-6 max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#141414] border border-[#2D2D2D] p-5 sm:p-6 rounded-3xl">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-full bg-[#FEE815]/15 border border-[#FEE815]/40 text-[#FFF04B] font-bold text-[10px] tracking-wider uppercase flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-[#FEE815]" />
                Fulfillment Operations
              </span>
            </div>
            <h1 className="font-serif font-bold text-2xl sm:text-3xl text-white">
              Customer Orders &amp; Fulfillment
            </h1>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Review customer delivery addresses, production stages, proof approvals, and update tracking details.
            </p>
          </div>

          <button
            type="button"
            onClick={handleExportCSV}
            className="bg-[#1E1E1E] hover:bg-[#262626] text-white border border-[#333333] font-semibold text-xs px-4 py-2.5 rounded-xl shadow-sm flex items-center gap-1.5 transition-colors self-start sm:self-auto cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#FEE815]" />
            <span>Export Orders to CSV</span>
          </button>
        </div>

        {/* Filter Toolbar */}
        <div className="bg-[#141414] p-4 rounded-2xl border border-[#2D2D2D] shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="relative w-full sm:w-80">
            <input
              type="text"
              placeholder="Search by Order ID, Name, Mobile..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#1A1A1A] border border-[#2D2D2D] rounded-xl outline-none focus:border-[#FEE815] text-white"
            />
            <Search className="w-3.5 h-3.5 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto pb-1">
            {['All', 'Confirmed', 'Framing & Production', 'Shipped', 'Delivered'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[#FEE815] text-black font-extrabold shadow-sm'
                    : 'bg-[#1A1A1A] border border-[#2D2D2D] text-[#D1D5DB] hover:bg-[#242424]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {/* Orders Table */}
        <div className="bg-[#141414] rounded-3xl border border-[#2D2D2D] shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-[#D1D5DB]">
              <thead className="bg-[#1C1C1E] text-[#A1A1AA] border-b border-[#2D2D2D] uppercase tracking-wider font-semibold text-[10px]">
                <tr>
                  <th className="py-3.5 px-4">Order ID</th>
                  <th className="py-3.5 px-4">Customer</th>
                  <th className="py-3.5 px-4">Items</th>
                  <th className="py-3.5 px-4">Total Amount</th>
                  <th className="py-3.5 px-4">Payment Method</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262626]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-[#A1A1AA] text-xs">
                      No customer orders match your search criteria.
                    </td>
                  </tr>
                ) : (
                  filtered.map((order) => {
                    const waLink = getAdminOrderNotificationUrl(order);

                    return (
                      <tr key={order.id} className="hover:bg-[#1A1A1A] transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-white">
                          #{order.id}
                          <span className="block text-[10px] text-[#A1A1AA] font-sans font-normal">
                            {new Date(order.createdAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-bold text-white">{order.customer.fullName}</p>
                          <p className="text-[11px] text-[#A1A1AA] font-mono">
                            {order.customer.mobile} • {order.customer.city}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 font-medium text-white">
                          {order.items.length} {order.items.length > 1 ? 'items' : 'item'}
                          <span className="text-[11px] text-[#A1A1AA] block truncate max-w-[180px]">
                            {order.items[0]?.selectedModel && (
                              <span className="text-amber-400 font-bold mr-1">[{order.items[0].selectedModel}]</span>
                            )}
                            {order.items[0]?.title}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-serif font-bold text-white text-sm">
                          ₹{order.totalAmount.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              order.paymentStatus === 'Paid'
                                ? 'bg-emerald-950/80 border border-emerald-500/40 text-emerald-300'
                                : 'bg-[#FEE815]/15 border border-[#FEE815]/40 text-[#FFF04B]'
                            }`}
                          >
                            {order.paymentMethod} • {order.paymentStatus}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="bg-[#242424] border border-[#333333] text-stone-200 px-2.5 py-1 rounded-full text-[10px] font-semibold">
                            {order.orderStatus}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <a
                              href={waLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 bg-emerald-900/60 hover:bg-emerald-800 border border-emerald-500/40 text-emerald-200 text-[10px] font-bold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                              title="Chat with Customer on WhatsApp"
                            >
                              <MessageCircle className="w-3 h-3 text-emerald-300" />
                              <span className="hidden sm:inline">WhatsApp</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => handleOpenDetail(order)}
                              className="bg-[#FEE815] hover:bg-[#FFF04B] text-black px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer"
                            >
                              Manage
                            </button>
                            <button
                              type="button"
                              onClick={() => setOrderToDelete(order)}
                              className="p-1.5 bg-rose-950/40 hover:bg-rose-900/70 border border-rose-500/30 text-rose-400 hover:text-rose-200 rounded-lg transition-colors cursor-pointer"
                              title={`Delete Order #${order.id} Permanently`}
                              aria-label={`Delete Order #${order.id}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Order Details & Status Updater Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm" onClick={() => setSelectedOrder(null)} />
          <div className="flex min-h-full items-center justify-center p-4">
            <div className="relative w-full max-w-4xl max-h-[92vh] overflow-y-auto bg-[#141414] border border-[#2D2D2D] text-white rounded-3xl shadow-2xl p-6 sm:p-8 z-10 space-y-6">
              <div className="flex items-center justify-between border-b border-[#2D2D2D] pb-4">
                <div>
                  <span className="font-mono font-bold text-lg text-white">Order #{selectedOrder.id}</span>
                  <p className="text-xs text-[#A1A1AA]">Placed on {new Date(selectedOrder.createdAt).toLocaleString('en-IN')}</p>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={getAdminOrderNotificationUrl(selectedOrder)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
                    title="Send Full Order Details & Status to Customer on WhatsApp"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp Customer</span>
                  </a>
                  <a
                    href={`/invoice/${selectedOrder.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#242424] hover:bg-[#2F2F2F] text-[#FEE815] border border-[#FEE815]/30 text-xs font-bold transition-all shadow-xs cursor-pointer"
                    title="Print Professional Tax Invoice"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Invoice</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(null)}
                    className="p-1 text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Status Update Form */}
              <form onSubmit={handleUpdateStatus} className="bg-[#1A1A1A] p-4 rounded-2xl border border-[#2D2D2D] space-y-3 text-xs">
                <h4 className="font-bold text-[#FFF04B] uppercase tracking-wider flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#FEE815]" />
                  Update Fulfillment &amp; Transit Status
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[#D1D5DB] font-semibold block mb-1">Production Stage</label>
                    <select
                      value={updatingStatus}
                      onChange={(e) => setUpdatingStatus(e.target.value as OrderStatus)}
                      className="w-full px-3 py-2 bg-[#242424] border border-[#333333] rounded-xl outline-none font-bold text-white text-xs"
                    >
                      <option value="Confirmed">Confirmed</option>
                      <option value="Framing & Production">Framing &amp; Production</option>
                      <option value="Quality Checked">Quality Checked</option>
                      <option value="Shipped">Shipped</option>
                      <option value="Out for Delivery">Out for Delivery</option>
                      <option value="Delivered">Delivered</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[#D1D5DB] font-semibold block mb-1">Dispatch / Logistics</label>
                    <input
                      type="text"
                      placeholder="e.g. Workshop Logistics / BlueDart"
                      value={courierPartner}
                      onChange={(e) => setCourierPartner(e.target.value)}
                      className="w-full px-3 py-2 bg-[#242424] border border-[#333333] rounded-xl outline-none text-white text-xs"
                    />
                  </div>

                  <div>
                    <label className="text-[#D1D5DB] font-semibold block mb-1">Tracking Number (AWB)</label>
                    <input
                      type="text"
                      placeholder="e.g. AGY-HYD-998811"
                      value={trackingNumber}
                      onChange={(e) => setTrackingNumber(e.target.value)}
                      className="w-full px-3 py-2 bg-[#242424] border border-[#333333] rounded-xl outline-none font-mono text-white text-xs"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={savingStatus}
                    className="bg-[#FEE815] hover:bg-[#FFF04B] text-black font-extrabold text-xs px-5 py-2 rounded-xl transition-all shadow-sm cursor-pointer"
                  >
                    {savingStatus ? 'Saving...' : 'Update Order Status'}
                  </button>
                </div>
              </form>

              {/* Customer Delivery Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="bg-[#1A1A1A] p-4 rounded-xl border border-[#2D2D2D] space-y-1">
                  <span className="font-bold text-white block mb-1">Delivery Destination</span>
                  <p className="font-semibold text-white">{selectedOrder.customer.fullName}</p>
                  <p className="text-[#D1D5DB]">{selectedOrder.customer.streetAddress}</p>
                  {selectedOrder.customer.apartment && (
                    <p className="text-[#A1A1AA]">{selectedOrder.customer.apartment}</p>
                  )}
                  <p className="text-[#D1D5DB]">
                    {selectedOrder.customer.city}, {selectedOrder.customer.state} - {selectedOrder.customer.pincode}
                  </p>
                  <div className="flex items-center gap-2 mt-3 pt-2 border-t border-[#2D2D2D]">
                    <div className="text-[#A1A1AA] font-mono text-[11px] leading-snug">
                      <span>Phone: {selectedOrder.customer.mobile}</span>
                      {selectedOrder.customer.secondaryMobile && (
                        <span className="block text-[#888888] text-[10px]">Alt: {selectedOrder.customer.secondaryMobile}</span>
                      )}
                    </div>
                    <a
                      href={getAdminOrderNotificationUrl(selectedOrder)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold transition-colors ml-auto cursor-pointer"
                      title="Send Detailed WhatsApp Order Update to Customer"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </a>
                  </div>
                </div>

                <div className="bg-[#1A1A1A] p-4 rounded-xl border border-[#2D2D2D] space-y-1.5">
                  <span className="font-bold text-white block mb-1">Order &amp; Payment Summary</span>
                  <p className="text-[#D1D5DB]">Payment Method: <strong className="text-white">{selectedOrder.paymentMethod}</strong></p>
                  <p className="text-[#D1D5DB]">Payment Status: <strong className="text-emerald-400">{selectedOrder.paymentStatus}</strong></p>
                  <p className="text-[#D1D5DB]">Store Delivery: <strong className="text-white">₹0 (Zero Charges Active)</strong></p>
                  <p className="font-serif font-bold text-base text-[#FFF04B] pt-1">
                    Total: ₹{selectedOrder.totalAmount.toLocaleString('en-IN')}
                  </p>
                  {selectedOrder.notes && (
                    <p className="text-[11px] text-[#FEE815] italic pt-1">Notes: &ldquo;{selectedOrder.notes}&rdquo;</p>
                  )}
                </div>
              </div>

              {/* Ordered items */}
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white text-sm flex items-center gap-2">
                    <ShoppingBag className="w-4 h-4 text-[#FEE815]" />
                    <span>Artworks &amp; Custom Frames Ordered ({selectedOrder.items.length})</span>
                  </span>
                  <span className="text-[11px] text-stone-400">
                    Workshop Production &amp; Printing Specifications
                  </span>
                </div>

                <div className="space-y-4">
                  {selectedOrder.items.map((it, itemIndex) => {
                    const allPhotos: string[] = [];
                    if (it.customization?.photoUrls && it.customization.photoUrls.length > 0) {
                      allPhotos.push(...it.customization.photoUrls);
                    } else if (it.customization?.previewUrl) {
                      allPhotos.push(it.customization.previewUrl);
                    } else if (it.image) {
                      allPhotos.push(it.image);
                    }

                    const isCustomUploaded =
                      Boolean(it.customization?.previewUrl) ||
                      Boolean(it.customization?.photoUrls?.length) ||
                      it.title.toLowerCase().includes('custom photo') ||
                      it.variantId?.toLowerCase().includes('custom');

                    return (
                      <div
                        key={it.id || itemIndex}
                        className="bg-[#1A1A1A] border border-[#2D2D2D] hover:border-amber-500/40 rounded-2xl p-4 sm:p-5 space-y-3.5 transition-all"
                      >
                        {/* Header: Title and Price */}
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 border-b border-[#262626] pb-3">
                          <div className="space-y-1 min-w-0">
                            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-400 block">
                              Item #{itemIndex + 1} • {it.slug || it.productId || 'Custom Frame'}
                            </span>
                            <h4 className="font-serif font-bold text-white text-sm sm:text-base leading-snug">
                              {it.title}
                            </h4>
                          </div>
                          <div className="text-left sm:text-right shrink-0">
                            <span className="font-serif font-extrabold text-base sm:text-lg text-[#FEE815] block">
                              ₹{(it.unitPrice * it.quantity).toLocaleString('en-IN')}
                            </span>
                            <span className="text-[11px] text-stone-400 font-mono">
                              ₹{it.unitPrice.toLocaleString('en-IN')} × {it.quantity} {it.quantity > 1 ? 'pieces' : 'piece'}
                            </span>
                          </div>
                        </div>

                        {/* Specifications & Variant Details Grid */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                          {/* Dimensions & Size */}
                          <div className="bg-[#242424] border border-[#333333] rounded-xl p-2.5">
                            <span className="text-[10px] text-stone-400 block uppercase font-mono tracking-wider">
                              Frame Size
                            </span>
                            <span className="font-bold text-amber-200 text-xs mt-0.5 block">
                              {formatSizeWithSqFt(it.size)}
                            </span>
                          </div>

                          {/* Finish & Material */}
                          <div className="bg-[#242424] border border-[#333333] rounded-xl p-2.5">
                            <span className="text-[10px] text-stone-400 block uppercase font-mono tracking-wider">
                              Material Finish
                            </span>
                            <span className="font-semibold text-white text-xs mt-0.5 block">
                              {it.finish || 'Acrylic Ultra-Gloss'}
                            </span>
                          </div>

                          {/* Lighting / Backlight */}
                          <div className="bg-[#242424] border border-[#333333] rounded-xl p-2.5">
                            <span className="text-[10px] text-stone-400 block uppercase font-mono tracking-wider">
                              Lighting Type
                            </span>
                            <span
                              className={`font-semibold text-xs mt-0.5 block ${
                                it.lighting && !it.lighting.includes('No Light')
                                  ? 'text-amber-300'
                                  : 'text-stone-300'
                              }`}
                            >
                              {it.lighting || 'Pure Art (No Light)'}
                            </span>
                          </div>

                          {/* Shape / Orientation / Model */}
                          <div className="bg-[#242424] border border-[#333333] rounded-xl p-2.5">
                            <span className="text-[10px] text-stone-400 block uppercase font-mono tracking-wider">
                              Orientation / Model
                            </span>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              {it.selectedModel && (
                                <span className="text-amber-300 font-bold font-mono text-[11px] bg-amber-950 px-1.5 py-0.5 rounded border border-amber-600/40">
                                  Model {it.selectedModel}
                                </span>
                              )}
                              <span className="font-semibold text-white text-xs capitalize">
                                {it.shape || it.customization?.orientation || 'Standard'}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Custom Inscription if provided */}
                        {it.customization?.customText && (
                          <div className="bg-[#FEE815]/10 border border-[#FEE815]/30 rounded-xl p-3 flex items-start gap-2.5">
                            <span className="text-[#FEE815] font-bold text-xs uppercase tracking-wider shrink-0 mt-0.5">
                              ✍️ Customer Inscription:
                            </span>
                            <span className="text-white font-serif italic text-xs font-semibold leading-relaxed">
                              &ldquo;{it.customization.customText}&rdquo;
                            </span>
                          </div>
                        )}

                        {/* Special Instructions / Dimensions if provided */}
                        {it.customization?.specialInstructions && (
                          <div className="bg-[#141414] border border-[#2D2D2D] rounded-xl p-3 space-y-1">
                            <span className="text-stone-400 font-semibold block text-[11px]">
                              📋 Customizer Production Notes:
                            </span>
                            <p className="font-mono text-[11px] text-amber-200/90 leading-relaxed">
                              {it.customization.specialInstructions}
                            </p>
                          </div>
                        )}

                        {/* Uploaded Customer Photos Section */}
                        <div className="bg-[#141414] border border-[#2D2D2D] rounded-xl p-3 sm:p-4 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-white flex items-center gap-1.5">
                              <Camera className="w-3.5 h-3.5 text-amber-400" />
                              <span>
                                {isCustomUploaded
                                  ? `Customer Uploaded Photo${allPhotos.length > 1 ? `s (${allPhotos.length})` : ''} for Printing`
                                  : 'Artwork Image Reference'}
                              </span>
                            </span>
                            <span className="text-[10px] text-stone-400 font-mono">
                              Click photo or button to view / download full-res
                            </span>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                            {allPhotos.map((photoUrl, pIdx) => {
                              const isDataUrl = photoUrl.startsWith('data:');
                              return (
                                <div
                                  key={pIdx}
                                  className="relative group bg-[#1F1F1F] border border-[#333333] hover:border-amber-400 rounded-xl overflow-hidden flex flex-col justify-between transition-all"
                                >
                                  <div className="relative aspect-square w-full bg-stone-900 overflow-hidden">
                                    <img
                                      src={photoUrl}
                                      alt={`Artwork Photo ${pIdx + 1}`}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    />
                                    <span className="absolute top-1.5 left-1.5 bg-stone-900/85 text-amber-300 font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border border-amber-400/40">
                                      #{pIdx + 1}
                                    </span>
                                  </div>

                                  <div className="p-2 bg-[#1A1A1A] border-t border-[#262626] flex items-center justify-between gap-1">
                                    <a
                                      href={photoUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="flex-1 inline-flex items-center justify-center gap-1 bg-[#262626] hover:bg-stone-700 text-stone-200 text-[10px] font-bold py-1 px-2 rounded-lg transition-colors cursor-pointer"
                                      title="Open Full Resolution in New Tab"
                                    >
                                      <Eye className="w-3 h-3 text-amber-400" />
                                      <span>View</span>
                                    </a>

                                    {!isDataUrl && (
                                      <a
                                        href={photoUrl}
                                        download={`order-${selectedOrder.id}-photo-${pIdx + 1}.jpg`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center justify-center p-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 rounded-lg transition-colors cursor-pointer"
                                        title="Download Photo"
                                      >
                                        <Download className="w-3 h-3" />
                                      </a>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Modal Footer with Permanent Deletion Action */}
                <div className="flex items-center justify-between pt-4 border-t border-[#2D2D2D]">
                  <button
                    type="button"
                    onClick={() => setOrderToDelete(selectedOrder)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-rose-950/50 hover:bg-rose-900/80 border border-rose-500/40 text-rose-300 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                    <span>Delete Order Permanently</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(null)}
                    className="px-4 py-2 bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {orderToDelete && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm" onClick={() => !deletingOrder && setOrderToDelete(null)} />
          <div className="flex min-h-full items-center justify-center p-4">
            <div className="relative w-full max-w-md bg-[#141414] border border-[#2D2D2D] rounded-3xl p-6 sm:p-7 text-white shadow-2xl z-10 space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-950/70 border border-rose-500/40 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5 text-rose-400" />
                </div>
                <div>
                  <h3 className="font-serif font-bold text-base text-white">Permanently Delete Order?</h3>
                  <p className="text-xs text-stone-400 font-mono">Order #{orderToDelete.id}</p>
                </div>
              </div>

              <div className="bg-[#1A1A1A] p-3.5 rounded-2xl border border-[#2D2D2D] space-y-1.5 text-xs text-stone-300">
                <div className="flex justify-between">
                  <span className="text-stone-500">Customer:</span>
                  <span className="font-semibold text-white">{orderToDelete.customer?.fullName || 'Guest'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Phone:</span>
                  <span className="font-mono text-stone-200">{orderToDelete.customer?.mobile}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Amount:</span>
                  <span className="font-bold text-[#FFF04B]">₹{Number(orderToDelete.totalAmount).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Status:</span>
                  <span className="font-semibold text-stone-200">{orderToDelete.orderStatus}</span>
                </div>
              </div>

              <div className="bg-rose-950/30 border border-rose-500/30 rounded-xl p-3 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <p className="text-[11px] text-rose-300 leading-relaxed">
                  This will permanently delete this order and customer record from MongoDB Atlas and server storage. This action cannot be undone.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={deletingOrder}
                  onClick={() => setOrderToDelete(null)}
                  className="px-4 py-2 text-xs font-semibold text-stone-300 hover:text-white bg-stone-800 hover:bg-stone-700 rounded-xl transition cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingOrder}
                  onClick={handleConfirmDeleteOrder}
                  className="px-5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {deletingOrder ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Deleting...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Yes, Delete Permanently</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
