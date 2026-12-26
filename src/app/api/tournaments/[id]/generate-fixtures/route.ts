import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import {
  deriveCapacityBlueprint,
  generateCompetitionDraw,
  isLeagueFormat,
  parseCompetitionRules,
  prepareDrawOrder,
} from '@/lib/tournament-engine';
import { requireAdminSession } from '@/lib/admin-session';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = requireAdminSession(request);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const tournamentId = parseInt(id, 10);
    if (isNaN(tournamentId)) {
      return NextResponse.json({ error: 'Invalid competition ID' }, { status: 400 });
    }

    const [tournament, tourneyParticipants, existingMatches, allDisputes, existingStandings] =
      await Promise.all([
        db.orm.public.Tournament.where({ id: tournamentId }).first(),
        db.orm.public.TournamentParticipant.where({ tournamentId }).all(),
        db.orm.public.Match.where({ tournamentId }).all(),
        db.orm.public.MatchDispute.all(),
        db.orm.public.Standing.where({ tournamentId }).all(),
      ]);

    if (!tournament) {
      return NextResponse.json({ error: 'Competition not found' }, { status: 404 });
    }

    const activeRoster = tourneyParticipants.filter(
      (p) => p.status !== 'PENDING_APPROVAL' && p.status !== 'REJECTED'
    );

    const rulesConfig = parseCompetitionRules(tournament.rules);
    const blueprint = deriveCapacityBlueprint({
      competitionType: isLeagueFormat(tournament.format, tournament.rules) ? 'LEAGUE' : 'TOURNAMENT',
      format: tournament.format,
      maxParticipants: tournament.maxParticipants,
      minParticipants: tournament.minParticipants,
      groupCount: rulesConfig.groupCount,
      advancePerGroup: rulesConfig.advancePerGroup,
      legs: rulesConfig.legs,
    });

    const minRequired = Math.max(blueprint.structuralMinPlayers, blueprint.minParticipants);
    if (activeRoster.length < minRequired) {
      return NextResponse.json(
        {
          error: `Need at least ${minRequired} players in the roster to generate fixtures for this ${blueprint.maxParticipants}-player ${blueprint.format} setup (currently ${activeRoster.length}). Add players first!`,
        },
        { status: 400 }
      );
    }

    if (activeRoster.length > blueprint.maxParticipants) {
      return NextResponse.json(
        {
          error: `Roster (${activeRoster.length}) exceeds max capacity (${blueprint.maxParticipants}). Increase capacity or remove extra players.`,
        },
        { status: 400 }
      );
    }

    const existingMatchIds = new Set(existingMatches.map((m) => m.id));

    // Delete old disputes, then matches & standings + reset eliminated statuses in parallel
    await Promise.all(
      allDisputes
        .filter((d) => existingMatchIds.has(d.matchId))
        .map((d) => db.orm.public.MatchDispute.where({ id: d.id }).delete())
    );

    await Promise.all([
      ...existingMatches.map((m) => db.orm.public.Match.where({ id: m.id }).delete()),
      ...existingStandings.map((s) => db.orm.public.Standing.where({ id: s.id }).delete()),
      ...activeRoster
        .filter((p) => p.status === 'ELIMINATED' || p.status === 'WINNER')
        .map((p) =>
          db.orm.public.TournamentParticipant.where({ id: p.id }).update({ status: 'APPROVED' })
        ),
    ]);

    const drawOrdered = prepareDrawOrder(activeRoster);
    const participantIds = drawOrdered.map((p) => p.id);

    const drawPlan = generateCompetitionDraw(
      tournament.format,
      rulesConfig,
      participantIds
    );

    const hasTable =
      isLeagueFormat(tournament.format, tournament.rules) ||
      tournament.format === 'GROUP_TO_KNOCKOUT';

    const updatedRules = {
      ...rulesConfig,
      byeParticipantIds: drawPlan.byeParticipantIds,
      currentRound: 1,
    };

    const [createdMatches, updatedTournament] = await Promise.all([
      Promise.all(
        drawPlan.matches.map((fixture) =>
          db.orm.public.Match.create({
            tournamentId,
            stage: fixture.stage,
            round: fixture.round,
            matchNumber: fixture.matchNumber,
            groupName: fixture.groupName || null,
            homeParticipantId: fixture.homeParticipantId,
            awayParticipantId: fixture.awayParticipantId,
            status: 'SCHEDULED',
            notes: fixture.notes || null,
          })
        )
      ),
      db.orm.public.Tournament.where({ id: tournamentId }).update({
        status: 'IN_PROGRESS',
        rules: JSON.stringify(updatedRules),
      }),
      ...(hasTable
        ? [
            ...Array.from(drawPlan.groupAssignments.entries()).map(([pId, grp]) =>
              db.orm.public.TournamentParticipant.where({ id: pId }).update({ groupName: grp })
            ),
            ...activeRoster.map((p) =>
              db.orm.public.Standing.create({
                tournamentId,
                participantId: p.id,
                groupName: drawPlan.groupAssignments.get(p.id) ?? null,
                played: 0,
                won: 0,
                drawn: 0,
                lost: 0,
                goalsFor: 0,
                goalsAgainst: 0,
                goalDifference: 0,
                points: 0,
              })
            ),
          ]
        : []),
      db.orm.public.Announcement.create({
        tournamentId,
        title: `${isLeagueFormat(tournament.format, tournament.rules) ? 'League' : 'Tournament'} Draw Generated!`,
        content: `Randomized fixtures for ${tournament.title} are live (${drawPlan.matches.length} matches scheduled${drawPlan.byeParticipantIds.length ? `, ${drawPlan.byeParticipantIds.length} player(s) received a Round 1 bye` : ''}).`,
      }),
    ]);

    return NextResponse.json({
      tournament: updatedTournament,
      matchesGenerated: createdMatches.length,
      byeCount: drawPlan.byeParticipantIds.length,
      fixtures: createdMatches,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to generate fixtures';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
