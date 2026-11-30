import { NextRequest, NextResponse } from 'next/server';
import { verifyRazorpaySignature } from '@/lib/razorpay';
import { updateOrderPayment, getOrderById } from '@/lib/store';
import { connectToDatabase } from '@/lib/db/mongodb';
import { OrderModel } from '@/lib/db/models/Order';
import { sendAdminOrderNotificationEmail } from '@/lib/email';
import { Order } from '@/types';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature, orderId } = body;

    if (!orderId) {
      return NextResponse.json(
        { success: false, error: 'Missing internal orderId.' },
        { status: 400 }
      );
    }

    if (!razorpayPaymentId) {
      return NextResponse.json(
        { success: false, error: 'Missing Razorpay payment ID.' },
        { status: 400 }
      );
    }

    const isValid = verifyRazorpaySignature({
      razorpayOrderId: razorpayOrderId || '',
      razorpayPaymentId,
      razorpaySignature,
    });

    if (!isValid) {
      return NextResponse.json(
        { success: false, error: 'Payment signature verification failed.' },
        { status: 400 }
      );
    }

    // 1. Update order status in memory store & persisted json
    let updatedOrder = updateOrderPayment(orderId, {
      paymentStatus: 'Paid',
      paymentMethod: 'Razorpay',
      razorpayPaymentId,
      razorpayOrderId: razorpayOrderId || undefined,
      orderStatus: 'Confirmed',
    });

    // 2. Explicitly commit to MongoDB Atlas so it appears in the Admin Dashboard instantly
    try {
      const conn = await connectToDatabase();
      if (conn) {
        const updateFields: any = {
          paymentStatus: 'Paid',
          paymentMethod: 'Razorpay',
          razorpayPaymentId,
          orderStatus: 'Confirmed',
          updatedAt: new Date().toISOString(),
        };
        if (razorpayOrderId) updateFields.razorpayOrderId = razorpayOrderId;

        const dbDoc = await OrderModel.findOneAndUpdate(
          { $or: [{ orderId }, { id: orderId }] },
          { $set: updateFields },
          { new: true }
        ).lean();

        if (dbDoc && !updatedOrder) {
          const { _id, __v, ...rest } = dbDoc as any;
          updatedOrder = { ...rest, id: rest.orderId || rest.id || String(_id) } as Order;
        }
      }
    } catch (dbErr) {
      console.warn('MongoDB direct payment confirmation notice:', dbErr);
    }

    if (!updatedOrder) {
      updatedOrder = getOrderById(orderId);
    }

    // 3. Dispatch Email Notification to Admin with Customer & Order Details
    let emailResult = null;
    if (updatedOrder) {
      try {
        emailResult = await sendAdminOrderNotificationEmail(updatedOrder);
      } catch (mailErr: any) {
        console.error('Failed to dispatch order notification email:', mailErr);
      }
    }

    return NextResponse.json(
      {
        success: true,
        verified: true,
        orderId,
        order: updatedOrder || undefined,
        emailNotification: emailResult,
      },
      { status: 200 }
    );
  } catch (err: any) {
    console.error('API Error in /api/razorpay/verify-payment:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
