import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import { requireAdminSession } from '@/lib/admin-session';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const tournamentId = searchParams.get('tournamentId');

    if (tournamentId) {
      const tId = parseInt(tournamentId, 10);
      if (!isNaN(tId)) {
        const announcements = await db.orm.public.Announcement.where({ tournamentId: tId }).all();
        return NextResponse.json({ announcements });
      }
    }

    const announcements = await db.orm.public.Announcement.all();
    return NextResponse.json({ announcements });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load announcements';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const { errorResponse } = requireAdminSession(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const tournamentId = Number(body.tournamentId);
    const title = body.title?.trim();
    const content = body.content?.trim();

    if (!tournamentId || !title || !content) {
      return NextResponse.json({ error: 'tournamentId, title, and content are required' }, { status: 400 });
    }

    const announcement = await db.orm.public.Announcement.create({
      tournamentId,
      title,
      content,
    });

    return NextResponse.json({ announcement }, { status: 201 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to publish announcement';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const { errorResponse } = requireAdminSession(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'ID is required' }, { status: 400 });
    }

    await db.orm.public.Announcement.where({ id: parseInt(id, 10) }).delete();
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete announcement';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
