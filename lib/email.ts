import nodemailer from 'nodemailer';
import { Order } from '@/types';
import { INITIAL_SETTINGS } from '@/lib/data/settings';
import fs from 'fs';
import path from 'path';

export interface EmailSendResult {
  success: boolean;
  delivered: boolean;
  message: string;
  error?: string;
  simulated?: boolean;
}

// Destination email for admin notifications
export function getAdminNotificationEmails(): string[] {
  const envEmail = process.env.ADMIN_NOTIFICATION_EMAIL || process.env.ADMIN_EMAIL;
  if (envEmail && envEmail.trim()) {
    return envEmail.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  }
  const storeEmail = INITIAL_SETTINGS.supportEmail || 'abhisgifts@gmail.com';
  const defaultAdmin = 'admin@abhigifts.com';
  return Array.from(new Set([storeEmail.toLowerCase(), defaultAdmin.toLowerCase()]));
}

// Create nodemailer transporter if SMTP configured
function getSmtpTransporter() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER || process.env.EMAIL_USER;
  const pass = process.env.SMTP_PASS || process.env.EMAIL_PASS;
  const port = Number(process.env.SMTP_PORT) || 465;
  const secure = process.env.SMTP_SECURE !== undefined ? process.env.SMTP_SECURE === 'true' : port === 465;

  if (!host || !user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    tls: {
      rejectUnauthorized: false,
    },
  });
}

// Persist notification locally so admin can see audit trail
function recordNotificationLocally(type: string, data: any) {
  try {
    const filePath = path.join(process.cwd(), 'lib/data/persistedNotifications.json');
    let list: any[] = [];
    if (fs.existsSync(filePath)) {
      try {
        list = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      } catch {
        list = [];
      }
    }
    list.unshift({
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type,
      createdAt: new Date().toISOString(),
      ...data,
    });
    // Keep last 100 notifications
    list = list.slice(0, 100);
    fs.writeFileSync(filePath, JSON.stringify(list, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not write persisted notification:', err);
  }
}

/**
 * Builds the HTML content for Admin Order Notification
 */
export function buildAdminOrderNotificationHtml(order: Order, siteUrl: string): string {
  const customer = order.customer;
  const cleanPhone = (customer.mobile || '').replace(/[^0-9]/g, '');
  const waLink = cleanPhone ? `https://wa.me/91${cleanPhone.slice(-10)}?text=${encodeURIComponent(`Hello ${customer.fullName}, thank you for your order #${order.id} on Abhi's Gifts!`)}` : '#';
  const dashboardLink = `${siteUrl}/admin/orders?search=${encodeURIComponent(order.id)}`;

  const itemsHtml = order.items
    .map((item, idx) => {
      const customPhotoUrls = item.customization?.photoUrls || (item.customization?.previewUrl ? [item.customization.previewUrl] : []);
      const photosListHtml = customPhotoUrls.length > 0
        ? `<div style="margin-top: 8px; padding: 8px; background: #fafafa; border: 1px dashed #d1d5db; border-radius: 6px;">
            <strong style="font-size: 11px; color: #4b5563;">📸 Customer Uploaded Photos (${customPhotoUrls.length}):</strong>
            <div style="margin-top: 4px;">
              ${customPhotoUrls
                .map((u, pIdx) => {
                  const fullUrl = u.startsWith('http') ? u : `${siteUrl}${u.startsWith('/') ? '' : '/'}${u}`;
                  return `<a href="${fullUrl}" target="_blank" style="display: inline-block; margin-right: 8px; margin-bottom: 4px; font-size: 11px; color: #b45309; font-weight: bold; text-decoration: underline;">Photo #${pIdx + 1} (Click to View)</a>`;
                })
                .join('')}
            </div>
          </div>`
        : '';

      return `
        <tr style="border-bottom: 1px solid #e5e7eb;">
          <td style="padding: 12px; font-size: 13px; color: #111827; vertical-align: top;">
            <strong>${idx + 1}. ${item.title}</strong>
            <div style="font-size: 11px; color: #6b7280; margin-top: 2px;">
              <span><strong>Size:</strong> ${item.size}</span> | 
              <span><strong>Finish:</strong> ${item.finish || 'Standard'}</span>
              ${item.lighting ? ` | <span><strong>Lighting:</strong> ${item.lighting}</span>` : ''}
            </div>
            ${item.customization?.customText ? `<div style="font-size: 11px; color: #92400e; margin-top: 2px;"><strong>Inscription:</strong> "${item.customization.customText}"</div>` : ''}
            ${photosListHtml}
          </td>
          <td style="padding: 12px; font-size: 13px; text-align: center; color: #374151; vertical-align: top;">
            ${item.quantity}
          </td>
          <td style="padding: 12px; font-size: 13px; text-align: right; font-weight: bold; color: #111827; vertical-align: top;">
            ₹${(item.unitPrice * item.quantity).toLocaleString('en-IN')}
          </td>
        </tr>
      `;
    })
    .join('');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <title>New Order #${order.id}</title>
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f3f4f6; margin: 0; padding: 20px 0; color: #1f2937;">
        <div style="max-width: 650px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.08); border: 1px solid #e5e7eb;">
          
          <!-- Brand Header -->
          <div style="background: #121212; padding: 28px 24px; text-align: center; border-bottom: 3px solid #FEE815;">
            <h1 style="color: #ffffff; margin: 0 0 6px 0; font-size: 22px; letter-spacing: 0.5px;">ABHI'S GIFTS</h1>
            <p style="color: #FEE815; margin: 0; font-size: 13px; font-weight: bold; letter-spacing: 1.5px; text-transform: uppercase;">
              🎉 New Customer Order Received
            </p>
          </div>

          <!-- Order Summary Badge -->
          <div style="padding: 24px; background: #fefce8; border-bottom: 1px solid #fef08a;">
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
              <div>
                <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #854d0e; font-weight: bold;">Order Reference</span>
                <div style="font-size: 20px; font-weight: 800; color: #713f12; margin-top: 2px;">#${order.id}</div>
              </div>
              <div style="text-align: right;">
                <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #854d0e; font-weight: bold;">Amount Paid</span>
                <div style="font-size: 20px; font-weight: 800; color: #15803d; margin-top: 2px;">₹${order.totalAmount.toLocaleString('en-IN')}</div>
              </div>
            </div>
            
            <div style="margin-top: 14px; padding-top: 12px; border-top: 1px dashed #facc15; font-size: 12px; color: #713f12;">
              <span><strong>Payment Status:</strong> <span style="background: #dcfce7; color: #166534; padding: 2px 8px; border-radius: 12px; font-weight: bold;">${order.paymentStatus.toUpperCase()} (${order.paymentMethod})</span></span>
              ${order.razorpayPaymentId ? `<span style="margin-left: 12px;"><strong>Payment ID:</strong> <code style="background: #ffffff; padding: 1px 6px; border-radius: 4px;">${order.razorpayPaymentId}</code></span>` : ''}
            </div>
          </div>

          <!-- Customer & Shipping Details -->
          <div style="padding: 24px; border-bottom: 1px solid #e5e7eb;">
            <h2 style="margin: 0 0 16px 0; font-size: 14px; text-transform: uppercase; letter-spacing: 1px; color: #111827; border-left: 4px solid #FEE815; padding-left: 10px;">
              👤 Customer & Delivery Information
            </h2>
            <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
              <tr>
                <td style="padding: 6px 0; color: #6b7280; width: 140px;"><strong>Full Name:</strong></td>
                <td style="padding: 6px 0; color: #111827; font-weight: bold;">${customer.fullName}</td>
              </tr>
              <tr>
                <td style="padding: 6px 0; color: #6b7280;"><strong>Mobile Number:</strong></td>
                <td style="padding: 6px 0; color: #111827;">
                  <a href="tel:${customer.mobile}" style="color: #1e40af; font-weight: bold; text-decoration: none;">${customer.mobile}</a>
                  ${customer.secondaryMobile ? ` | <a href="tel:${customer.secondaryMobile}" style="color: #4b5563; text-decoration: none;">Alt: ${customer.secondaryMobile}</a>` : ''}
                </td>
              </tr>
              <tr>
                <td style="padding: 6px 0; color: #6b7280;"><strong>Email Address:</strong></td>
                <td style="padding: 6px 0; color: #111827;">
                  ${customer.email ? `<a href="mailto:${customer.email}" style="color: #1e40af; text-decoration: none;">${customer.email}</a>` : '<span style="color: #9ca3af;">Not provided</span>'}
                </td>
              </tr>
              <tr>
                <td style="padding: 6px 0; color: #6b7280; vertical-align: top;"><strong>Shipping Address:</strong></td>
                <td style="padding: 6px 0; color: #111827; line-height: 1.5;">
                  ${customer.streetAddress}${customer.apartment ? `, ${customer.apartment}` : ''}
                  ${customer.landmark ? `<br><span style="color: #6b7280; font-size: 12px;">Landmark: ${customer.landmark}</span>` : ''}
                  <br><strong>${customer.city}, ${customer.state} - ${customer.pincode}</strong>
                </td>
              </tr>
              ${order.notes ? `
              <tr>
                <td style="padding: 6px 0; color: #6b7280; vertical-align: top;"><strong>Order Notes:</strong></td>
                <td style="padding: 6px 0; color: #92400e; font-style: italic;">"${order.notes}"</td>
              </tr>` : ''}
            </table>

            <!-- Quick Action Buttons -->
            <div style="margin-top: 18px; display: flex; gap: 10px; flex-wrap: wrap;">
              <a href="${waLink}" target="_blank" style="display: inline-block; background: #25D366; color: #ffffff; text-decoration: none; padding: 9px 16px; border-radius: 8px; font-size: 12px; font-weight: bold;">
                💬 Message on WhatsApp
              </a>
              <a href="tel:${customer.mobile}" style="display: inline-block; background: #3b82f6; color: #ffffff; text-decoration: none; padding: 9px 16px; border-radius: 8px; font-size: 12px; font-weight: bold;">
                📞 Call Customer
              </a>
              <a href="${dashboardLink}" target="_blank" style="display: inline-block; background: #111827; color: #FEE815; text-decoration: none; padding: 9px 16px; border-radius: 8px; font-size: 12px; font-weight: bold;">
                ⚡ Open in Dashboard
              </a>
            </div>
          </div>

          <!-- Ordered Items Table -->
          <div style="padding: 24px; border-bottom: 1px solid #e5e7eb;">
            <h2 style="margin: 0 0 16px 0; font-size: 14px; text-transform: uppercase; letter-spacing: 1px; color: #111827; border-left: 4px solid #FEE815; padding-left: 10px;">
              🖼️ Ordered Products (${order.items.length})
            </h2>
            <table style="width: 100%; border-collapse: collapse;">
              <thead>
                <tr style="background: #f9fafb; border-bottom: 2px solid #e5e7eb; font-size: 11px; text-transform: uppercase; color: #6b7280;">
                  <th style="padding: 8px 12px; text-align: left;">Item &amp; Specifications</th>
                  <th style="padding: 8px 12px; text-align: center; width: 60px;">Qty</th>
                  <th style="padding: 8px 12px; text-align: right; width: 100px;">Total</th>
                </tr>
              </thead>
              <tbody>
                ${itemsHtml}
              </tbody>
            </table>

            <!-- Pricing Breakdown -->
            <div style="margin-top: 16px; border-top: 2px solid #e5e7eb; padding-top: 12px;">
              <table style="width: 100%; font-size: 12px; color: #4b5563;">
                <tr>
                  <td style="padding: 3px 0;">Subtotal:</td>
                  <td style="padding: 3px 0; text-align: right;">₹${order.subtotal.toLocaleString('en-IN')}</td>
                </tr>
                ${order.discountAmount ? `
                <tr style="color: #16a34a;">
                  <td style="padding: 3px 0;">Coupon Discount (${order.couponCode || 'PROMO'}):</td>
                  <td style="padding: 3px 0; text-align: right;">-₹${order.discountAmount.toLocaleString('en-IN')}</td>
                </tr>` : ''}
                <tr>
                  <td style="padding: 3px 0;">Shipping Fee:</td>
                  <td style="padding: 3px 0; text-align: right; color: #16a34a; font-weight: bold;">FREE</td>
                </tr>
                <tr style="font-size: 15px; font-weight: bold; color: #111827; border-top: 1px solid #e5e7eb;">
                  <td style="padding: 8px 0;">Grand Total Paid:</td>
                  <td style="padding: 8px 0; text-align: right; color: #15803d;">₹${order.totalAmount.toLocaleString('en-IN')}</td>
                </tr>
              </table>
            </div>
          </div>

          <!-- Footer -->
          <div style="background: #f9fafb; padding: 18px 24px; text-align: center; font-size: 11px; color: #9ca3af; border-top: 1px solid #e5e7eb;">
            <p style="margin: 0 0 4px 0;">Abhi's Gifts Workshop &amp; Studio • Hyderabad, Telangana</p>
            <p style="margin: 0;">This is an automated notification from your Abhi's Gifts Storefront.</p>
          </div>
        </div>
      </body>
    </html>
  `;
}

/**
 * Sends order notification email to admin email addresses
 */
export async function sendAdminOrderNotificationEmail(order: Order): Promise<EmailSendResult> {
  const recipients = getAdminNotificationEmails();
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://abhigifts.com').replace(/\/$/, '');
  const subject = `🛍️ New Order #${order.id} (₹${order.totalAmount.toLocaleString('en-IN')}) - ${order.customer.fullName}`;
  const html = buildAdminOrderNotificationHtml(order, siteUrl);

  console.log(`\n======================================================`);
  console.log(`[ORDER NOTIFICATION DISPATCH]`);
  console.log(`Order ID: #${order.id}`);
  console.log(`Customer: ${order.customer.fullName} (${order.customer.mobile})`);
  console.log(`Amount: ₹${order.totalAmount} (${order.paymentStatus} via ${order.paymentMethod})`);
  console.log(`Recipients: ${recipients.join(', ')}`);
  console.log(`======================================================\n`);

  // Record locally for audit/dashboard
  recordNotificationLocally('order_received', {
    orderId: order.id,
    customerName: order.customer.fullName,
    customerMobile: order.customer.mobile,
    customerEmail: order.customer.email,
    totalAmount: order.totalAmount,
    paymentStatus: order.paymentStatus,
    recipients,
  });

  // Check for Resend API Key if provided
  if (process.env.RESEND_API_KEY) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || "Abhi's Gifts <orders@abhigifts.com>",
          to: recipients,
          subject,
          html,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        return {
          success: true,
          delivered: true,
          message: `Email sent via Resend API to ${recipients.join(', ')}`,
        };
      }
    } catch (err: any) {
      console.warn('Resend API dispatch failed:', err.message);
    }
  }

  // Check for standard SMTP Transporter
  const transporter = getSmtpTransporter();
  if (transporter) {
    try {
      const from = process.env.SMTP_FROM || `"Abhi's Gifts Orders" <${process.env.SMTP_USER || 'no-reply@abhigifts.com'}>`;
      await transporter.sendMail({
        from,
        to: recipients.join(', '),
        subject,
        html,
        text: `New Order #${order.id}\nCustomer: ${order.customer.fullName}\nPhone: ${order.customer.mobile}\nAmount: ₹${order.totalAmount}\nAddress: ${order.customer.streetAddress}, ${order.customer.city}, ${order.customer.state} - ${order.customer.pincode}`,
      });

      return {
        success: true,
        delivered: true,
        message: `Email successfully sent via SMTP to ${recipients.join(', ')}`,
      };
    } catch (err: any) {
      console.error('SMTP email sending failed:', err.message);
      return {
        success: false,
        delivered: false,
        message: `SMTP error: ${err.message}`,
        error: err.message,
      };
    }
  }

  // If SMTP is not yet configured in environment variables:
  // Log message and return clear notice
  return {
    success: true,
    delivered: false,
    simulated: true,
    message: `Order notification recorded. To receive live emails, add SMTP_HOST, SMTP_USER, and SMTP_PASS in .env.local`,
  };
}

/**
 * Sends a test email to verify credentials
 */
export async function sendTestEmail(targetEmail: string): Promise<EmailSendResult> {
  const transporter = getSmtpTransporter();
  if (!transporter) {
    return {
      success: false,
      delivered: false,
      message: 'SMTP credentials not configured. Please add SMTP_HOST, SMTP_USER, and SMTP_PASS in your environment.',
    };
  }

  try {
    const from = process.env.SMTP_FROM || `"Abhi's Gifts Orders" <${process.env.SMTP_USER || 'no-reply@abhigifts.com'}>`;
    await transporter.sendMail({
      from,
      to: targetEmail,
      subject: `✅ Abhi's Gifts Email Notification System Test`,
      html: `
        <div style="font-family: sans-serif; padding: 20px; background: #121212; color: #ffffff; border-radius: 12px; max-width: 500px;">
          <h2 style="color: #FEE815; margin-top: 0;">Abhi's Gifts Email Test Successful!</h2>
          <p>Your SMTP mail server is properly connected. When a customer finishes payment for an order, all customer details and order summaries will be automatically delivered here.</p>
          <p style="font-size: 12px; color: #a8a29e;">Sent at: ${new Date().toLocaleString('en-IN')}</p>
        </div>
      `,
    });

    return {
      success: true,
      delivered: true,
      message: `Test email sent successfully to ${targetEmail}`,
    };
  } catch (err: any) {
    return {
      success: false,
      delivered: false,
      message: err.message || 'Failed to dispatch test email',
      error: err.message,
    };
  }
}
