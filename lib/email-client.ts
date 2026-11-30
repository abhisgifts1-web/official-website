import { Order } from '@/types';

export const WEB3FORMS_ACCESS_KEY =
  process.env.NEXT_PUBLIC_WEB3FORMS_ACCESS_KEY || '3d2df2fa-199a-4de2-bd42-e6b9686a8ade';

/**
 * Dispatches an automated email notification to admin via Web3Forms directly from the client side.
 * Web3Forms receives the submission and instantly routes the full customer & order details to the admin's inbox.
 */
export async function sendWeb3FormsOrderNotification(order: Order | any) {
  if (!order || !order.customer) {
    console.warn('Cannot dispatch Web3Forms notification: order or customer details missing.');
    return null;
  }

  // Prevent duplicate sends for the same order in the same browser session
  const sentKey = `web3forms_sent_${order.id || order.orderId}`;
  if (typeof window !== 'undefined' && sessionStorage.getItem(sentKey)) {
    console.log('Web3Forms notification already dispatched for order:', order.id);
    return { success: true, cached: true };
  }

  try {
    const customer = order.customer;
    const cleanPhone = (customer.mobile || '').replace(/[^0-9]/g, '');
    const siteUrl = typeof window !== 'undefined' ? window.location.origin : 'https://abhigifts.com';

    // Format list of ordered artworks with specifications
    const items = Array.isArray(order.items) ? order.items : [];
    const itemsSummary = items
      .map((item: any, idx: number) => {
        let text = `${idx + 1}. ${item.title || 'Custom Acrylic Frame'}\n   • Size: ${item.size || 'Standard'}\n   • Finish: ${item.finish || 'Standard'}`;
        if (item.lighting) {
          text += `\n   • Lighting: ${item.lighting}`;
        }
        text += `\n   • Quantity: ${item.quantity || 1}\n   • Price: ₹${((item.unitPrice || 0) * (item.quantity || 1)).toLocaleString('en-IN')}`;

        if (item.customization?.customText) {
          text += `\n   • Inscription: "${item.customization.customText}"`;
        }

        const photoUrls = item.customization?.photoUrls || (item.customization?.previewUrl ? [item.customization.previewUrl] : []);
        if (photoUrls.length > 0) {
          text += `\n   📸 Photos: ${photoUrls.join(' , ')}`;
        }

        return text;
      })
      .join('\n\n');

    const addressParts = [
      customer.streetAddress,
      customer.apartment,
      customer.landmark ? `Landmark: ${customer.landmark}` : '',
      `${customer.city || 'Hyderabad'}, ${customer.state || 'Telangana'} - ${customer.pincode || ''}`,
    ].filter(Boolean);

    const fullAddress = addressParts.join(', ');

    const payload: Record<string, string> = {
      access_key: WEB3FORMS_ACCESS_KEY,
      subject: `🛍️ New Order #${order.id} (₹${(order.totalAmount || 0).toLocaleString('en-IN')}) - ${customer.fullName}`,
      from_name: "Abhi's Gifts Storefront",
      name: customer.fullName,
      email: customer.email || 'orders@abhigifts.com',
      phone: customer.mobile,
      Order_ID: `#${order.id}`,
      Customer_Name: customer.fullName,
      Phone_Number: customer.mobile,
      Alternate_Phone: customer.secondaryMobile || 'None',
      Customer_Email: customer.email || 'Not provided',
      Delivery_Address: fullAddress,
      Amount_Paid: `₹${(order.totalAmount || 0).toLocaleString('en-IN')} (${(order.paymentStatus || 'Paid').toUpperCase()} via ${order.paymentMethod || 'Razorpay'})`,
      Payment_ID: order.razorpayPaymentId || 'Verified via Razorpay',
      Razorpay_Order_ID: order.razorpayOrderId || 'N/A',
      Order_Notes: order.notes || 'None',
      Dashboard_Link: `${siteUrl}/admin/orders?search=${encodeURIComponent(order.id)}`,
      WhatsApp_Chat: cleanPhone ? `https://wa.me/91${cleanPhone.slice(-10)}` : 'N/A',
      Items_Summary: itemsSummary,
      message: `🎉 NEW ORDER RECEIVED & PAYMENT CONFIRMED\n\n` +
        `===================================\n` +
        `ORDER ID: #${order.id}\n` +
        `AMOUNT PAID: ₹${(order.totalAmount || 0).toLocaleString('en-IN')} (${order.paymentStatus || 'Paid'})\n` +
        `PAYMENT ID: ${order.razorpayPaymentId || 'Razorpay'}\n` +
        `===================================\n\n` +
        `CUSTOMER DETAILS:\n` +
        `• Name: ${customer.fullName}\n` +
        `• Phone: ${customer.mobile}${customer.secondaryMobile ? ` (Alt: ${customer.secondaryMobile})` : ''}\n` +
        `• Email: ${customer.email || 'Not provided'}\n` +
        `• Address: ${fullAddress}\n` +
        (order.notes ? `• Customer Notes: "${order.notes}"\n` : '') +
        `\n===================================\n` +
        `ORDERED ARTWORKS (${items.length}):\n` +
        `${itemsSummary}\n\n` +
        `===================================\n` +
        `QUICK ACTIONS:\n` +
        `• View in Admin Dashboard: ${siteUrl}/admin/orders?search=${encodeURIComponent(order.id)}\n` +
        (cleanPhone ? `• Message on WhatsApp: https://wa.me/91${cleanPhone.slice(-10)}\n` : '') +
        `• Call Customer: tel:${customer.mobile}`,
    };

    const res = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (data.success) {
      if (typeof window !== 'undefined') {
        sessionStorage.setItem(sentKey, 'true');
      }
      console.log('✅ Web3Forms new order email notification delivered to admin successfully:', data);
    } else {
      console.warn('Web3Forms returned unsuccessful response:', data);
    }
    return data;
  } catch (err: any) {
    console.error('Failed to dispatch Web3Forms notification:', err);
    return null;
  }
}
