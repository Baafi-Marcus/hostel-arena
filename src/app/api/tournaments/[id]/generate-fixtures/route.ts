import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import {
  generateCompetitionDraw,
  isLeagueFormat,
  parseCompetitionRules,
  prepareDrawOrder,
} from '@/lib/tournament-engine';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const tournamentId = parseInt(id, 10);
    if (isNaN(tournamentId)) {
      return NextResponse.json({ error: 'Invalid competition ID' }, { status: 400 });
    }

    const tournament = await db.orm.public.Tournament.where({ id: tournamentId }).first();
    if (!tournament) {
      return NextResponse.json({ error: 'Competition not found' }, { status: 404 });
    }

    const allParticipants = await db.orm.public.TournamentParticipant.all();
    const activeRoster = allParticipants.filter(
      (p) =>
        p.tournamentId === tournamentId &&
        p.status !== 'PENDING_APPROVAL' &&
        p.status !== 'REJECTED'
    );

    const minRequired = Math.max(2, tournament.minParticipants || 2);
    if (activeRoster.length < minRequired) {
      return NextResponse.json(
        {
          error: `Need at least ${minRequired} players in the roster to generate fixtures (currently ${activeRoster.length}). Add players first!`,
        },
        { status: 400 }
      );
    }

    // Reset participant statuses back to APPROVED when regenerating a fresh draw
    for (const p of activeRoster) {
      if (p.status === 'ELIMINATED' || p.status === 'WINNER') {
        await db.orm.public.TournamentParticipant.where({ id: p.id }).update({
          status: 'APPROVED',
        });
      }
    }

    const rulesConfig = parseCompetitionRules(tournament.rules);

    // Randomize unseeded participants with Fisher-Yates shuffle on every draw
    const drawOrdered = prepareDrawOrder(activeRoster);
    const participantIds = drawOrdered.map((p) => p.id);

    // Delete old disputes and matches if regenerating
    const existingMatches = (await db.orm.public.Match.all()).filter(
      (m) => m.tournamentId === tournamentId
    );
    const existingMatchIds = new Set(existingMatches.map((m) => m.id));
    const allDisputes = await db.orm.public.MatchDispute.all();
    for (const d of allDisputes.filter((d) => existingMatchIds.has(d.matchId))) {
      await db.orm.public.MatchDispute.where({ id: d.id }).delete();
    }
    for (const m of existingMatches) {
      await db.orm.public.Match.where({ id: m.id }).delete();
    }

    // Delete existing standings if regenerating
    const existingStandings = await db.orm.public.Standing.all();
    for (const s of existingStandings.filter((s) => s.tournamentId === tournamentId)) {
      await db.orm.public.Standing.where({ id: s.id }).delete();
    }

    const drawPlan = generateCompetitionDraw(
      tournament.format,
      rulesConfig,
      participantIds
    );

    const createdMatches = [];
    for (const fixture of drawPlan.matches) {
      const match = await db.orm.public.Match.create({
        tournamentId,
        stage: fixture.stage,
        round: fixture.round,
        matchNumber: fixture.matchNumber,
        groupName: fixture.groupName || null,
        homeParticipantId: fixture.homeParticipantId,
        awayParticipantId: fixture.awayParticipantId,
        status: 'SCHEDULED',
        notes: fixture.notes || null,
      });
      createdMatches.push(match);
    }

    const hasTable =
      isLeagueFormat(tournament.format, tournament.rules) ||
      tournament.format === 'GROUP_TO_KNOCKOUT';

    if (hasTable) {
      for (const [pId, grp] of drawPlan.groupAssignments.entries()) {
        await db.orm.public.TournamentParticipant.where({ id: pId }).update({
          groupName: grp,
        });
      }

      for (const p of activeRoster) {
        const assignedGroup = drawPlan.groupAssignments.get(p.id) ?? null;
        await db.orm.public.Standing.create({
          tournamentId,
          participantId: p.id,
          groupName: assignedGroup,
          played: 0,
          won: 0,
          drawn: 0,
          lost: 0,
          goalsFor: 0,
          goalsAgainst: 0,
          goalDifference: 0,
          points: 0,
        });
      }
    }

    const updatedRules = {
      ...rulesConfig,
      byeParticipantIds: drawPlan.byeParticipantIds,
      currentRound: 1,
    };

    const updatedTournament = await db.orm.public.Tournament.where({ id: tournamentId }).update({
      status: 'IN_PROGRESS',
      rules: JSON.stringify(updatedRules),
    });

    await db.orm.public.Announcement.create({
      tournamentId,
      title: `${isLeagueFormat(tournament.format, tournament.rules) ? 'League' : 'Tournament'} Draw Generated!`,
      content: `Randomized fixtures for ${tournament.title} are live (${createdMatches.length} matches scheduled${drawPlan.byeParticipantIds.length ? `, ${drawPlan.byeParticipantIds.length} player(s) received a Round 1 bye` : ''}).`,
    });

    return NextResponse.json({
      tournament: updatedTournament,
      matchesGenerated: createdMatches.length,
      byeCount: drawPlan.byeParticipantIds.length,
      fixtures: createdMatches,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
