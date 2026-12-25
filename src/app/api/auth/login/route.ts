import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import crypto from 'crypto';

function hashPassword(password: string): string {
  return crypto.createHash('sha256').update(password).digest('hex');
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { identifier, password } = body;

    if (!identifier?.trim()) {
      return NextResponse.json(
        { error: 'Gamer Tag / Username is required.' },
        { status: 400 }
      );
    }

    const cleanIdentifier = identifier.trim().toLowerCase();

    let user = await db.orm.public.User.where({ username: cleanIdentifier }).first();
    if (!user && cleanIdentifier.includes('@')) {
      user = await db.orm.public.User.where({ email: cleanIdentifier }).first();
    }
    if (!user) {
      const allUsers = await db.orm.public.User.all();
      user = allUsers.find(
        (u) => u.role !== 'ADMIN' && u.name.trim().toLowerCase() === cleanIdentifier
      ) || null;
    }

    if (!user) {
      return NextResponse.json(
        { error: 'Player profile not found. You can enter as a Guest or create an optional profile.' },
        { status: 404 }
      );
    }

    if (user.role === 'ADMIN') {
      return NextResponse.json(
        { error: 'Invalid gamer tag or password.' },
        { status: 401 }
      );
    }

    let favoriteTeam: string | null = null;
    if (user.bio) {
      try {
        const meta = JSON.parse(user.bio);
        if (meta?.team) favoriteTeam = meta.team;
        if (meta && meta.pwd) {
          if (!password) {
            return NextResponse.json(
              { error: 'Please enter your account password.' },
              { status: 400 }
            );
          }
          const hashed = hashPassword(password.trim());
          if (meta.pwd !== hashed) {
            return NextResponse.json(
              { error: 'Incorrect password. Please try again.' },
              { status: 401 }
            );
          }
        }
      } catch {
        // Legacy plain text bio without password
      }
    }

    return NextResponse.json({
      message: `Welcome back, ${user.name}!`,
      user: {
        id: user.id,
        name: user.name,
        username: user.username,
        role: user.role,
        eloRating: user.eloRating,
        favoriteTeam,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to sign in';
    console.error('Login error:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
