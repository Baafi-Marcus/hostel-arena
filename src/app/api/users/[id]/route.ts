import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import { requireAdminSession } from '@/lib/admin-session';
import { recomputeCompetitionStandings } from '@/lib/standings-helper';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = requireAdminSession(request);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const userId = parseInt(id, 10);
    if (isNaN(userId)) {
      return NextResponse.json({ error: 'Invalid player ID' }, { status: 400 });
    }

    const existing = await db.orm.public.User.where({ id: userId }).first();
    if (!existing) {
      return NextResponse.json({ error: 'Player not found' }, { status: 404 });
    }

    const body = await request.json();
    const updateData: Record<string, unknown> = {};

    if (body.name !== undefined && body.name.trim()) {
      updateData.name = body.name.trim();
    }
    if (body.eloRating !== undefined) {
      updateData.eloRating = Number(body.eloRating) || 1200;
    }
    if (body.favoriteTeam !== undefined) {
      let meta: Record<string, unknown> = {};
      if (existing.bio) {
        try {
          meta = JSON.parse(existing.bio);
        } catch {
          // ignore
        }
      }
      meta.team = body.favoriteTeam?.trim() || null;
      updateData.bio = JSON.stringify(meta);
    }

    const updated = await db.orm.public.User.where({ id: userId }).update(updateData);
    return NextResponse.json({
      user: updated
        ? {
            id: updated.id,
            name: updated.name,
            username: updated.username,
            role: updated.role,
            eloRating: updated.eloRating,
          }
        : null,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update player';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = requireAdminSession(request);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const userId = parseInt(id, 10);
    if (isNaN(userId)) {
      return NextResponse.json({ error: 'Invalid player ID' }, { status: 400 });
    }

    const target = await db.orm.public.User.where({ id: userId }).first();
    if (!target) {
      return NextResponse.json({ error: 'Player not found' }, { status: 404 });
    }
    if (target.role === 'ADMIN') {
      return NextResponse.json({ error: 'Cannot delete admin user' }, { status: 400 });
    }

    const [participations, notifications, disputesRaised, allMatches, allStandings] =
      await Promise.all([
        db.orm.public.TournamentParticipant.where({ userId }).all(),
        db.orm.public.Notification.where({ userId }).all(),
        db.orm.public.MatchDispute.where({ raisedById: userId }).all(),
        db.orm.public.Match.all(),
        db.orm.public.Standing.all(),
      ]);

    const partIds = new Set(participations.map((p) => p.id));
    const affectedTournamentIds = Array.from(new Set(participations.map((p) => p.tournamentId)));

    const involvedMatches = allMatches.filter(
      (m) => partIds.has(m.homeParticipantId) || partIds.has(m.awayParticipantId)
    );
    const involvedMatchIds = new Set(involvedMatches.map((m) => m.id));

    const allDisputes = await db.orm.public.MatchDispute.all();
    await Promise.all(
      allDisputes
        .filter((d) => involvedMatchIds.has(d.matchId) || d.raisedById === userId)
        .map((d) => db.orm.public.MatchDispute.where({ id: d.id }).delete())
    );

    await Promise.all([
      ...notifications.map((n) => db.orm.public.Notification.where({ id: n.id }).delete()),
      ...disputesRaised.map((d) => db.orm.public.MatchDispute.where({ id: d.id }).delete()),
      ...involvedMatches.map((m) => db.orm.public.Match.where({ id: m.id }).delete()),
      ...allStandings
        .filter((s) => partIds.has(s.participantId))
        .map((s) => db.orm.public.Standing.where({ id: s.id }).delete()),
    ]);

    await Promise.all(
      participations.map((p) => db.orm.public.TournamentParticipant.where({ id: p.id }).delete())
    );

    await db.orm.public.User.where({ id: userId }).delete();

    await Promise.all(
      affectedTournamentIds.map((tId) => recomputeCompetitionStandings(tId))
    );

    return NextResponse.json({ success: true, message: `Player #${userId} removed` });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete player';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
