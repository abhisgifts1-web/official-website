import { NextRequest, NextResponse } from 'next/server';
import { DEFAULT_ADMIN, verifyPassword, createAdminToken, ADMIN_COOKIE_NAME } from '@/lib/auth';
import { connectToDatabase } from '@/lib/db/mongodb';
import { UserModel } from '@/lib/db/models/User';
import { AdminUser } from '@/types';
import { checkRateLimit, clearRateLimit, getClientIp } from '@/lib/security/rateLimit';

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);

    // Rate Limiting: Max 5 failed attempts per 15 minutes (900,000 ms) per IP
    const rateLimitCheck = checkRateLimit({
      key: `login_ip_${ip}`,
      limit: 5,
      windowMs: 15 * 60 * 1000,
    });

    if (!rateLimitCheck.allowed) {
      const waitMinutes = Math.ceil(rateLimitCheck.resetMs / (60 * 1000));
      return NextResponse.json(
        {
          success: false,
          error: `Too many failed login attempts. For security, please wait ${waitMinutes} minute(s) before trying again.`,
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(Math.ceil(rateLimitCheck.resetMs / 1000)),
          },
        }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { success: false, error: 'Invalid request payload' },
        { status: 400 }
      );
    }

    const { email, password } = body;

    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Email and password are required.' },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes('@') || cleanEmail.length > 120) {
      return NextResponse.json(
        { success: false, error: 'Invalid email address format.' },
        { status: 400 }
      );
    }

    // Check database first for registered staff members
    let userRecord: AdminUser | null = null;
    try {
      await connectToDatabase();
      const dbUser = await UserModel.findOne({ email: cleanEmail });
      if (dbUser) {
        const isMatch = await verifyPassword(password, dbUser.passwordHash);
        if (isMatch) {
          userRecord = {
            id: dbUser._id.toString(),
            email: dbUser.email,
            name: dbUser.name,
            role: dbUser.role,
            avatar: dbUser.avatar || '',
          };
        }
      }
    } catch {
      // DB connection failed or offline; fallback to DEFAULT_ADMIN check
    }

    // Fallback to configured DEFAULT_ADMIN if not matched in DB
    if (!userRecord && cleanEmail === DEFAULT_ADMIN.email.toLowerCase()) {
      const isValid = await verifyPassword(password, DEFAULT_ADMIN.passwordHash);
      if (isValid) {
        userRecord = {
          id: DEFAULT_ADMIN.id,
          email: DEFAULT_ADMIN.email,
          name: DEFAULT_ADMIN.name,
          role: DEFAULT_ADMIN.role,
          avatar: DEFAULT_ADMIN.avatar || '',
        };
      }
    }

    if (!userRecord) {
      return NextResponse.json(
        { success: false, error: 'Invalid administrator credentials.' },
        { status: 401 }
      );
    }

    // Login successful: reset rate limit for this IP
    clearRateLimit(`login_ip_${ip}`);

    const token = await createAdminToken(userRecord);

    const response = NextResponse.json({
      success: true,
      user: userRecord,
    });

    // Set secure HttpOnly cookie
    response.cookies.set({
      name: ADMIN_COOKIE_NAME,
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7, // 7 days
    });

    return response;
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
