import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import {
  generateTournamentFixtures,
  isLeagueFormat,
  parseCompetitionRules,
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
    const approvedParticipants = allParticipants.filter(
      (p) =>
        p.tournamentId === tournamentId &&
        (p.status === 'APPROVED' || p.status === 'CONFIRMED' || p.status === 'WINNER')
    );

    const minRequired = Math.max(2, tournament.minParticipants || 2);
    if (approvedParticipants.length < minRequired) {
      return NextResponse.json(
        {
          error: `Need at least ${minRequired} players in the roster to generate fixtures (currently ${approvedParticipants.length}). Add players first!`,
        },
        { status: 400 }
      );
    }

    const rulesConfig = parseCompetitionRules(tournament.rules);

    const sortedParticipants = [...approvedParticipants].sort((a, b) => {
      if (a.seed && b.seed) return a.seed - b.seed;
      return a.id - b.id;
    });

    const participantIds = sortedParticipants.map((p) => p.id);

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

    const fixturePlan = generateTournamentFixtures(
      tournament.format,
      rulesConfig,
      participantIds
    );

    const createdMatches = [];
    const participantGroupMap = new Map<number, string | null>();

    for (const fixture of fixturePlan) {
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

      if (fixture.groupName) {
        participantGroupMap.set(fixture.homeParticipantId, fixture.groupName);
        participantGroupMap.set(fixture.awayParticipantId, fixture.groupName);
      }
    }

    const hasTable =
      isLeagueFormat(tournament.format, tournament.rules) ||
      tournament.format === 'GROUP_TO_KNOCKOUT';

    if (hasTable) {
      for (const [pId, grp] of participantGroupMap.entries()) {
        await db.orm.public.TournamentParticipant.where({ id: pId }).update({
          groupName: grp,
        });
      }

      for (const p of approvedParticipants) {
        const assignedGroup = participantGroupMap.get(p.id) ?? p.groupName ?? null;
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

    const updatedTournament = await db.orm.public.Tournament.where({ id: tournamentId }).update({
      status: 'IN_PROGRESS',
    });

    await db.orm.public.Announcement.create({
      tournamentId,
      title: `${isLeagueFormat(tournament.format, tournament.rules) ? 'League' : 'Tournament'} Fixtures Generated!`,
      content: `Official fixtures for ${tournament.title} are live (${createdMatches.length} matches scheduled).`,
    });

    return NextResponse.json({
      tournament: updatedTournament,
      matchesGenerated: createdMatches.length,
      fixtures: createdMatches,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
