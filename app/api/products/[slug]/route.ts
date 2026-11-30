import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import {
  getProductBySlug,
  updateProduct,
  deleteProduct,
  deleteProductFromDatabase,
  recordDeletedProduct,
  isProductDeleted,
} from '@/lib/store';
import { getAuthenticatedAdmin, ADMIN_COOKIE_NAME, verifyAdminToken } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db/mongodb';
import { ProductModel } from '@/lib/db/models/Product';
import { Product } from '@/types';
import { checkPermission } from '@/lib/security/rbac';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: { slug: string } }
) {
  try {
    const rawSlug = params.slug;
    const decodedSlug = decodeURIComponent(rawSlug);

    if (isProductDeleted(rawSlug) || isProductDeleted(decodedSlug)) {
      return NextResponse.json({ success: false, error: 'Product not found' }, { status: 404 });
    }

    // 1. Try fetching directly from MongoDB Atlas for real-time live data
    let product: Product | null = null;
    let dbConnected = false;
    try {
      const conn = await connectToDatabase();
      if (conn) {
        dbConnected = true;
        const doc = await ProductModel.findOne({
          isDeleted: { $ne: true },
          $or: [
            { slug: rawSlug },
            { slug: decodedSlug },
            { id: rawSlug },
            { id: decodedSlug },
          ],
        }).lean();
        if (doc) {
          if (isProductDeleted(doc as any)) {
            deleteProductFromDatabase(decodedSlug, [rawSlug]).catch(() => {});
            return NextResponse.json({ success: false, error: 'Product not found' }, { status: 404 });
          }
          const { _id, __v, ...rest } = doc as any;
          product = { ...rest, id: rest.id || String(_id) } as Product;
        } else {
          // Connected to DB and document does not exist in DB
          return NextResponse.json({ success: false, error: 'Product not found' }, { status: 404 });
        }
      }
    } catch (dbErr) {
      console.warn('MongoDB single product fetch error, falling back to cache:', dbErr);
    }

    // 2. ONLY fallback to in-memory store if DB completely failed to connect
    if (!dbConnected && !product) {
      product = getProductBySlug(decodedSlug) || getProductBySlug(rawSlug);
    }

    if (!product || isProductDeleted(product)) {
      return NextResponse.json({ success: false, error: 'Product not found' }, { status: 404 });
    }

    return NextResponse.json(
      { success: true, product },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
          'Pragma': 'no-cache',
          'Expires': '0',
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { slug: string } }
) {
  try {
    let admin = await getAuthenticatedAdmin();
    if (!admin) {
      const token = req.cookies.get(ADMIN_COOKIE_NAME)?.value;
      if (token) {
        admin = await verifyAdminToken(token);
      }
    }
    if (!admin) {
      return NextResponse.json({ success: false, error: 'Unauthorized: Admin session required' }, { status: 401 });
    }

    const permCheck = checkPermission(admin, 'manage_products');
    if (!permCheck.authorized) {
      return NextResponse.json({ success: false, error: permCheck.error }, { status: permCheck.status || 403 });
    }

    const rawSlug = params.slug;
    const decodedSlug = decodeURIComponent(rawSlug);
    const currentProduct = getProductBySlug(decodedSlug) || getProductBySlug(rawSlug);
    const updates = await req.json();

    // 1. Update in-memory / JSON store
    let updated: Product | null = null;
    if (currentProduct) {
      updated = updateProduct(currentProduct.id, updates);
    } else {
      updated = updateProduct(decodedSlug, updates) || updateProduct(rawSlug, updates);
    }

    // 2. Persist directly to MongoDB Atlas
    try {
      const conn = await connectToDatabase();
      if (conn) {
        const { _id, ...cleanUpdates } = updates as any;
        const dbDoc = await ProductModel.findOneAndUpdate(
          {
            $or: [
              { slug: decodedSlug },
              { slug: rawSlug },
              { id: decodedSlug },
              { id: rawSlug },
              ...(currentProduct ? [{ id: currentProduct.id }] : []),
            ],
          },
          cleanUpdates,
          { new: true, upsert: true }
        ).lean();

        if (dbDoc && !updated) {
          const { _id: docId, __v, ...rest } = dbDoc as any;
          updated = { ...rest, id: rest.id || String(docId) } as Product;
        }
      }
    } catch (dbErr) {
      console.warn('MongoDB update error:', dbErr);
    }

    // 3. Instantly invalidate Next.js caches across all storefront routes
    try {
      revalidatePath(`/product/${decodedSlug}`);
      revalidatePath(`/product/${rawSlug}`);
      if (updates.slug && updates.slug !== decodedSlug) {
        revalidatePath(`/product/${updates.slug}`);
      }
      revalidatePath('/', 'layout');
      revalidatePath('/shop');
      revalidatePath('/');
      revalidatePath('/admin/products');
      if (updates.categorySlug || currentProduct?.categorySlug) {
        revalidatePath(`/category/${updates.categorySlug || currentProduct?.categorySlug}`);
      }
    } catch (revalErr) {
      console.warn('Cache revalidation notice:', revalErr);
    }

    return NextResponse.json({ success: true, product: updated || updates });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { slug: string } }
) {
  try {
    let admin = await getAuthenticatedAdmin();
    if (!admin) {
      const token = req.cookies.get(ADMIN_COOKIE_NAME)?.value;
      if (token) {
        admin = await verifyAdminToken(token);
      }
    }
    if (!admin) {
      return NextResponse.json({ success: false, error: 'Unauthorized: Admin session required' }, { status: 401 });
    }

    const permCheck = checkPermission(admin, 'manage_products');
    if (!permCheck.authorized) {
      return NextResponse.json({ success: false, error: permCheck.error }, { status: permCheck.status || 403 });
    }

    const rawSlug = params.slug;
    const decodedSlug = decodeURIComponent(rawSlug);
    const currentProduct = getProductBySlug(decodedSlug) || getProductBySlug(rawSlug);

    // 1. Permanently register in deleted products registry
    recordDeletedProduct(rawSlug);
    recordDeletedProduct(decodedSlug);
    if (currentProduct) {
      if (currentProduct.slug) recordDeletedProduct(currentProduct.slug);
      if (currentProduct.id) recordDeletedProduct(currentProduct.id);
      if ((currentProduct as any)._id) recordDeletedProduct(String((currentProduct as any)._id));
    }

    // 2. Delete from in-memory cache and persisted local file
    deleteProduct(decodedSlug);
    deleteProduct(rawSlug);
    if (currentProduct && currentProduct.id !== decodedSlug) {
      deleteProduct(currentProduct.id);
    }

    // 3. Delete reliably and completely from MongoDB Atlas (AWAITED)
    const additionalIds = [
      rawSlug,
      decodedSlug,
      ...(currentProduct ? [currentProduct.slug, currentProduct.id, String((currentProduct as any)._id || '')] : []),
    ].filter(Boolean);

    await deleteProductFromDatabase(decodedSlug, additionalIds);

    // 4. Invalidate Next.js cache
    try {
      revalidatePath(`/product/${decodedSlug}`);
      revalidatePath(`/product/${rawSlug}`);
      revalidatePath('/', 'layout');
      revalidatePath('/shop');
      revalidatePath('/');
      revalidatePath('/admin/products');
      if (currentProduct?.categorySlug) {
        revalidatePath(`/category/${currentProduct.categorySlug}`);
      }
    } catch (revalErr) {
      console.warn('Cache revalidation notice:', revalErr);
    }

    return NextResponse.json({ success: true, message: 'Product deleted permanently' });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
