import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import {
  Product,
  Category,
  Order,
  Coupon,
  SiteSettings,
  ContactEnquiry,
  ProductReview,
  OrderStatus,
  PaymentStatus,
} from '@/types';
import { INITIAL_PRODUCTS } from '../data/mockProducts';
import { INITIAL_CATEGORIES, CATEGORY_SLUG_ALIASES } from '../data/categories';
import { filterProductsByCategory } from '../categoryRules';
import { INITIAL_ORDERS } from '../data/mockOrders';
import { INITIAL_COUPONS } from '../data/coupons';
import { INITIAL_SETTINGS } from '../data/settings';
import { connectToDatabase } from '@/lib/db/mongodb';
import { ProductModel } from '@/lib/db/models/Product';
import { DeletedProductModel } from '@/lib/db/models/DeletedProduct';
import { OrderModel } from '@/lib/db/models/Order';
import { CategoryModel } from '@/lib/db/models/Category';
import { CouponModel } from '@/lib/db/models/Coupon';
import { SettingsModel } from '@/lib/db/models/Settings';

const PERSISTENCE_FILE = path.join(process.cwd(), 'lib', 'data', 'persistedProducts.json');
const PERSISTENCE_DELETED_PRODUCTS_FILE = path.join(process.cwd(), 'lib', 'data', 'deletedProducts.json');
const PERSISTENCE_ORDERS_FILE = path.join(process.cwd(), 'lib', 'data', 'persistedOrders.json');
const PERSISTENCE_SETTINGS_FILE = path.join(process.cwd(), 'lib', 'data', 'persistedSettings.json');
const PERSISTENCE_CATEGORIES_FILE = path.join(process.cwd(), 'lib', 'data', 'persistedCategories.json');
const PERSISTENCE_COUPONS_FILE = path.join(process.cwd(), 'lib', 'data', 'persistedCoupons.json');
const PERSISTENCE_DELETED_COUPONS_FILE = path.join(process.cwd(), 'lib', 'data', 'deletedCoupons.json');
const PERSISTENCE_ENQUIRIES_FILE = path.join(process.cwd(), 'lib', 'data', 'persistedEnquiries.json');

function loadDeletedCouponCodes(): string[] {
  try {
    if (fs.existsSync(PERSISTENCE_DELETED_COUPONS_FILE)) {
      const raw = fs.readFileSync(PERSISTENCE_DELETED_COUPONS_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((c: string) => String(c).trim().toUpperCase());
      }
    }
  } catch (err) {
    console.warn('Error reading deletedCoupons.json:', err);
  }
  return [];
}

function saveDeletedCouponCodes(codes: string[]) {
  try {
    const dir = path.dirname(PERSISTENCE_DELETED_COUPONS_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(PERSISTENCE_DELETED_COUPONS_FILE, JSON.stringify(codes, null, 2), 'utf8');
  } catch (err) {
    console.warn('Error saving deletedCoupons.json:', err);
  }
}

const PERSISTENCE_DELETED_ORDERS_FILE = path.join(process.cwd(), 'lib', 'data', 'deletedOrders.json');

export function loadDeletedOrderIds(): string[] {
  try {
    if (fs.existsSync(PERSISTENCE_DELETED_ORDERS_FILE)) {
      const raw = fs.readFileSync(PERSISTENCE_DELETED_ORDERS_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((id: string) => String(id).trim());
      }
    }
  } catch (err) {
    console.warn('Error reading deletedOrders.json:', err);
  }
  return [];
}

export function saveDeletedOrderIds(ids: string[]) {
  try {
    const dir = path.dirname(PERSISTENCE_DELETED_ORDERS_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(PERSISTENCE_DELETED_ORDERS_FILE, JSON.stringify(ids, null, 2), 'utf8');
  } catch (err) {
    console.warn('Error saving deletedOrders.json:', err);
  }
}

export function recordDeletedOrderId(orderId: string) {
  if (!orderId) return;
  const current = new Set(loadDeletedOrderIds());
  current.add(orderId);
  saveDeletedOrderIds(Array.from(current));
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function loadDeletedProductIdentifiers(): string[] {
  try {
    if (fs.existsSync(PERSISTENCE_DELETED_PRODUCTS_FILE)) {
      const raw = fs.readFileSync(PERSISTENCE_DELETED_PRODUCTS_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((s: string) => String(s).trim().toLowerCase()).filter(Boolean);
      }
    }
  } catch (err) {
    console.warn('Error reading deletedProducts.json:', err);
  }
  return [];
}

export function saveDeletedProductIdentifiers(identifiers: string[]) {
  try {
    const dir = path.dirname(PERSISTENCE_DELETED_PRODUCTS_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(PERSISTENCE_DELETED_PRODUCTS_FILE, JSON.stringify(identifiers, null, 2), 'utf8');
  } catch (err) {
    console.warn('Error saving deletedProducts.json:', err);
  }
}

export function recordDeletedProduct(identifier: string) {
  if (!identifier) return;
  const clean = String(identifier).trim().toLowerCase();
  const current = new Set(loadDeletedProductIdentifiers());
  current.add(clean);
  saveDeletedProductIdentifiers(Array.from(current));
}

export function unrecordDeletedProduct(identifier: string) {
  if (!identifier) return;
  const clean = String(identifier).trim().toLowerCase();
  const current = new Set(loadDeletedProductIdentifiers());
  if (current.has(clean)) {
    current.delete(clean);
    saveDeletedProductIdentifiers(Array.from(current));
  }
}

export function isProductDeleted(product: Partial<Product> | string, deletedSet?: Set<string>): boolean {
  const set = deletedSet || new Set(loadDeletedProductIdentifiers());
  if (typeof product === 'string') {
    const clean = product.trim().toLowerCase();
    return set.has(clean);
  }
  if (product.slug && set.has(product.slug.trim().toLowerCase())) return true;
  if (product.id && set.has(String(product.id).trim().toLowerCase())) return true;
  if ((product as any)._id && set.has(String((product as any)._id).trim().toLowerCase())) return true;
  return false;
}

function loadPersistedProducts(): Product[] {
  const deletedSet = new Set(loadDeletedProductIdentifiers());
  try {
    if (fs.existsSync(PERSISTENCE_FILE)) {
      const raw = fs.readFileSync(PERSISTENCE_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((p: any) => !isProductDeleted(p, deletedSet))
          .map((o: any) => ({ ...o, id: o.orderId || o.id }));
      }
    }
  } catch (err) {
    console.warn('Error reading persistedProducts.json:', err);
  }
  return [];
}

function savePersistedProducts(products: Product[]) {
  try {
    const dir = path.dirname(PERSISTENCE_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(PERSISTENCE_FILE, JSON.stringify(products, null, 2), 'utf8');
  } catch (err) {
    console.warn('Error saving persistedProducts.json:', err);
  }
}

function loadPersistedOrders(): Order[] {
  try {
    if (fs.existsSync(PERSISTENCE_ORDERS_FILE)) {
      const raw = fs.readFileSync(PERSISTENCE_ORDERS_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const deletedIds = new Set(loadDeletedOrderIds());
        return parsed.filter((o: any) => !deletedIds.has(o.id || o.orderId));
      }
    }
  } catch (err) {
    console.warn('Error reading persistedOrders.json:', err);
  }
  return [];
}

function savePersistedOrders(orders: Order[]) {
  try {
    const dir = path.dirname(PERSISTENCE_ORDERS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(PERSISTENCE_ORDERS_FILE, JSON.stringify(orders, null, 2), 'utf8');
  } catch (err) {
    console.warn('Error saving persistedOrders.json:', err);
  }
}

function loadPersistedSettings(): SiteSettings {
  try {
    if (fs.existsSync(PERSISTENCE_SETTINGS_FILE)) {
      const raw = fs.readFileSync(PERSISTENCE_SETTINGS_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return { ...INITIAL_SETTINGS, ...parsed };
      }
    }
  } catch (err) {
    console.warn('Error reading persistedSettings.json:', err);
  }
  const initial = JSON.parse(JSON.stringify(INITIAL_SETTINGS)) as SiteSettings;
  savePersistedSettings(initial);
  return initial;
}

function savePersistedSettings(settings: SiteSettings) {
  try {
    const dir = path.dirname(PERSISTENCE_SETTINGS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(PERSISTENCE_SETTINGS_FILE, JSON.stringify(settings, null, 2), 'utf8');
  } catch (err) {
    console.warn('Error saving persistedSettings.json:', err);
  }
}

function loadPersistedCategories(): Category[] {
  try {
    if (fs.existsSync(PERSISTENCE_CATEGORIES_FILE)) {
      const raw = fs.readFileSync(PERSISTENCE_CATEGORIES_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Error reading persistedCategories.json:', err);
  }
  const initial = JSON.parse(JSON.stringify(INITIAL_CATEGORIES)) as Category[];
  savePersistedCategories(initial);
  return initial;
}

function savePersistedCategories(categories: Category[]) {
  try {
    const dir = path.dirname(PERSISTENCE_CATEGORIES_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(PERSISTENCE_CATEGORIES_FILE, JSON.stringify(categories, null, 2), 'utf8');
  } catch (err) {
    console.warn('Error saving persistedCategories.json:', err);
  }
}

function loadPersistedEnquiries(): ContactEnquiry[] {
  try {
    if (fs.existsSync(PERSISTENCE_ENQUIRIES_FILE)) {
      const raw = fs.readFileSync(PERSISTENCE_ENQUIRIES_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Error reading persistedEnquiries.json:', err);
  }
  return [];
}

function savePersistedEnquiries(enquiries: ContactEnquiry[]) {
  try {
    const dir = path.dirname(PERSISTENCE_ENQUIRIES_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(PERSISTENCE_ENQUIRIES_FILE, JSON.stringify(enquiries, null, 2), 'utf8');
  } catch (err) {
    console.warn('Error saving persistedEnquiries.json:', err);
  }
}

function loadPersistedCoupons(): Coupon[] {
  const deletedCodes = new Set(loadDeletedCouponCodes());
  try {
    if (fs.existsSync(PERSISTENCE_COUPONS_FILE)) {
      const raw = fs.readFileSync(PERSISTENCE_COUPONS_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((c: Coupon) => !deletedCodes.has(c.code.toUpperCase()));
      }
    }
  } catch (err) {
    console.warn('Error reading persistedCoupons.json:', err);
  }
  const initial = JSON.parse(JSON.stringify(INITIAL_COUPONS)) as Coupon[];
  return initial.filter((c: Coupon) => !deletedCodes.has(c.code.toUpperCase()));
}

function savePersistedCoupons(coupons: Coupon[]) {
  try {
    const dir = path.dirname(PERSISTENCE_COUPONS_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(PERSISTENCE_COUPONS_FILE, JSON.stringify(coupons, null, 2), 'utf8');
  } catch (err) {
    console.warn('Error saving persistedCoupons.json:', err);
  }
}

// Global singleton cache in memory across fast refresh in dev
interface GlobalDataStore {
  products: Product[];
  categories: Category[];
  orders: Order[];
  coupons: Coupon[];
  settings: SiteSettings;
  enquiries: ContactEnquiry[];
}

declare global {
  // eslint-disable-next-line no-var
  var __abhiGiftsStore: GlobalDataStore | undefined;
}

if (!global.__abhiGiftsStore) {
  global.__abhiGiftsStore = {
    products: loadPersistedProducts(),
    categories: loadPersistedCategories(),
    orders: loadPersistedOrders(),
    coupons: loadPersistedCoupons(),
    settings: loadPersistedSettings(),
    enquiries: loadPersistedEnquiries(),
  };
}

const store = global.__abhiGiftsStore;

// MongoDB Live Sync Helpers
export async function syncProductToDatabase(product: Product) {
  try {
    const conn = await connectToDatabase();
    if (conn) {
      const { _id, ...cleanProduct } = product as any;
      await ProductModel.findOneAndUpdate({ $or: [{ id: product.id }, { slug: product.slug }] }, cleanProduct, { upsert: true, new: true });
    }
  } catch (err) {
    console.warn('MongoDB sync product error:', err);
  }
}

export async function deleteProductFromDatabase(idOrSlug: string, additionalIdentifiers: string[] = []) {
  try {
    const conn = await connectToDatabase();
    if (conn) {
      const allIdentifiers = [idOrSlug, ...additionalIdentifiers]
        .filter(Boolean)
        .map((s) => String(s).trim())
        .filter((s) => s.length > 0);

      const orClauses: any[] = [];
      for (const val of allIdentifiers) {
        orClauses.push({ slug: val });
        orClauses.push({ slug: val.toLowerCase() });
        orClauses.push({ slug: { $regex: new RegExp('^' + escapeRegex(val) + '$', 'i') } });
        orClauses.push({ id: val });
        orClauses.push({ id: val.toLowerCase() });
        if (mongoose.Types.ObjectId.isValid(val)) {
          orClauses.push({ _id: new mongoose.Types.ObjectId(val) });
        }
      }

      if (orClauses.length > 0) {
        // 1. Hard delete from Product collection
        await ProductModel.deleteMany({ $or: orClauses });
        // 2. Also mark isDeleted: true
        await ProductModel.updateMany({ $or: orClauses }, { $set: { isDeleted: true } }).catch(() => {});
      }

      // 3. Persist every identifier into DeletedProduct collection in MongoDB Atlas
      for (const val of allIdentifiers) {
        const clean = val.toLowerCase().trim();
        await DeletedProductModel.findOneAndUpdate(
          { identifier: clean },
          { identifier: clean, deletedAt: new Date() },
          { upsert: true }
        ).catch(() => {});
      }
    }
  } catch (err) {
    console.warn('MongoDB delete product error:', err);
  }
}

export function syncStoreProducts(products: Product[]) {
  if (Array.isArray(products)) {
    const deletedSet = new Set(loadDeletedProductIdentifiers());
    const filtered = products.filter((p) => !isProductDeleted(p, deletedSet));
    store.products = filtered;
    savePersistedProducts(filtered);
  }
}

export async function syncOrderToDatabase(order: Order) {
  try {
    const conn = await connectToDatabase();
    if (conn) {
      const { _id, ...cleanOrder } = order as any;
      await OrderModel.findOneAndUpdate(
        { $or: [{ orderId: order.id }, { id: order.id }] },
        { ...cleanOrder, orderId: order.id },
        { upsert: true, new: true }
      );
    }
  } catch (err) {
    console.warn('MongoDB sync order error:', err);
  }
}

// Background sync on first module load
let isDbSynced = false;
async function initDbSync() {
  if (isDbSynced) return;
  isDbSynced = true;
  try {
    const conn = await connectToDatabase();
    if (!conn) return;

    // 1. Load all deleted product identifiers from MongoDB Atlas into memory
    try {
      const dbDeleted = await DeletedProductModel.find({}).lean();
      if (dbDeleted && dbDeleted.length > 0) {
        const currentSet = new Set(loadDeletedProductIdentifiers());
        dbDeleted.forEach((d: any) => {
          if (d.identifier) currentSet.add(String(d.identifier).toLowerCase().trim());
        });
        saveDeletedProductIdentifiers(Array.from(currentSet));
      }
    } catch (delErr) {
      console.warn('MongoDB DeletedProductModel sync notice:', delErr);
    }

    const deletedProductSet = new Set(loadDeletedProductIdentifiers());
    const dbProducts = await ProductModel.find({ isDeleted: { $ne: true } }).sort({ createdAt: -1 }).lean();
    if (dbProducts && dbProducts.length > 0) {
      // Clean up any lingering deleted docs from DB
      const toDeleteFromDb = dbProducts.filter((doc: any) => isProductDeleted(doc, deletedProductSet));
      if (toDeleteFromDb.length > 0) {
        for (const doc of toDeleteFromDb) {
          const orList: any[] = [{ slug: doc.slug }, { id: doc.id }];
          if (doc._id) orList.push({ _id: doc._id });
          await ProductModel.deleteMany({ $or: orList }).catch(() => {});
        }
      }

      const formattedProducts: Product[] = dbProducts
        .filter((doc: any) => !isProductDeleted(doc, deletedProductSet))
        .map((doc: any) => {
          const { _id, __v, ...p } = doc;
          return { ...p, id: p.id || String(_id) };
        });
      store.products = formattedProducts;
      savePersistedProducts(formattedProducts);
    } else {
      // MongoDB has 0 active products - keep store empty, do NOT re-seed!
      store.products = [];
      savePersistedProducts([]);
    }

    // 2. Load orders from MongoDB if available
    const dbOrders = await OrderModel.find({}).sort({ createdAt: -1 }).lean();
    if (dbOrders && dbOrders.length > 0) {
      const formattedOrders: Order[] = dbOrders.map((doc: any) => {
        const { _id, __v, ...o } = doc;
        return { ...o, id: o.orderId || o.id || String(_id) };
      });
      store.orders = formattedOrders;
      savePersistedOrders(formattedOrders);
    } else {
      store.orders = [];
      savePersistedOrders([]);
    }

    // 3. Load categories from MongoDB if available
    try {
      const dbCategories = await CategoryModel.find({}).lean();
      if (dbCategories && dbCategories.length > 0) {
        const formattedCats: Category[] = dbCategories.map((doc: any) => {
          const { _id, __v, ...c } = doc;
          return { ...c, id: c.id || String(_id) };
        });
        const gCat = formattedCats.find((c) => c.slug === 'glitter-photo-frames');
        if (gCat) {
          gCat.image = '/images/categories/circle-showcase/glitter-photo-frames.jpg';
          await CategoryModel.findOneAndUpdate(
            { slug: 'glitter-photo-frames' },
            { image: '/images/categories/circle-showcase/glitter-photo-frames.jpg' }
          ).catch(() => {});
        }
        store.categories = formattedCats;
        savePersistedCategories(formattedCats);
      } else if (store.categories.length > 0) {
        for (const c of store.categories) {
          const { _id, ...cleanCat } = c as any;
          await CategoryModel.findOneAndUpdate({ slug: c.slug }, cleanCat, { upsert: true });
        }
      }
    } catch (catErr) {
      console.warn('Database category sync:', catErr);
    }

    // 4. Load coupons from MongoDB if available
    try {
      const dbCoupons = await CouponModel.find({}).lean();
      if (dbCoupons && dbCoupons.length > 0) {
        const formattedCoupons: Coupon[] = dbCoupons.map((doc: any) => {
          const { _id, __v, ...c } = doc;
          return { ...c, id: c.id || String(_id) };
        });
        store.coupons = formattedCoupons;
        savePersistedCoupons(formattedCoupons);
      } else if (store.coupons.length > 0) {
        for (const c of store.coupons) {
          const { _id, ...cleanC } = c as any;
          await CouponModel.findOneAndUpdate({ code: c.code }, cleanC, { upsert: true });
        }
      }
    } catch (coupErr) {
      console.warn('Database coupons sync:', coupErr);
    }

    // 5. Load settings from MongoDB if available
    try {
      const dbSettings = await SettingsModel.findOne({ settingKey: 'global_site_settings' }).lean();
      if (dbSettings) {
        const { _id, __v, settingKey, ...settings } = dbSettings as any;
        store.settings = { ...store.settings, ...settings };
        if (store.settings) {
          store.settings.supportPhone = settings.supportPhone || store.settings.supportPhone || '+91 90323 72782';
          store.settings.supportEmail = settings.supportEmail || store.settings.supportEmail || 'abhisgifts@gmail.com';
          store.settings.whatsappNumber = settings.whatsappNumber || store.settings.whatsappNumber || '+919032372782';
          store.settings.businessAddress = settings.businessAddress || store.settings.businessAddress || "Abhi's Gifts, West Prasanth Nagar, Moosarambagh, Dilsukhnagar, Hyderabad, Telangana – 500036, India";
        }
        if (store.settings.frameStock) {
          if (!store.settings.frameStock.gold) {
            store.settings.frameStock.gold = { name: 'Copper Rose Gold', inStock: true, stockCount: 850 };
          } else {
            store.settings.frameStock.gold.name = 'Copper Rose Gold';
          }
          if (!store.settings.frameStock.black || (!store.settings.frameStock.black.inStock && (store.settings.frameStock.black.stockCount ?? 0) <= 0)) {
            store.settings.frameStock.black = { name: 'Black', inStock: true, stockCount: 720 };
          } else {
            store.settings.frameStock.black.name = 'Black';
          }
          // Ensure all category visibility & configs are populated
          store.settings.frameStock.categoryVisibility = {
            ...(INITIAL_SETTINGS.frameStock?.categoryVisibility || {}),
            ...(store.settings.frameStock.categoryVisibility || {}),
          };
          store.settings.frameStock.categoryConfigs = {
            ...(INITIAL_SETTINGS.frameStock?.categoryConfigs || {}),
            ...(store.settings.frameStock.categoryConfigs || {}),
          };
        }
        savePersistedSettings(store.settings);
      } else if (store.settings) {
        await SettingsModel.findOneAndUpdate(
          { settingKey: 'global_site_settings' },
          { ...store.settings, settingKey: 'global_site_settings' },
          { upsert: true }
        );
      }
    } catch (setErr) {
      console.warn('Database settings sync:', setErr);
    }

  } catch (err) {
    console.warn('Database background initialization:', err);
  }
}

if (typeof window === 'undefined') {
  initDbSync().catch(() => {});
}

// PRODUCT METHODS
export interface ProductFilterOptions {
  category?: string;
  search?: string;
  orientation?: string;
  shape?: string;
  lighting?: string;
  finish?: string;
  minPrice?: number;
  maxPrice?: number;
  inStockOnly?: boolean;
  sortBy?: 'newest' | 'price-asc' | 'price-desc' | 'rating' | 'bestseller';
  featured?: boolean;
  bestseller?: boolean;
  newArrival?: boolean;
}

export function getAllProducts(filterOptions?: ProductFilterOptions): Product[] {
  const deletedSet = new Set(loadDeletedProductIdentifiers());
  let list = store.products.filter((p) => !isProductDeleted(p, deletedSet));

  if (filterOptions) {
    const {
      category,
      search,
      orientation,
      shape,
      lighting,
      minPrice,
      maxPrice,
      inStockOnly,
      sortBy,
      featured,
      bestseller,
      newArrival,
    } = filterOptions;

    if (category) {
      list = filterProductsByCategory(list, category);
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.shortDescription.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q)) ||
          (p.deity && p.deity.toLowerCase().includes(q))
      );
    }

    if (orientation) {
      list = list.filter((p) => p.orientation === orientation);
    }

    if (shape && shape !== 'all') {
      const s = shape.toLowerCase();
      if (s === 'portrait' || s === 'vertical') {
        list = list.filter((p) => p.shape === 'portrait' || p.orientation === 'vertical');
      } else if (s === 'landscape' || s === 'horizontal') {
        list = list.filter((p) => p.shape === 'landscape' || p.orientation === 'horizontal');
      } else if (s === 'square') {
        list = list.filter((p) => p.shape === 'square' || p.orientation === 'square');
      } else if (s === 'round') {
        list = list.filter((p) => p.tags.some((t) => t.toLowerCase().includes('round')));
      } else if (s === 'set-of-2') {
        list = list.filter((p) => p.shape === 'set-of-2' || p.tags.some((t) => t.toLowerCase().includes('set of 2') || t.toLowerCase().includes('diptych')));
      } else if (s === 'set-of-3') {
        list = list.filter((p) => p.shape === 'set-of-3' || p.tags.some((t) => t.toLowerCase().includes('set of 3') || t.toLowerCase().includes('triptych')));
      } else {
        list = list.filter((p) => p.shape === s || p.orientation === s);
      }
    }

    if (lighting) {
      if (lighting === 'led') {
        list = list.filter((p) => p.hasLedBacklight);
      } else if (lighting === 'none') {
        list = list.filter((p) => !p.hasLedBacklight);
      }
    }

    if (inStockOnly) {
      list = list.filter((p) => p.variants.some((v) => v.inStock && v.stockCount > 0));
    }

    if (typeof minPrice === 'number') {
      list = list.filter((p) => p.basePrice >= minPrice);
    }

    if (typeof maxPrice === 'number') {
      list = list.filter((p) => p.basePrice <= maxPrice);
    }

    if (featured) {
      list = list.filter((p) => p.isFeatured);
    }

    if (bestseller) {
      list = list.filter((p) => p.isBestseller);
    }

    if (newArrival) {
      list = list.filter((p) => p.isNewArrival);
    }

    if (sortBy) {
      switch (sortBy) {
        case 'price-asc':
          list.sort((a, b) => a.basePrice - b.basePrice);
          break;
        case 'price-desc':
          list.sort((a, b) => b.basePrice - a.basePrice);
          break;
        case 'rating':
          list.sort((a, b) => b.rating - a.rating);
          break;
        case 'bestseller':
          list.sort((a, b) => (b.isBestseller ? 1 : 0) - (a.isBestseller ? 1 : 0));
          break;
        case 'newest':
        default:
          list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          break;
      }
    }
  }

  return list;
}

export function getProductBySlug(slug: string): Product | null {
  const clean = slug ? slug.trim().toLowerCase() : '';
  if (!clean || isProductDeleted(clean)) return null;
  const product = store.products.find(
    (p) => !isProductDeleted(p) && (p.slug === slug || p.slug.toLowerCase() === clean || p.id === slug)
  );
  return product || null;
}

export async function fetchProductBySlug(slug: string): Promise<Product | null> {
  const clean = slug ? decodeURIComponent(slug).trim().toLowerCase() : '';
  if (!clean || isProductDeleted(clean)) return null;

  let dbConnected = false;
  try {
    const conn = await connectToDatabase();
    if (conn) {
      dbConnected = true;
      const doc = await ProductModel.findOne({
        isDeleted: { $ne: true },
        $or: [
          { slug },
          { slug: clean },
          { id: slug },
          { id: clean },
        ],
      }).lean();

      if (doc) {
        if (isProductDeleted(doc as any)) {
          deleteProductFromDatabase(clean).catch(() => {});
          return null;
        }
        const { _id, __v, ...rest } = doc as any;
        const product = { ...rest, id: rest.id || String(_id) } as Product;
        return product;
      }

      // MongoDB connected and document does NOT exist - return null!
      return null;
    }
  } catch (err) {
    console.warn('MongoDB fetchProductBySlug error:', err);
  }

  // Only fallback to in-memory store if database could not be reached
  if (!dbConnected) {
    return getProductBySlug(clean);
  }
  return null;
}

export async function fetchLiveProducts(): Promise<Product[]> {
  const deletedSet = new Set(loadDeletedProductIdentifiers());
  let dbConnected = false;
  try {
    const conn = await connectToDatabase();
    if (conn) {
      dbConnected = true;

      // Sync live deleted identifiers from MongoDB Atlas
      try {
        const dbDeleted = await DeletedProductModel.find({}).lean();
        if (dbDeleted && dbDeleted.length > 0) {
          dbDeleted.forEach((d: any) => {
            if (d.identifier) deletedSet.add(String(d.identifier).toLowerCase().trim());
          });
        }
      } catch (delErr) {
        console.warn('MongoDB DeletedProductModel sync notice:', delErr);
      }

      const dbDocs = await ProductModel.find({ isDeleted: { $ne: true } }).sort({ createdAt: -1 }).lean();
      if (dbDocs) {
        const lingering = dbDocs.filter((doc: any) => isProductDeleted(doc, deletedSet));
        if (lingering.length > 0) {
          const ids = lingering.flatMap((d: any) => [d.slug, d.id, String(d._id)].filter(Boolean));
          if (ids.length > 0) {
            deleteProductFromDatabase(ids[0], ids.slice(1)).catch(() => {});
          }
        }

        const formatted: Product[] = dbDocs
          .filter((doc: any) => !isProductDeleted(doc, deletedSet))
          .map((doc: any) => {
            const { _id, __v, ...p } = doc;
            return { ...p, id: p.id || String(_id) } as Product;
          });
        store.products = formatted;
        savePersistedProducts(formatted);
        return formatted;
      }
    }
  } catch (err) {
    console.warn('MongoDB fetchLiveProducts error:', err);
  }

  if (!dbConnected) {
    return store.products.filter((p) => !isProductDeleted(p, deletedSet));
  }
  return [];
}

export function createProduct(productData: Omit<Product, 'id' | 'createdAt'>): Product {
  const newProduct: Product = {
    ...productData,
    id: `prod-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    createdAt: new Date().toISOString(),
  };
  unrecordDeletedProduct(newProduct.slug);
  if (newProduct.id) unrecordDeletedProduct(newProduct.id);
  store.products.unshift(newProduct);
  savePersistedProducts(store.products);
  syncProductToDatabase(newProduct).catch(() => {});
  return newProduct;
}

export function updateProduct(id: string, updates: Partial<Product>): Product | null {
  const index = store.products.findIndex((p) => p.id === id || p.slug === id || (updates.slug && p.slug === updates.slug));
  if (index === -1) return null;
  store.products[index] = { ...store.products[index], ...updates };
  savePersistedProducts(store.products);
  syncProductToDatabase(store.products[index]).catch(() => {});
  return store.products[index];
}

export function deleteProduct(id: string): boolean {
  const clean = (id || '').trim();
  const cleanLower = clean.toLowerCase();
  const target = store.products.find(
    (p) => p.id === clean || p.slug === clean || p.slug.toLowerCase() === cleanLower || (p.id && p.id.toLowerCase() === cleanLower)
  );

  // Permanently mark in deleted registry
  recordDeletedProduct(clean);
  if (target) {
    if (target.slug) recordDeletedProduct(target.slug);
    if (target.id) recordDeletedProduct(target.id);
  }

  const initialLen = store.products.length;
  const deletedSet = new Set(loadDeletedProductIdentifiers());
  store.products = store.products.filter((p) => !isProductDeleted(p, deletedSet));
  savePersistedProducts(store.products);

  const additional: string[] = [];
  if (target?.slug) additional.push(target.slug);
  if (target?.id) additional.push(target.id);
  deleteProductFromDatabase(clean, additional).catch(() => {});

  return store.products.length < initialLen;
}

export function addProductReview(productSlug: string, review: Omit<ProductReview, 'id' | 'createdAt'>): ProductReview | null {
  const product = store.products.find((p) => p.slug === productSlug);
  if (!product) return null;

  const newReview: ProductReview = {
    ...review,
    id: `rev-${Date.now()}`,
    createdAt: new Date().toISOString().split('T')[0],
  };

  product.reviews = [newReview, ...product.reviews];
  // Recompute average rating
  const total = product.reviews.reduce((sum, r) => sum + r.rating, 0);
  product.rating = Number((total / product.reviews.length).toFixed(1));
  product.reviewCount = product.reviews.length;

  return newReview;
}

// CATEGORY METHODS

export async function fetchLiveCategories(): Promise<Category[]> {
  try {
    const conn = await connectToDatabase();
    if (conn) {
      const docs = await CategoryModel.find({}).lean();
      if (docs && docs.length > 0) {
        const formattedCats: Category[] = docs.map((doc: any) => {
          const { _id, __v, ...c } = doc;
          return { ...c, id: c.id || String(_id) };
        });
        store.categories = formattedCats;
        savePersistedCategories(formattedCats);
        return formattedCats;
      }
    }
  } catch (err) {
    console.warn('MongoDB fetchLiveCategories error:', err);
  }
  return [...store.categories];
}

export async function fetchCategoryBySlug(slug: string): Promise<Category | null> {
  const direct = store.categories.find((c) => c.slug === slug);
  if (direct) return direct;
  const alias = CATEGORY_SLUG_ALIASES[slug];
  if (alias) {
    const aliasCat = store.categories.find((c) => c.slug === alias);
    if (aliasCat) return aliasCat;
  }
  try {
    const conn = await connectToDatabase();
    if (conn) {
      const doc = await CategoryModel.findOne({ $or: [{ slug }, { slug: alias }] }).lean();
      if (doc) {
        const { _id, __v, ...c } = doc as any;
        return { ...c, id: c.id || String(_id) } as Category;
      }
    }
  } catch (err) {
    console.warn('MongoDB category fetch error:', err);
  }
  return null;
}

export function getAllCategories(): Category[] {
  return [...store.categories];
}

export function getCategoryBySlug(slug: string): Category | null {
  const direct = store.categories.find((c) => c.slug === slug);
  if (direct) return direct;
  const alias = CATEGORY_SLUG_ALIASES[slug];
  if (alias) {
    return store.categories.find((c) => c.slug === alias) || null;
  }
  return null;
}

export function createCategory(cat: Omit<Category, 'id'>): Category {
  const newCat: Category = {
    ...cat,
    id: `cat-${Date.now()}`,
    itemCount: 0,
  };
  store.categories.push(newCat);
  savePersistedCategories(store.categories);
  return newCat;
}

// ORDER METHODS
export function getAllOrders(filterStatus?: string, search?: string): Order[] {
  let list = [...store.orders];

  if (filterStatus && filterStatus !== 'All') {
    list = list.filter((o) => o.orderStatus === filterStatus);
  }

  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    list = list.filter(
      (o) =>
        o.id.toLowerCase().includes(q) ||
        o.customer.fullName.toLowerCase().includes(q) ||
        o.customer.mobile.includes(q) ||
        o.customer.email.toLowerCase().includes(q)
    );
  }

  return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}


export async function fetchOrderById(id: string): Promise<Order | null> {
  const inMem = store.orders.find((o) => o.id === id);
  try {
    const conn = await connectToDatabase();
    if (conn) {
      const doc = await OrderModel.findOne({
        $or: [{ orderId: id }, { id: id }],
      }).lean();
      if (doc) {
        const { _id, __v, ...rest } = doc as any;
        const formatted = { ...rest, id: rest.orderId || rest.id || String(_id) } as Order;
        const existingIdx = store.orders.findIndex((o) => o.id === formatted.id);
        if (existingIdx >= 0) {
          store.orders[existingIdx] = formatted;
        } else {
          store.orders.unshift(formatted);
        }
        savePersistedOrders(store.orders);
        return formatted;
      }
    }
  } catch (err) {
    console.warn('MongoDB fetchOrderById error:', err);
  }
  return inMem || null;
}

export function getOrderById(id: string): Order | null {
  return store.orders.find((o) => o.id === id) || null;
}

export function createOrder(data: Omit<Order, 'id' | 'createdAt' | 'updatedAt'>): Order {
  const orderId = `AG-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
  const now = new Date().toISOString();

  const newOrder: Order = {
    ...data,
    id: orderId,
    createdAt: now,
    updatedAt: now,
  };

  store.orders.unshift(newOrder);
  savePersistedOrders(store.orders);
  syncOrderToDatabase(newOrder).catch(() => {});

  // Decrement variant stock counts safely
  newOrder.items.forEach((item) => {
    const product = store.products.find((p) => p.id === item.productId);
    if (product) {
      const variant = product.variants.find((v) => v.id === item.variantId);
      if (variant) {
        variant.stockCount = Math.max(0, variant.stockCount - item.quantity);
        if (variant.stockCount === 0) {
          variant.inStock = false;
        }
      }
    }
  });
  savePersistedProducts(store.products);

  return newOrder;
}

export function updateOrderStatus(
  orderId: string,
  orderStatus: OrderStatus,
  trackingNumber?: string,
  courierPartner?: string,
  paymentStatus?: PaymentStatus
): Order | null {
  const order = store.orders.find((o) => o.id === orderId);
  if (!order) return null;

  const prevStatus = order.orderStatus;
  order.orderStatus = orderStatus;
  if (trackingNumber !== undefined) order.trackingNumber = trackingNumber;
  if (courierPartner !== undefined) order.courierPartner = courierPartner;
  if (paymentStatus) order.paymentStatus = paymentStatus;
  order.updatedAt = new Date().toISOString();

  // If order is cancelled and items were not previously restocked, return items to inventory
  if (orderStatus === 'Cancelled' && prevStatus !== 'Cancelled' && !(order as any).isRestocked) {
    (order.items || []).forEach((item) => {
      const product = store.products.find((p) => p.id === item.productId || p.slug === item.slug);
      if (product) {
        const variant = product.variants.find((v) => v.id === item.variantId);
        if (variant) {
          variant.stockCount = (variant.stockCount || 0) + (item.quantity || 1);
          variant.inStock = variant.stockCount > 0;
        }
      }
    });
    (order as any).isRestocked = true;
    savePersistedProducts(store.products);
  }

  savePersistedOrders(store.orders);
  syncOrderToDatabase(order).catch(() => {});
  return order;
}

export function updateOrderPayment(
  orderId: string,
  data: {
    paymentStatus: 'Paid' | 'Pending' | 'Failed' | 'Refunded';
    paymentMethod?: 'Razorpay' | 'Online' | 'WhatsApp' | 'COD';
    razorpayPaymentId?: string;
    razorpayOrderId?: string;
    orderStatus?: OrderStatus;
  }
): Order | null {
  const order = store.orders.find((o) => o.id === orderId);
  if (!order) return null;

  order.paymentStatus = data.paymentStatus;
  if (data.paymentMethod) order.paymentMethod = data.paymentMethod;
  if (data.razorpayPaymentId) order.razorpayPaymentId = data.razorpayPaymentId;
  if (data.razorpayOrderId) order.razorpayOrderId = data.razorpayOrderId;
  if (data.orderStatus) order.orderStatus = data.orderStatus;
  order.updatedAt = new Date().toISOString();

  savePersistedOrders(store.orders);
  syncOrderToDatabase(order).catch(() => {});
  return order;
}

export function deleteOrder(orderId: string): boolean {
  if (!orderId) return false;
  recordDeletedOrderId(orderId);

  const prevLen = store.orders.length;
  store.orders = store.orders.filter((o) => o.id !== orderId && (o as any).orderId !== orderId);
  savePersistedOrders(store.orders);

  // Permanently delete from MongoDB Atlas if connected
  connectToDatabase()
    .then(async (conn) => {
      if (conn) {
        await OrderModel.deleteMany({ $or: [{ id: orderId }, { orderId: orderId }] });
        if (conn.connection?.db) {
          await conn.connection.db.collection('orders').deleteMany({
            $or: [{ id: orderId }, { orderId: orderId }]
          });
        }
      }
    })
    .catch((e) => console.warn('MongoDB order delete error:', e));

  return store.orders.length < prevLen;
}

// COUPON METHODS
export function getAllCoupons(): Coupon[] {
  return [...store.coupons];
}

export function getCouponByCode(code: string): Coupon | null {
  const cleanCode = code.trim().toUpperCase();
  return store.coupons.find((c) => c.code.toUpperCase() === cleanCode) || null;
}

export interface ValidateCouponOptions {
  customerIdentifier?: string; // mobile number or email
  items?: Array<{ productId?: string; slug?: string; unitPrice?: number; quantity?: number }>;
}

export function validateCoupon(
  code: string,
  subtotal: number,
  options?: ValidateCouponOptions
): {
  valid: boolean;
  discountAmount: number;
  coupon?: Coupon;
  message?: string;
  discountType?: 'percentage' | 'fixed';
  discountValue?: number;
} {
  const cleanCode = code.trim().toUpperCase();
  const coupon = store.coupons.find((c) => c.code.toUpperCase() === cleanCode);

  if (!coupon) {
    return { valid: false, discountAmount: 0, message: `Coupon code "${cleanCode}" does not exist.` };
  }

  if (!coupon.active) {
    return { valid: false, discountAmount: 0, message: 'This coupon is currently inactive.' };
  }

  const startDate = coupon.startDate || coupon.validFrom;
  if (startDate && new Date(startDate).getTime() > Date.now()) {
    return { valid: false, discountAmount: 0, message: `This coupon will be valid starting from ${startDate}.` };
  }

  const expiryDate = coupon.expiryDate || coupon.expiresAt;
  if (expiryDate && new Date(expiryDate).getTime() < Date.now()) {
    return { valid: false, discountAmount: 0, message: 'This coupon has expired.' };
  }

  // Total usage limit check
  if (coupon.usageLimit && coupon.usageLimit > 0 && (coupon.usageCount || 0) >= coupon.usageLimit) {
    return { valid: false, discountAmount: 0, message: 'This coupon has reached its maximum total usage limit.' };
  }

  // Per-customer usage limit check
  if (options?.customerIdentifier && coupon.perCustomerLimit && coupon.perCustomerLimit > 0) {
    const cleanCustomer = options.customerIdentifier.trim().toLowerCase();
    const customerUsedCount = (coupon.usedBy || []).filter(
      (u) => u.customer.trim().toLowerCase() === cleanCustomer
    ).length;

    if (customerUsedCount >= coupon.perCustomerLimit) {
      return {
        valid: false,
        discountAmount: 0,
        message: `You have reached the maximum redemption limit (${coupon.perCustomerLimit} use${coupon.perCustomerLimit === 1 ? '' : 's'}) for this coupon.`,
      };
    }
  }

  // Minimum order value check
  if (subtotal < coupon.minOrderValue) {
    return {
      valid: false,
      discountAmount: 0,
      message: `Minimum order value of ₹${coupon.minOrderValue.toLocaleString('en-IN')} required for coupon "${coupon.code}". (Current cart: ₹${subtotal.toLocaleString('en-IN')})`,
    };
  }

  // Applicable directly to all products across the catalog
  let discount = 0;
  if (coupon.discountType === 'percentage') {
    discount = (subtotal * coupon.discountValue) / 100;
    if (coupon.maxDiscount && discount > coupon.maxDiscount) {
      discount = coupon.maxDiscount;
    }
  } else {
    discount = Math.min(coupon.discountValue, subtotal);
  }

  const finalDiscount = Math.round(Math.min(discount, subtotal));

  return {
    valid: true,
    discountAmount: finalDiscount,
    coupon,
    discountType: coupon.discountType,
    discountValue: coupon.discountValue,
    message: `Coupon "${coupon.code}" applied successfully! You saved ₹${finalDiscount.toLocaleString('en-IN')}.`,
  };
}

export function createCoupon(coupon: Coupon): Coupon {
  const cleanCode = coupon.code.trim().toUpperCase();
  const deletedCodes = new Set(loadDeletedCouponCodes());
  if (deletedCodes.has(cleanCode)) {
    deletedCodes.delete(cleanCode);
    saveDeletedCouponCodes(Array.from(deletedCodes));
  }
  const normalized: Coupon = {
    ...coupon,
    code: cleanCode,
    startDate: coupon.startDate || coupon.validFrom || new Date().toISOString().split('T')[0],
    validFrom: coupon.validFrom || coupon.startDate || new Date().toISOString().split('T')[0],
    expiryDate: coupon.expiryDate || coupon.expiresAt || '2027-12-31',
    expiresAt: coupon.expiresAt || coupon.expiryDate || '2027-12-31',
    usageCount: coupon.usageCount || 0,
    totalDiscountGiven: coupon.totalDiscountGiven || 0,
    usedBy: coupon.usedBy || [],
    applicableProducts: coupon.applicableProducts || ['all'],
    createdAt: coupon.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const existingIdx = store.coupons.findIndex((c) => c.code.toUpperCase() === cleanCode);
  if (existingIdx !== -1) {
    store.coupons[existingIdx] = {
      ...store.coupons[existingIdx],
      ...normalized,
    };
  } else {
    store.coupons.unshift(normalized);
  }
  savePersistedCoupons(store.coupons);
  return normalized;
}

export function updateCoupon(code: string, updates: Partial<Coupon>): Coupon | null {
  const cleanCode = code.trim().toUpperCase();
  const existingIdx = store.coupons.findIndex((c) => c.code.toUpperCase() === cleanCode);
  if (existingIdx === -1) return null;

  const current = store.coupons[existingIdx];
  const updated: Coupon = {
    ...current,
    ...updates,
    code: updates.code ? updates.code.trim().toUpperCase() : current.code,
    startDate: updates.startDate || updates.validFrom || current.startDate || current.validFrom,
    validFrom: updates.validFrom || updates.startDate || current.validFrom || current.startDate,
    expiryDate: updates.expiryDate || updates.expiresAt || current.expiryDate || current.expiresAt,
    expiresAt:
      updates.expiresAt ||
      updates.expiryDate ||
      current.expiresAt ||
      current.expiryDate ||
      '2027-12-31',
    updatedAt: new Date().toISOString(),
  };

  store.coupons[existingIdx] = updated;
  savePersistedCoupons(store.coupons);
  return updated;
}

export function recordCouponUsage(
  code: string,
  record: { customer: string; orderId: string; discountAmount: number }
): boolean {
  const cleanCode = code.trim().toUpperCase();
  const index = store.coupons.findIndex((c) => c.code.toUpperCase() === cleanCode);
  if (index === -1) return false;

  const current = store.coupons[index];
  const updatedUsedBy = [
    ...(current.usedBy || []),
    {
      customer: record.customer.trim().toLowerCase(),
      orderId: record.orderId,
      date: new Date().toISOString(),
      discountAmount: record.discountAmount,
    },
  ];

  store.coupons[index] = {
    ...current,
    usageCount: (current.usageCount || 0) + 1,
    totalDiscountGiven: (current.totalDiscountGiven || 0) + record.discountAmount,
    usedBy: updatedUsedBy,
    updatedAt: new Date().toISOString(),
  };

  savePersistedCoupons(store.coupons);
  return true;
}

export function deleteCoupon(code: string): boolean {
  const cleanCode = code.trim().toUpperCase();
  const deletedCodes = new Set(loadDeletedCouponCodes());
  deletedCodes.add(cleanCode);
  saveDeletedCouponCodes(Array.from(deletedCodes));

  const initialLen = store.coupons.length;
  store.coupons = store.coupons.filter((c) => c.code.toUpperCase() !== cleanCode);
  savePersistedCoupons(store.coupons);
  return true;
}


export async function syncSettingsToDatabase(settings: SiteSettings) {
  try {
    const conn = await connectToDatabase();
    if (conn) {
      await SettingsModel.findOneAndUpdate(
        { settingKey: 'global_site_settings' },
        { ...settings, settingKey: 'global_site_settings' },
        { upsert: true, new: true }
      );
    }
  } catch (err) {
    console.warn('MongoDB sync settings error:', err);
  }
}

export async function fetchLiveSettings(): Promise<SiteSettings> {
  try {
    const conn = await connectToDatabase();
    if (conn) {
      const doc = await SettingsModel.findOne({ settingKey: 'global_site_settings' }).lean();
      if (doc) {
        const { _id, __v, settingKey, ...settings } = doc as any;
        store.settings = { ...store.settings, ...settings };
        savePersistedSettings(store.settings);
        return { ...store.settings };
      }
    }
  } catch (err) {
    console.warn('MongoDB fetchLiveSettings error:', err);
  }
  return { ...store.settings };
}

// SETTINGS METHODS
export function getSiteSettings(): SiteSettings {
  return { ...store.settings };
}

export function updateSiteSettings(updates: Partial<SiteSettings>): SiteSettings {
  store.settings = {
    ...store.settings,
    ...updates,
    promotionalOffer: updates.promotionalOffer
      ? { ...(store.settings.promotionalOffer || {}), ...updates.promotionalOffer }
      : store.settings.promotionalOffer,
    frameStock: updates.frameStock
      ? {
          gold: { ...(store.settings.frameStock?.gold || { name: 'Copper Rose Gold', inStock: true, stockCount: 850 }), ...(updates.frameStock.gold || {}) },
          black: { ...(store.settings.frameStock?.black || { name: 'Black', inStock: true, stockCount: 720 }), ...(updates.frameStock.black || {}) },
          categoryVisibility: updates.frameStock.categoryVisibility !== undefined
            ? { ...(store.settings.frameStock?.categoryVisibility || {}), ...(updates.frameStock.categoryVisibility || {}) }
            : store.settings.frameStock?.categoryVisibility,
          categoryConfigs: updates.frameStock.categoryConfigs !== undefined
            ? { ...(store.settings.frameStock?.categoryConfigs || {}), ...(updates.frameStock.categoryConfigs || {}) }
            : store.settings.frameStock?.categoryConfigs,
        }
      : store.settings.frameStock,
  };
  savePersistedSettings(store.settings);
  syncSettingsToDatabase(store.settings).catch(() => {});
  return { ...store.settings };
}



export function deleteCustomerData(mobile: string, email?: string): number {
  const cleanMobile = (mobile || '').replace(/[^0-9]/g, '');
  const cleanEmail = (email || '').trim().toLowerCase();

  const prevOrderCount = store.orders.length;
  const deletedOrders: Order[] = [];

  store.orders = store.orders.filter((o) => {
    const oMobile = (o.customer?.mobile || '').replace(/[^0-9]/g, '');
    const oEmail = (o.customer?.email || '').trim().toLowerCase();
    const matchMobile = cleanMobile && (
      oMobile === cleanMobile ||
      (oMobile.length >= 10 && cleanMobile.length >= 10 && (
        oMobile.endsWith(cleanMobile.slice(-10)) || cleanMobile.endsWith(oMobile.slice(-10))
      ))
    );
    const matchEmail = cleanEmail && oEmail === cleanEmail;
    const shouldDelete = matchMobile || matchEmail;
    if (shouldDelete) {
      deletedOrders.push(o);
    }
    return !shouldDelete;
  });

  // Permanently blacklist deleted order IDs so they never revive
  deletedOrders.forEach((o) => recordDeletedOrderId(o.id));
  savePersistedOrders(store.orders);

  // Filter enquiries
  store.enquiries = store.enquiries.filter((e) => {
    const eMobile = (e.phone || '').replace(/[^0-9]/g, '');
    const eEmail = (e.email || '').trim().toLowerCase();
    const matchMobile = cleanMobile && (
      eMobile === cleanMobile ||
      (eMobile.length >= 10 && cleanMobile.length >= 10 && (
        eMobile.endsWith(cleanMobile.slice(-10)) || cleanMobile.endsWith(eMobile.slice(-10))
      ))
    );
    const matchEmail = cleanEmail && eEmail === cleanEmail;
    return !(matchMobile || matchEmail);
  });
  savePersistedEnquiries(store.enquiries);

  return prevOrderCount - store.orders.length;
}

export function resetCustomerActivity() {
  store.orders.forEach((o) => recordDeletedOrderId(o.id));
  store.orders = [];
  savePersistedOrders([]);
  store.enquiries = [];
  savePersistedEnquiries([]);
  if (Array.isArray(store.coupons)) {
    store.coupons.forEach((c) => {
      c.usageCount = 0;
      c.totalDiscountGiven = 0;
      c.usedBy = [];
    });
    savePersistedCoupons(store.coupons);
  }
}

// ENQUIRIES
export function getAllEnquiries(): ContactEnquiry[] {
  return [...store.enquiries];
}

export function createEnquiry(data: Omit<ContactEnquiry, 'id' | 'status' | 'createdAt'>): ContactEnquiry {
  const newEnq: ContactEnquiry = {
    ...data,
    id: `enq-${Date.now()}`,
    status: 'new',
    createdAt: new Date().toISOString(),
  };
  store.enquiries.unshift(newEnq);
  savePersistedEnquiries(store.enquiries);
  return newEnq;
}

// DASHBOARD STATS
export function getDashboardStats() {
  const orders = store.orders;
  const totalRevenue = orders
    .filter((o) => o.paymentStatus === 'Paid' || o.orderStatus === 'Delivered')
    .reduce((sum, o) => sum + o.totalAmount, 0);

  const totalOrders = orders.length;
  const pendingOrders = orders.filter(
    (o) => o.orderStatus === 'Pending' || o.orderStatus === 'Confirmed' || o.orderStatus === 'Framing & Production'
  ).length;
  const deliveredOrders = orders.filter((o) => o.orderStatus === 'Delivered').length;

  // Aggregate Customers
  const customerMap = new Map<string, any>();
  orders.forEach((o) => {
    const rawPhone = (o.customer?.mobile || '').trim();
    const phone = rawPhone.replace(/[^0-9]/g, '') || (o.customer?.email || '').trim().toLowerCase();
    if (!phone) return;

    if (!customerMap.has(phone)) {
      customerMap.set(phone, {
        fullName: o.customer.fullName,
        mobile: o.customer.mobile,
        email: o.customer.email,
        city: o.customer.city,
        state: o.customer.state,
        totalOrders: 1,
        totalSpent: Number(o.totalAmount) || 0,
        lastOrderDate: o.createdAt,
        lastOrderId: o.id,
        lastOrderStatus: o.orderStatus,
      });
    } else {
      const existing = customerMap.get(phone);
      existing.totalOrders += 1;
      existing.totalSpent += Number(o.totalAmount) || 0;
      if (new Date(o.createdAt) > new Date(existing.lastOrderDate)) {
        existing.lastOrderDate = o.createdAt;
        existing.lastOrderId = o.id;
        existing.lastOrderStatus = o.orderStatus;
        existing.fullName = o.customer.fullName;
        existing.city = o.customer.city;
        existing.state = o.customer.state;
      }
    }
  });

  const totalCustomers = customerMap.size;
  const repeatCustomers = Array.from(customerMap.values()).filter((c) => c.totalOrders > 1).length;
  const recentCustomers = Array.from(customerMap.values())
    .sort((a, b) => new Date(b.lastOrderDate).getTime() - new Date(a.lastOrderDate).getTime())
    .slice(0, 5);

  // Low stock products count
  let lowStockCount = 0;
  store.products.forEach((p) => {
    const hasLowVariant = p.variants.some((v) => v.stockCount <= 5);
    if (hasLowVariant) lowStockCount++;
  });

  return {
    totalRevenue,
    totalOrders,
    pendingOrders,
    deliveredOrders,
    totalCustomers,
    repeatCustomers,
    recentCustomers,
    lowStockCount,
    totalProducts: store.products.length,
    recentOrders: orders.slice(0, 5),
  };
}
