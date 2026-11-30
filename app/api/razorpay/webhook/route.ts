import { NextRequest, NextResponse } from 'next/server';
import { verifyRazorpayWebhookSignature, hasValidRazorpayKeys } from '@/lib/razorpay';
import { updateOrderPayment, getOrderById } from '@/lib/store';
import { connectToDatabase } from '@/lib/db/mongodb';
import { OrderModel } from '@/lib/db/models/Order';
import { sendAdminOrderNotificationEmail } from '@/lib/email';
import { Order } from '@/types';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get('x-razorpay-signature') || '';

    // Verify signature if keys are configured
    if (hasValidRazorpayKeys()) {
      const isValid = verifyRazorpayWebhookSignature(rawBody, signature);
      if (!isValid) {
        return NextResponse.json({ success: false, error: 'Invalid webhook signature' }, { status: 400 });
      }
    }

    let payload: any = {};
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ success: false, error: 'Invalid JSON payload' }, { status: 400 });
    }

    const event = payload.event;
    const paymentEntity = payload.payload?.payment?.entity;
    const orderEntity = payload.payload?.order?.entity;

    const razorpayPaymentId = paymentEntity?.id;
    const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id;
    const notes = paymentEntity?.notes || orderEntity?.notes || {};
    const internalOrderId = notes.orderId || notes.order_id || payload.payload?.payment?.entity?.receipt;

    if (!internalOrderId && !razorpayOrderId) {
      return NextResponse.json({ success: true, message: 'Event received, no matching order reference' });
    }

    const conn = await connectToDatabase();

    // 1. Payment Captured / Order Paid
    if (event === 'payment.captured' || event === 'order.paid') {
      // Find order by internal ID or razorpayOrderId
      let existingDoc = null;
      if (conn) {
        existingDoc = await OrderModel.findOne({
          $or: [
            ...(internalOrderId ? [{ orderId: internalOrderId }, { id: internalOrderId }] : []),
            ...(razorpayOrderId ? [{ razorpayOrderId }] : []),
          ],
        });
      }

      const targetOrderId = existingDoc?.orderId || existingDoc?.id || internalOrderId;

      if (targetOrderId) {
        // Prevent duplicate processing
        if (existingDoc && existingDoc.paymentStatus === 'Paid') {
          return NextResponse.json({ success: true, message: 'Order already processed' });
        }

        // Update in-memory & local JSON store
        updateOrderPayment(targetOrderId, {
          paymentStatus: 'Paid',
          paymentMethod: 'Razorpay',
          razorpayPaymentId,
          razorpayOrderId,
          orderStatus: 'Confirmed',
        });

        // Update in MongoDB Atlas
        if (conn) {
          await OrderModel.findOneAndUpdate(
            { $or: [{ orderId: targetOrderId }, { id: targetOrderId }] },
            {
              $set: {
                paymentStatus: 'Paid',
                paymentMethod: 'Razorpay',
                razorpayPaymentId,
                razorpayOrderId,
                orderStatus: 'Confirmed',
                updatedAt: new Date().toISOString(),
              },
            }
          );
        }

        // Dispatch admin notification email
        const fullOrder = existingDoc ? ({ ...existingDoc.toObject(), id: existingDoc.orderId || existingDoc.id } as Order) : getOrderById(targetOrderId);
        if (fullOrder) {
          sendAdminOrderNotificationEmail(fullOrder).catch((err) => console.warn('Webhook email error:', err));
        }
      }
    }

    // 2. Payment Failed
    else if (event === 'payment.failed') {
      const targetOrderId = internalOrderId;
      if (targetOrderId) {
        updateOrderPayment(targetOrderId, {
          paymentStatus: 'Failed',
          paymentMethod: 'Razorpay',
          razorpayPaymentId,
          razorpayOrderId,
        });

        if (conn) {
          await OrderModel.findOneAndUpdate(
            { $or: [{ orderId: targetOrderId }, { id: targetOrderId }] },
            {
              $set: {
                paymentStatus: 'Failed',
                updatedAt: new Date().toISOString(),
              },
            }
          );
        }
      }
    }

    // 3. Refund Processed
    else if (event === 'refund.processed') {
      let doc = null;
      if (conn) {
        doc = await OrderModel.findOne({
          $or: [
            ...(internalOrderId ? [{ orderId: internalOrderId }, { id: internalOrderId }] : []),
            ...(razorpayOrderId ? [{ razorpayOrderId }] : []),
            ...(razorpayPaymentId ? [{ razorpayPaymentId }] : []),
          ],
        });
      }

      const targetOrderId = doc?.orderId || doc?.id || internalOrderId;
      if (targetOrderId) {
        updateOrderPayment(targetOrderId, {
          paymentStatus: 'Refunded',
          orderStatus: 'Cancelled',
        });

        if (conn) {
          await OrderModel.findOneAndUpdate(
            { $or: [{ orderId: targetOrderId }, { id: targetOrderId }] },
            {
              $set: {
                paymentStatus: 'Refunded',
                orderStatus: 'Cancelled',
                updatedAt: new Date().toISOString(),
              },
            }
          );
        }
      }
    }

    return NextResponse.json({ success: true, event });
  } catch (err: any) {
    console.error('Razorpay webhook processing error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
