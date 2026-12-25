import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import crypto from 'crypto';

function hashPassword(password: string): string {
  return crypto.createHash('sha256').update(password).digest('hex');
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { name, username, password, favoriteTeam, termsAccepted } = body;

    if (!name?.trim()) {
      return NextResponse.json(
        { error: 'Player name is required.' },
        { status: 400 }
      );
    }

    // Everything besides name is optional
    const allUsers = await db.orm.public.User.all();
    const existingUsernames = new Set(allUsers.map((u) => u.username.toLowerCase()));
    const existingEmails = new Set(allUsers.map((u) => u.email.toLowerCase()));

    const rawTag = username?.trim() || name.trim();
    const cleanBase = rawTag.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'player';

    let finalUsername = cleanBase;
    if (username?.trim()) {
      // If user explicitly chose a gamer tag, reject if already taken
      if (existingUsernames.has(finalUsername)) {
        return NextResponse.json(
          { error: 'This Gamer Tag is already taken. Please choose another or leave it blank.' },
          { status: 409 }
        );
      }
    } else {
      let idx = 2;
      while (existingUsernames.has(finalUsername)) {
        finalUsername = `${cleanBase}_${idx++}`;
      }
    }

    let generatedEmail = `${finalUsername}@footyarena.gg`;
    let eIdx = 2;
    while (existingEmails.has(generatedEmail)) {
      generatedEmail = `${finalUsername}_${eIdx++}@footyarena.gg`;
    }

    const meta: Record<string, unknown> = {
      team: favoriteTeam?.trim() || null,
      termsAccepted: Boolean(termsAccepted),
    };

    if (password && password.trim().length > 0) {
      if (password.trim().length < 4) {
        return NextResponse.json(
          { error: 'If setting a password, please use at least 4 characters.' },
          { status: 400 }
        );
      }
      meta.pwd = hashPassword(password.trim());
    }

    const newUser = await db.orm.public.User.create({
      name: name.trim(),
      username: finalUsername,
      email: generatedEmail,
      role: 'PLAYER',
      bio: JSON.stringify(meta),
      eloRating: 1200,
    });

    return NextResponse.json(
      {
        message: 'Welcome to FOOTY ARENA!',
        user: {
          id: newUser.id,
          name: newUser.name,
          username: newUser.username,
          role: newUser.role,
          eloRating: newUser.eloRating,
          favoriteTeam: favoriteTeam?.trim() || null,
        },
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create profile';
    console.error('Registration error:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
