import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import { isLeagueFormat } from '@/lib/tournament-engine';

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

    const tournament = await db.orm.public.Tournament.where({ id: tournamentId }).first();
    if (!tournament) {
      return NextResponse.json({ error: 'Competition not found' }, { status: 404 });
    }

    const allParticipants = await db.orm.public.TournamentParticipant.all();
    const participants = allParticipants.filter((p) => p.tournamentId === tournamentId);

    const allUsers = await db.orm.public.User.all();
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

    const allMatches = await db.orm.public.Match.all();
    const matches = allMatches.filter((m) => m.tournamentId === tournamentId);

    const allStandings = await db.orm.public.Standing.all();
    const standings = allStandings
      .filter((s) => s.tournamentId === tournamentId)
      .map((s) => {
        const p = partMap.get(s.participantId);
        return {
          ...s,
          participantName: p?.userName || `Player #${s.participantId}`,
          username: p?.username || '',
          teamName: p?.teamName || 'Unassigned',
        };
      })
      .sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.goalDifference !== a.goalDifference) return b.goalDifference - a.goalDifference;
        return b.goalsFor - a.goalsFor;
      });

    const allAnnouncements = await db.orm.public.Announcement.all();
    const announcements = allAnnouncements.filter((a) => a.tournamentId === tournamentId);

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
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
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
    const updateData: any = {};

    if (body.title !== undefined) updateData.title = body.title;
    if (body.description !== undefined) updateData.description = body.description;
    if (body.format !== undefined) updateData.format = body.format;
    if (body.status !== undefined) updateData.status = body.status;
    if (body.teamSelectionRule !== undefined) updateData.teamSelectionRule = body.teamSelectionRule;
    if (body.maxParticipants !== undefined) updateData.maxParticipants = Number(body.maxParticipants);
    if (body.minParticipants !== undefined) updateData.minParticipants = Number(body.minParticipants);
    if (body.entryFee !== undefined) updateData.entryFee = body.entryFee;
    if (body.prizePool !== undefined) updateData.prizePool = body.prizePool;
    if (body.bannerUrl !== undefined) updateData.bannerUrl = body.bannerUrl;

    if (body.rules !== undefined || body.competitionType !== undefined) {
      let rulesObj: Record<string, any> = {};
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
      if (body.competitionType) {
        rulesObj.competitionType = body.competitionType;
      }
      updateData.rules = JSON.stringify(rulesObj);
    }

    const updated = await db.orm.public.Tournament.where({ id: tournamentId }).update(updateData);

    return NextResponse.json({
      tournament: updated
        ? {
            ...updated,
            competitionType: isLeagueFormat(updated.format, updated.rules) ? 'LEAGUE' : 'TOURNAMENT',
          }
        : null,
    });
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
    const tournamentId = parseInt(id, 10);
    if (isNaN(tournamentId)) {
      return NextResponse.json({ error: 'Invalid competition ID' }, { status: 400 });
    }

    const allMatches = await db.orm.public.Match.all();
    const tourneyMatches = allMatches.filter((m) => m.tournamentId === tournamentId);
    const matchIds = new Set(tourneyMatches.map((m) => m.id));

    const allDisputes = await db.orm.public.MatchDispute.all();
    for (const d of allDisputes.filter((d) => matchIds.has(d.matchId))) {
      await db.orm.public.MatchDispute.where({ id: d.id }).delete();
    }

    for (const m of tourneyMatches) {
      await db.orm.public.Match.where({ id: m.id }).delete();
    }

    const allStandings = await db.orm.public.Standing.all();
    for (const s of allStandings.filter((s) => s.tournamentId === tournamentId)) {
      await db.orm.public.Standing.where({ id: s.id }).delete();
    }

    const allAnnouncements = await db.orm.public.Announcement.all();
    for (const a of allAnnouncements.filter((a) => a.tournamentId === tournamentId)) {
      await db.orm.public.Announcement.where({ id: a.id }).delete();
    }

    const allParticipants = await db.orm.public.TournamentParticipant.all();
    for (const p of allParticipants.filter((p) => p.tournamentId === tournamentId)) {
      await db.orm.public.TournamentParticipant.where({ id: p.id }).delete();
    }

    await db.orm.public.Tournament.where({ id: tournamentId }).delete();

    return NextResponse.json({ success: true, message: `Competition #${tournamentId} deleted` });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
