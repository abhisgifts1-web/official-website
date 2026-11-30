import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import {
  getAllProducts,
  createProduct,
  syncStoreProducts,
  loadDeletedProductIdentifiers,
  isProductDeleted,
  deleteProductFromDatabase,
} from '@/lib/store';
import { getAuthenticatedAdmin, ADMIN_COOKIE_NAME, verifyAdminToken } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db/mongodb';
import { ProductModel } from '@/lib/db/models/Product';
import { DeletedProductModel } from '@/lib/db/models/DeletedProduct';
import { Product } from '@/types';
import { filterProductsByCategory } from '@/lib/categoryRules';
import { checkPermission } from '@/lib/security/rbac';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const category = searchParams.get('category') || undefined;
    const search = searchParams.get('search') || undefined;
    const orientation = searchParams.get('orientation') || undefined;
    const lighting = searchParams.get('lighting') || undefined;
    const minPrice = searchParams.get('minPrice') ? Number(searchParams.get('minPrice')) : undefined;
    const maxPrice = searchParams.get('maxPrice') ? Number(searchParams.get('maxPrice')) : undefined;
    const sortBy = (searchParams.get('sortBy') as any) || undefined;
    const featured = searchParams.get('featured') === 'true' ? true : undefined;
    const bestseller = searchParams.get('bestseller') === 'true' ? true : undefined;
    const newArrival = searchParams.get('newArrival') === 'true' ? true : undefined;

    const deletedSet = new Set(loadDeletedProductIdentifiers());

    // 1. Fetch live products from MongoDB Atlas if available
    let products: Product[] = [];
    let dbConnected = false;
    try {
      const conn = await connectToDatabase();
      if (conn) {
        dbConnected = true;

        // Sync live deleted identifiers from MongoDB Atlas
        try {
          const dbDeletedDocs = await DeletedProductModel.find({}).lean();
          if (dbDeletedDocs && dbDeletedDocs.length > 0) {
            dbDeletedDocs.forEach((d: any) => {
              if (d.identifier) deletedSet.add(String(d.identifier).toLowerCase().trim());
            });
          }
        } catch (delErr) {
          console.warn('DeletedProductModel fetch notice:', delErr);
        }

        const dbDocs = await ProductModel.find({ isDeleted: { $ne: true } }).sort({ createdAt: -1 }).lean();
        if (dbDocs) {
          // Clean up any lingering deleted docs in DB
          const lingering = dbDocs.filter((doc: any) => isProductDeleted(doc, deletedSet));
          if (lingering.length > 0) {
            const delIds = lingering.flatMap((d: any) => [d.slug, d.id, String(d._id)].filter(Boolean));
            if (delIds.length > 0) {
              deleteProductFromDatabase(delIds[0], delIds.slice(1)).catch(() => {});
            }
          }

          products = dbDocs
            .filter((doc: any) => !isProductDeleted(doc, deletedSet))
            .map((doc: any) => {
              const { _id, __v, ...p } = doc;
              return { ...p, id: p.id || String(_id) } as Product;
            });
          syncStoreProducts(products);
        }
      }
    } catch (dbErr) {
      console.warn('MongoDB products fetch error, falling back to cache:', dbErr);
    }

    // 2. ONLY fallback to local store if MongoDB completely failed to connect
    if (!dbConnected) {
      products = getAllProducts().filter((p) => !isProductDeleted(p, deletedSet));
    }

    // 3. Apply filters
    let filtered = [...products];

    if (category) {
      filtered = filterProductsByCategory(filtered, category);
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      filtered = filtered.filter(
        (p) =>
          p.title?.toLowerCase().includes(q) ||
          p.shortDescription?.toLowerCase().includes(q) ||
          p.tags?.some((t) => t.toLowerCase().includes(q)) ||
          (p.deity && p.deity.toLowerCase().includes(q))
      );
    }

    if (orientation) {
      filtered = filtered.filter((p) => p.orientation === orientation);
    }

    if (lighting) {
      if (lighting === 'led') {
        filtered = filtered.filter((p) => p.hasLedBacklight);
      } else if (lighting === 'none') {
        filtered = filtered.filter((p) => !p.hasLedBacklight);
      }
    }

    if (typeof minPrice === 'number') {
      filtered = filtered.filter((p) => p.basePrice >= minPrice);
    }

    if (typeof maxPrice === 'number') {
      filtered = filtered.filter((p) => p.basePrice <= maxPrice);
    }

    if (featured) {
      filtered = filtered.filter((p) => p.isFeatured);
    }

    if (bestseller) {
      filtered = filtered.filter((p) => p.isBestseller);
    }

    if (newArrival) {
      filtered = filtered.filter((p) => p.isNewArrival);
    }

    if (sortBy) {
      switch (sortBy) {
        case 'price-asc':
          filtered.sort((a, b) => a.basePrice - b.basePrice);
          break;
        case 'price-desc':
          filtered.sort((a, b) => b.basePrice - a.basePrice);
          break;
        case 'rating':
          filtered.sort((a, b) => b.rating - a.rating);
          break;
        case 'bestseller':
          filtered.sort((a, b) => (b.isBestseller ? 1 : 0) - (a.isBestseller ? 1 : 0));
          break;
        case 'newest':
        default:
          filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          break;
      }
    }

    return NextResponse.json(
      { success: true, count: filtered.length, products: filtered },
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

export async function POST(req: NextRequest) {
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

    const body = await req.json();
    if (!body.title || !body.slug || !body.categorySlug || !body.basePrice) {
      return NextResponse.json(
        { success: false, error: 'Title, slug, category, and base price are required' },
        { status: 400 }
      );
    }

    const newProduct = createProduct(body);

    // Save directly to MongoDB Atlas
    try {
      const conn = await connectToDatabase();
      if (conn) {
        const { _id, ...cleanProduct } = newProduct as any;
        await ProductModel.findOneAndUpdate({ slug: newProduct.slug }, cleanProduct, { upsert: true });
      }
    } catch (dbErr) {
      console.warn('MongoDB create product error:', dbErr);
    }

    // Invalidate Next.js cache
    try {
      revalidatePath('/shop');
      revalidatePath('/');
      revalidatePath('/admin/products');
      revalidatePath(`/category/${newProduct.categorySlug}`);
    } catch (revalErr) {
      console.warn('Cache revalidation notice:', revalErr);
    }

    return NextResponse.json({ success: true, product: newProduct }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
