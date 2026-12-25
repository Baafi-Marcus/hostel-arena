import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import crypto from 'crypto';
import {
  attachAdminCookie,
  clearAdminCookie,
  getAdminSessionFromRequest,
} from '@/lib/admin-session';

function hashCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim()).digest('hex');
}

function isAdminPasscodeConfigured(adminUser: { bio?: string | null } | null): boolean {
  if (!adminUser?.bio) return false;
  try {
    const parsed = JSON.parse(adminUser.bio);
    return Boolean(parsed && (parsed.adminCode || parsed.pwd));
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  try {
    const adminUser = await db.orm.public.User.where({ role: 'ADMIN' }).first();
    const isSetup = isAdminPasscodeConfigured(adminUser);
    const session = getAdminSessionFromRequest(request);

    return NextResponse.json({
      isSetup,
      adminName: adminUser?.name || null,
      admin: session
        ? {
            id: session.id,
            name: session.name,
            username: session.username,
            role: 'ADMIN',
          }
        : null,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Admin status error';
    console.error('Admin status check error:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, adminCode, adminName } = body;

    if (action === 'logout') {
      const res = NextResponse.json({ success: true, message: 'Admin session locked.' });
      return clearAdminCookie(res, request);
    }

    if (!adminCode?.trim()) {
      return NextResponse.json({ error: 'Admin security code is required.' }, { status: 400 });
    }

    const hashed = hashCode(adminCode);

    if (action === 'setup') {
      let admin = await db.orm.public.User.where({ role: 'ADMIN' }).first();
      if (isAdminPasscodeConfigured(admin)) {
        return NextResponse.json(
          { error: 'An admin security code is already configured. Please sign in instead.' },
          { status: 403 }
        );
      }

      if (!admin) {
        admin = await db.orm.public.User.create({
          name: adminName?.trim() || 'Arena Director',
          username: 'arena_admin',
          email: 'admin@footyarena.gg',
          role: 'ADMIN',
          eloRating: 1600,
        });
      }

      let meta: Record<string, unknown> = {};
      if (admin.bio) {
        try {
          meta = JSON.parse(admin.bio);
        } catch {
          // ignore plain text bio
        }
      }
      meta.adminCode = hashed;
      meta.pwd = hashed;
      if (adminName?.trim()) {
        meta.displayName = adminName.trim();
      }

      const finalName = adminName?.trim() || admin.name;
      await db.orm.public.User.where({ id: admin.id }).update({
        bio: JSON.stringify(meta),
        ...(adminName?.trim() ? { name: finalName } : {}),
      });

      const adminInfo = {
        id: admin.id,
        name: finalName,
        role: 'ADMIN' as const,
        username: admin.username,
      };
      const res = NextResponse.json({
        success: true,
        message: 'Admin security code successfully initialized.',
        admin: adminInfo,
      });
      return attachAdminCookie(res, adminInfo, request);
    }

    if (action === 'login') {
      const admins = await db.orm.public.User.where({ role: 'ADMIN' }).all();
      let matchedAdmin: (typeof admins)[number] | null = null;

      for (const a of admins) {
        if (a.bio) {
          try {
            const parsed = JSON.parse(a.bio);
            if (parsed && (parsed.adminCode === hashed || parsed.pwd === hashed)) {
              matchedAdmin = a;
              break;
            }
          } catch {
            // ignore non-json bio
          }
        }
      }

      if (!matchedAdmin) {
        return NextResponse.json(
          { error: 'Invalid admin security code. Access denied.' },
          { status: 401 }
        );
      }

      const adminInfo = {
        id: matchedAdmin.id,
        name: matchedAdmin.name,
        role: 'ADMIN' as const,
        username: matchedAdmin.username,
      };
      const res = NextResponse.json({
        success: true,
        message: 'Access granted.',
        admin: adminInfo,
      });
      return attachAdminCookie(res, adminInfo, request);
    }

    return NextResponse.json({ error: 'Invalid action specified.' }, { status: 400 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Admin auth error';
    console.error('Admin auth error:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const res = NextResponse.json({ success: true, message: 'Admin session locked.' });
  return clearAdminCookie(res, request);
}
