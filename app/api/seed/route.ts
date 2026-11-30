import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedAdmin } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db/mongodb';
import { ProductModel } from '@/lib/db/models/Product';
import { CategoryModel } from '@/lib/db/models/Category';
import { OrderModel } from '@/lib/db/models/Order';
import { CouponModel } from '@/lib/db/models/Coupon';
import { UserModel } from '@/lib/db/models/User';
import { INITIAL_PRODUCTS } from '@/lib/data/mockProducts';
import { INITIAL_CATEGORIES } from '@/lib/data/categories';
import { INITIAL_ORDERS } from '@/lib/data/mockOrders';
import { INITIAL_COUPONS } from '@/lib/data/coupons';
import { DEFAULT_ADMIN } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * POST /api/seed
 * RESTRICTED: Development / Superadmin Only Seeding Route.
 * Protected against unauthenticated or accidental database wipes.
 */
export async function POST(req: NextRequest) {
  try {
    // 1. In production, require both Superadmin session AND explicit seed confirmation header
    const admin = await getAuthenticatedAdmin();
    const seedHeader = req.headers.get('x-admin-seed-token');
    const isProduction = process.env.NODE_ENV === 'production';

    if (isProduction) {
      const configuredSecret = process.env.ADMIN_SEED_SECRET;
      if (!configuredSecret || seedHeader !== configuredSecret || !admin || admin.role !== 'superadmin') {
        return NextResponse.json(
          {
            success: false,
            error: 'Forbidden: Seeding is strictly disabled in production environment.',
          },
          { status: 403 }
        );
      }
    } else {
      // In development/local, still require superadmin authentication
      if (!admin || admin.role !== 'superadmin') {
        return NextResponse.json(
          {
            success: false,
            error: 'Forbidden: Only authenticated Superadmins can seed catalog data.',
          },
          { status: 403 }
        );
      }
    }

    const conn = await connectToDatabase();

    if (!conn) {
      return NextResponse.json({
        success: true,
        message: 'Running in resilient in-memory store mode. All seed data is active and loaded!',
      });
    }

    // Populate collections
    await ProductModel.deleteMany({});
    await CategoryModel.deleteMany({});
    await OrderModel.deleteMany({});
    await CouponModel.deleteMany({});
    await UserModel.deleteMany({});

    await ProductModel.insertMany(INITIAL_PRODUCTS);
    await CategoryModel.insertMany(INITIAL_CATEGORIES);
    await OrderModel.insertMany(INITIAL_ORDERS.map((o) => ({ ...o, orderId: o.id })));
    await CouponModel.insertMany(INITIAL_COUPONS);
    await UserModel.create({
      email: DEFAULT_ADMIN.email,
      passwordHash: DEFAULT_ADMIN.passwordHash,
      name: DEFAULT_ADMIN.name,
      role: DEFAULT_ADMIN.role,
    });

    return NextResponse.json({
      success: true,
      message: 'MongoDB Atlas successfully seeded with Abhi Gifts catalog and admin account!',
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

/**
 * GET requests to /api/seed are strictly rejected to prevent accidental web crawler / bot execution.
 */
export async function GET() {
  return NextResponse.json(
    {
      success: false,
      error: 'Method Not Allowed: Database seeding cannot be triggered via GET requests.',
    },
    { status: 405 }
  );
}
