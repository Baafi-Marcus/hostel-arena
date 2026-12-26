import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import {
  deriveCapacityBlueprint,
  isLeagueFormat,
  parseCompetitionRules,
} from '@/lib/tournament-engine';
import { sortStandingRows } from '@/lib/standings-helper';
import { requireAdminSession } from '@/lib/admin-session';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const tournamentId = parseInt(id, 10);
    if (isNaN(tournamentId)) {
      return NextResponse.json({ error: 'Invalid competition ID' }, { status: 400 });
    }

    const [tournament, participants, allUsers, matches, rawStandings, announcements] =
      await Promise.all([
        db.orm.public.Tournament.where({ id: tournamentId }).first(),
        db.orm.public.TournamentParticipant.where({ tournamentId }).all(),
        db.orm.public.User.all(),
        db.orm.public.Match.where({ tournamentId }).all(),
        db.orm.public.Standing.where({ tournamentId }).all(),
        db.orm.public.Announcement.where({ tournamentId }).all(),
      ]);

    if (!tournament) {
      return NextResponse.json({ error: 'Competition not found' }, { status: 404 });
    }

    const userMap = new Map(allUsers.map((u) => [u.id, u]));

    const enrichedParticipants = participants.map((p) => {
      const u = userMap.get(p.userId);
      return {
        ...p,
        userName: u?.name || 'Player',
        username: u?.username || '',
        user: u
          ? {
              id: u.id,
              name: u.name,
              username: u.username,
              eloRating: u.eloRating,
              role: u.role,
            }
          : null,
      };
    });
    const partMap = new Map(enrichedParticipants.map((p) => [p.id, p]));

    const rules = parseCompetitionRules(tournament.rules);
    const enrichedStandings = rawStandings.map((s) => {
      const p = partMap.get(s.participantId);
      return {
        ...s,
        participantName: p?.userName || `Player #${s.participantId}`,
        username: p?.username || '',
        teamName: p?.teamName || 'Unassigned',
      };
    });

    const standings = sortStandingRows(
      enrichedStandings,
      matches,
      rules.tiebreaker || 'GD_THEN_GF',
      rules.pointsWin ?? 3,
      rules.pointsDraw ?? 1,
      rules.pointsLoss ?? 0
    );

    return NextResponse.json({
      tournament: {
        ...tournament,
        competitionType: isLeagueFormat(tournament.format, tournament.rules) ? 'LEAGUE' : 'TOURNAMENT',
      },
      participants: enrichedParticipants,
      matches,
      standings,
      announcements,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch competition';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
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

    const existing = await db.orm.public.Tournament.where({ id: tournamentId }).first();
    if (!existing) {
      return NextResponse.json({ error: 'Competition not found' }, { status: 404 });
    }

    const body = await request.json();
    const updateData: Record<string, unknown> = {};

    if (body.title !== undefined) updateData.title = body.title;
    if (body.description !== undefined) updateData.description = body.description;
    if (body.status !== undefined) updateData.status = body.status;
    if (body.teamSelectionRule !== undefined) updateData.teamSelectionRule = body.teamSelectionRule;
    if (body.entryFee !== undefined) updateData.entryFee = body.entryFee;
    if (body.prizePool !== undefined) updateData.prizePool = body.prizePool;
    if (body.bannerUrl !== undefined) updateData.bannerUrl = body.bannerUrl;

    let rulesObj: Record<string, unknown> = {};
    const sourceRules = body.rules !== undefined ? body.rules : existing.rules;
    if (typeof sourceRules === 'object' && sourceRules !== null) {
      rulesObj = { ...sourceRules };
    } else if (typeof sourceRules === 'string' && sourceRules.trim()) {
      try {
        rulesObj = JSON.parse(sourceRules);
      } catch {
        rulesObj = { customNotes: sourceRules };
      }
    }

    const effectiveType =
      body.competitionType === 'LEAGUE' || body.competitionType === 'TOURNAMENT'
        ? body.competitionType
        : isLeagueFormat(body.format ?? existing.format, rulesObj)
        ? 'LEAGUE'
        : 'TOURNAMENT';

    const blueprint = deriveCapacityBlueprint({
      competitionType: effectiveType,
      format: body.format !== undefined ? body.format : existing.format,
      maxParticipants:
        body.maxParticipants !== undefined ? Number(body.maxParticipants) : existing.maxParticipants,
      minParticipants:
        body.minParticipants !== undefined ? Number(body.minParticipants) : existing.minParticipants,
      groupCount: rulesObj.groupCount !== undefined ? Number(rulesObj.groupCount) : undefined,
      advancePerGroup:
        rulesObj.advancePerGroup !== undefined ? Number(rulesObj.advancePerGroup) : undefined,
      legs: rulesObj.legs === 2 ? 2 : 1,
    });

    updateData.format = blueprint.format;
    updateData.maxParticipants = blueprint.maxParticipants;
    updateData.minParticipants = blueprint.minParticipants;

    rulesObj.competitionType = effectiveType;
    if (blueprint.format === 'GROUP_TO_KNOCKOUT') {
      rulesObj.groupCount = blueprint.groupCount;
      rulesObj.advancePerGroup = blueprint.advancePerGroup;
    } else {
      delete rulesObj.groupCount;
      delete rulesObj.advancePerGroup;
    }
    updateData.rules = JSON.stringify(rulesObj);

    const updated = await db.orm.public.Tournament.where({ id: tournamentId }).update(updateData);

    return NextResponse.json({
      tournament: updated
        ? {
            ...updated,
            competitionType: isLeagueFormat(updated.format, updated.rules) ? 'LEAGUE' : 'TOURNAMENT',
          }
        : null,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update competition';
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
    const tournamentId = parseInt(id, 10);
    if (isNaN(tournamentId)) {
      return NextResponse.json({ error: 'Invalid competition ID' }, { status: 400 });
    }

    const [tourneyMatches, allDisputes, standings, announcements, participants] = await Promise.all([
      db.orm.public.Match.where({ tournamentId }).all(),
      db.orm.public.MatchDispute.all(),
      db.orm.public.Standing.where({ tournamentId }).all(),
      db.orm.public.Announcement.where({ tournamentId }).all(),
      db.orm.public.TournamentParticipant.where({ tournamentId }).all(),
    ]);

    const matchIds = new Set(tourneyMatches.map((m) => m.id));
    await Promise.all(
      allDisputes
        .filter((d) => matchIds.has(d.matchId))
        .map((d) => db.orm.public.MatchDispute.where({ id: d.id }).delete())
    );

    await Promise.all([
      ...tourneyMatches.map((m) => db.orm.public.Match.where({ id: m.id }).delete()),
      ...standings.map((s) => db.orm.public.Standing.where({ id: s.id }).delete()),
      ...announcements.map((a) => db.orm.public.Announcement.where({ id: a.id }).delete()),
    ]);

    await Promise.all(
      participants.map((p) => db.orm.public.TournamentParticipant.where({ id: p.id }).delete())
    );

    await db.orm.public.Tournament.where({ id: tournamentId }).delete();

    return NextResponse.json({ success: true, message: `Competition #${tournamentId} deleted` });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete competition';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
