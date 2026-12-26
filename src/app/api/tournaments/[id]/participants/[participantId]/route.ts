import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import { requireAdminSession } from '@/lib/admin-session';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; participantId: string }> }
) {
  const { errorResponse } = requireAdminSession(request);
  if (errorResponse) return errorResponse;

  try {
    const { participantId } = await params;
    const pId = parseInt(participantId, 10);
    if (isNaN(pId)) {
      return NextResponse.json({ error: 'Invalid participant ID' }, { status: 400 });
    }

    const participant = await db.orm.public.TournamentParticipant.where({ id: pId }).first();
    if (!participant) {
      return NextResponse.json({ error: 'Participant not found' }, { status: 404 });
    }

    const body = await request.json();
    const updateData: Record<string, unknown> = {};

    if (body.status !== undefined) updateData.status = body.status;
    if (body.teamName !== undefined) updateData.teamName = body.teamName;
    if (body.teamBadgeUrl !== undefined) updateData.teamBadgeUrl = body.teamBadgeUrl;
    if (body.seed !== undefined) updateData.seed = body.seed !== null ? Number(body.seed) : null;
    if (body.groupName !== undefined) updateData.groupName = body.groupName;

    const [updated, tournament] = await Promise.all([
      (async () => {
        if (body.status === 'APPROVED' && participant.status !== 'APPROVED' && participant.status !== 'CONFIRMED') {
          const [tourney, roster] = await Promise.all([
            db.orm.public.Tournament.where({ id: participant.tournamentId }).first(),
            db.orm.public.TournamentParticipant.where({ tournamentId: participant.tournamentId }).all(),
          ]);
          const activeCount = roster.filter(
            (p) => p.status !== 'PENDING_APPROVAL' && p.status !== 'REJECTED'
          ).length;
          const maxCap = Math.max(2, tourney?.maxParticipants || 16);
          if (activeCount >= maxCap) {
            throw new Error(`Capacity full (${activeCount}/${maxCap}). Increase capacity before approving more players.`);
          }
        }
        return db.orm.public.TournamentParticipant.where({ id: pId }).update(updateData);
      })(),
      db.orm.public.Tournament.where({ id: participant.tournamentId }).first(),
    ]);

    if (body.status === 'APPROVED') {
      await db.orm.public.Notification.create({
        userId: participant.userId,
        title: 'Registration Approved!',
        message: `Admin approved your spot in ${tournament?.title || 'the competition'} (${updated?.teamName || 'Assigned'}).`,
        linkUrl: `/tournaments/${participant.tournamentId}`,
        isRead: false,
      });
    } else if (body.status === 'REJECTED') {
      await db.orm.public.Notification.create({
        userId: participant.userId,
        title: 'Registration Update',
        message: `Your application for ${tournament?.title || 'the competition'} was not accepted.`,
        linkUrl: `/tournaments/${participant.tournamentId}`,
        isRead: false,
      });
    }

    return NextResponse.json({ participant: updated });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update participant';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; participantId: string }> }
) {
  const { errorResponse } = requireAdminSession(request);
  if (errorResponse) return errorResponse;

  try {
    const { participantId } = await params;
    const pId = parseInt(participantId, 10);
    if (isNaN(pId)) {
      return NextResponse.json({ error: 'Invalid participant ID' }, { status: 400 });
    }

    const [allMatches, allDisputes, allStandings] = await Promise.all([
      db.orm.public.Match.all(),
      db.orm.public.MatchDispute.all(),
      db.orm.public.Standing.where({ participantId: pId }).all(),
    ]);

    const involvedMatches = allMatches.filter(
      (m) => m.homeParticipantId === pId || m.awayParticipantId === pId
    );
    const involvedMatchIds = new Set(involvedMatches.map((m) => m.id));

    await Promise.all(
      allDisputes
        .filter((d) => involvedMatchIds.has(d.matchId))
        .map((d) => db.orm.public.MatchDispute.where({ id: d.id }).delete())
    );

    await Promise.all([
      ...involvedMatches.map((m) => db.orm.public.Match.where({ id: m.id }).delete()),
      ...allStandings.map((s) => db.orm.public.Standing.where({ id: s.id }).delete()),
    ]);

    await db.orm.public.TournamentParticipant.where({ id: pId }).delete();

    return NextResponse.json({ success: true, message: 'Participant removed' });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to remove participant';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
