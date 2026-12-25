import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import { recomputeCompetitionStandings } from '@/lib/standings-helper';

function calculateNewElos(ratingA: number, ratingB: number, scoreA: number, scoreB: number, k = 32) {
  const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
  const expectedB = 1 / (1 + Math.pow(10, (ratingA - ratingB) / 400));

  let actualA = 0.5;
  let actualB = 0.5;
  if (scoreA > scoreB) {
    actualA = 1;
    actualB = 0;
  } else if (scoreB > scoreA) {
    actualA = 0;
    actualB = 1;
  }

  const newRatingA = Math.round(ratingA + k * (actualA - expectedA));
  const newRatingB = Math.round(ratingB + k * (actualB - expectedB));

  return {
    newRatingA,
    newRatingB,
    deltaA: newRatingA - ratingA,
    deltaB: newRatingB - ratingB,
  };
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const matchId = parseInt(id, 10);
    if (isNaN(matchId)) {
      return NextResponse.json({ error: 'Invalid match ID' }, { status: 400 });
    }

    const match = await db.orm.public.Match.where({ id: matchId }).first();
    if (!match) {
      return NextResponse.json({ error: 'Match not found' }, { status: 404 });
    }

    const wasAlreadyCompleted = match.status === 'COMPLETED';
    const body = await request.json();
    const updateData: any = {};

    if (body.homeScore !== undefined) updateData.homeScore = Number(body.homeScore);
    if (body.awayScore !== undefined) updateData.awayScore = Number(body.awayScore);
    if (body.status !== undefined) updateData.status = body.status;
    if (body.submittedById !== undefined) updateData.submittedById = Number(body.submittedById);
    if (body.submittedHomeScore !== undefined) updateData.submittedHomeScore = Number(body.submittedHomeScore);
    if (body.submittedAwayScore !== undefined) updateData.submittedAwayScore = Number(body.submittedAwayScore);
    if (body.proofScreenshotUrl !== undefined) updateData.proofScreenshotUrl = body.proofScreenshotUrl;
    if (body.notes !== undefined) updateData.notes = body.notes;

    const isBecomingCompleted =
      body.status === 'COMPLETED' &&
      updateData.homeScore !== undefined &&
      updateData.awayScore !== undefined;

    if (isBecomingCompleted) {
      updateData.playedAt = new Date();
    }

    const updated = await db.orm.public.Match.where({ id: matchId }).update(updateData);

    if (isBecomingCompleted) {
      const homePart = await db.orm.public.TournamentParticipant.where({ id: match.homeParticipantId }).first();
      const awayPart = await db.orm.public.TournamentParticipant.where({ id: match.awayParticipantId }).first();

      if (homePart && awayPart) {
        // Only apply ELO rating update the first time the match is marked COMPLETED
        if (!wasAlreadyCompleted) {
          const homeUser = await db.orm.public.User.where({ id: homePart.userId }).first();
          const awayUser = await db.orm.public.User.where({ id: awayPart.userId }).first();

          if (homeUser && awayUser) {
            const { newRatingA, newRatingB, deltaA, deltaB } = calculateNewElos(
              homeUser.eloRating,
              awayUser.eloRating,
              updateData.homeScore,
              updateData.awayScore
            );

            await db.orm.public.User.where({ id: homeUser.id }).update({ eloRating: newRatingA });
            await db.orm.public.User.where({ id: awayUser.id }).update({ eloRating: newRatingB });

            await db.orm.public.Notification.create({
              userId: homeUser.id,
              title: 'Official Match Result Recorded',
              message: `Official score recorded: ${updateData.homeScore}-${updateData.awayScore}. ELO: ${deltaA >= 0 ? '+' : ''}${deltaA} (${newRatingA})`,
              linkUrl: `/matches/${match.id}`,
              isRead: false,
            });

            await db.orm.public.Notification.create({
              userId: awayUser.id,
              title: 'Official Match Result Recorded',
              message: `Official score recorded: ${updateData.awayScore}-${updateData.homeScore}. ELO: ${deltaB >= 0 ? '+' : ''}${deltaB} (${newRatingB})`,
              linkUrl: `/matches/${match.id}`,
              isRead: false,
            });
          }
        }

        // Advance knockout bracket winner if applicable
        try {
          if (updateData.homeScore !== updateData.awayScore) {
            const winnerPartId = updateData.homeScore > updateData.awayScore ? homePart.id : awayPart.id;
            const matchNum = match.matchNumber || 1;

            if (match.stage === 'Round of 16') {
              const targetQfMatchNum = Math.ceil(matchNum / 2);
              const isTargetHome = matchNum % 2 === 1;
              const nextMatch = await db.orm.public.Match.where({
                tournamentId: match.tournamentId,
                stage: 'Quarter-Finals',
                matchNumber: targetQfMatchNum,
              }).first();
              if (nextMatch) {
                await db.orm.public.Match.where({ id: nextMatch.id }).update({
                  ...(isTargetHome ? { homeParticipantId: winnerPartId } : { awayParticipantId: winnerPartId }),
                });
              }
            } else if (match.stage === 'Quarter-Finals') {
              const targetSfMatchNum = matchNum <= 2 ? 1 : 2;
              const isTargetHome = matchNum === 1 || matchNum === 3;
              const nextMatch = await db.orm.public.Match.where({
                tournamentId: match.tournamentId,
                stage: 'Semi-Finals',
                matchNumber: targetSfMatchNum,
              }).first();
              if (nextMatch) {
                await db.orm.public.Match.where({ id: nextMatch.id }).update({
                  ...(isTargetHome ? { homeParticipantId: winnerPartId } : { awayParticipantId: winnerPartId }),
                });
              }
            } else if (match.stage === 'Semi-Finals') {
              const isTargetHome = matchNum === 1;
              const nextMatch = await db.orm.public.Match.where({
                tournamentId: match.tournamentId,
                stage: 'Final',
              }).first();
              if (nextMatch) {
                await db.orm.public.Match.where({ id: nextMatch.id }).update({
                  ...(isTargetHome ? { homeParticipantId: winnerPartId } : { awayParticipantId: winnerPartId }),
                });
              }
            }
          }
        } catch (bracketErr) {
          console.warn('Bracket progression skipped:', bracketErr);
        }
      }
    }

    // Recompute league/group standings cleanly after any match update
    try {
      await recomputeCompetitionStandings(match.tournamentId);
    } catch (standingErr) {
      console.warn('Standings recompute skipped:', standingErr);
    }

    return NextResponse.json({ match: updated });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const matchId = parseInt(id, 10);
    if (isNaN(matchId)) {
      return NextResponse.json({ error: 'Invalid match ID' }, { status: 400 });
    }

    const existing = await db.orm.public.Match.where({ id: matchId }).first();

    const allDisputes = await db.orm.public.MatchDispute.all();
    for (const d of allDisputes.filter((d) => d.matchId === matchId)) {
      await db.orm.public.MatchDispute.where({ id: d.id }).delete();
    }

    await db.orm.public.Match.where({ id: matchId }).delete();

    if (existing) {
      await recomputeCompetitionStandings(existing.tournamentId);
    }

    return NextResponse.json({ success: true, message: 'Match deleted' });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
