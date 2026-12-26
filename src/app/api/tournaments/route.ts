import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import { deriveCapacityBlueprint, isLeagueFormat } from '@/lib/tournament-engine';
import { requireAdminSession } from '@/lib/admin-session';

export async function GET() {
  try {
    const [tournaments, participants, matches] = await Promise.all([
      db.orm.public.Tournament.all(),
      db.orm.public.TournamentParticipant.all(),
      db.orm.public.Match.all(),
    ]);

    const enriched = tournaments.map((t) => {
      const tourneyParticipants = participants.filter((p) => p.tournamentId === t.id);
      const tourneyMatches = matches.filter((m) => m.tournamentId === t.id);
      const approvedCount = tourneyParticipants.filter(
        (p) => p.status === 'APPROVED' || p.status === 'CONFIRMED' || p.status === 'WINNER'
      ).length;
      const pendingCount = tourneyParticipants.filter((p) => p.status === 'PENDING_APPROVAL').length;
      const competitionType = isLeagueFormat(t.format, t.rules) ? 'LEAGUE' : 'TOURNAMENT';

      return {
        ...t,
        competitionType,
        participantsCount: tourneyParticipants.length,
        approvedParticipantsCount: approvedCount,
        currentParticipantsCount: approvedCount,
        pendingParticipantsCount: pendingCount,
        matchesCount: tourneyMatches.length,
        completedMatchesCount: tourneyMatches.filter((m) => m.status === 'COMPLETED').length,
      };
    });

    return NextResponse.json({ tournaments: enriched });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch competitions';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const { session, errorResponse } = requireAdminSession(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const title = body.title?.trim();
    if (!title) {
      return NextResponse.json({ error: 'Competition title is required' }, { status: 400 });
    }

    const slug = body.slug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Date.now();
    const competitionType = body.competitionType === 'LEAGUE' ? 'LEAGUE' : 'TOURNAMENT';
    const rawFormat = body.format || (competitionType === 'LEAGUE' ? 'LEAGUE' : 'GROUP_TO_KNOCKOUT');
    const entryFee = body.entryFee?.trim() || 'Free';
    const prizePool = body.prizePool?.trim() || 'Trophy';
    const teamSelectionRule = body.teamSelectionRule || 'EXCLUSIVE';
    const description = body.description?.trim() || '';
    const bannerUrl = body.bannerUrl || null;
    const initialStatus = ['DRAFT', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'IN_PROGRESS'].includes(body.status)
      ? body.status
      : 'DRAFT';

    let adminUser = await db.orm.public.User.where({ id: session.id }).first();
    if (!adminUser) {
      adminUser = await db.orm.public.User.where({ role: 'ADMIN' }).first();
    }
    if (!adminUser) {
      adminUser = await db.orm.public.User.create({
        name: session.name || 'Arena Director',
        username: 'arena_admin',
        email: 'admin@footyarena.gg',
        role: 'ADMIN',
        eloRating: 1500,
      });
    }

    let rulesObj: Record<string, unknown> = {};
    if (typeof body.rules === 'object' && body.rules !== null) {
      rulesObj = { ...body.rules };
    } else if (typeof body.rules === 'string' && body.rules.trim()) {
      try {
        rulesObj = JSON.parse(body.rules);
      } catch {
        rulesObj = { customNotes: body.rules };
      }
    }

    const blueprint = deriveCapacityBlueprint({
      competitionType,
      format: rawFormat,
      maxParticipants: Number(body.maxParticipants) || (competitionType === 'LEAGUE' ? 10 : 8),
      minParticipants: body.minParticipants !== undefined ? Number(body.minParticipants) : undefined,
      groupCount: rulesObj.groupCount !== undefined ? Number(rulesObj.groupCount) : undefined,
      advancePerGroup:
        rulesObj.advancePerGroup !== undefined ? Number(rulesObj.advancePerGroup) : undefined,
      legs: rulesObj.legs === 2 ? 2 : 1,
    });

    rulesObj.competitionType = competitionType;
    if (blueprint.format === 'GROUP_TO_KNOCKOUT') {
      rulesObj.groupCount = blueprint.groupCount;
      rulesObj.advancePerGroup = blueprint.advancePerGroup;
    } else {
      delete rulesObj.groupCount;
      delete rulesObj.advancePerGroup;
    }

    const tournament = await db.orm.public.Tournament.create({
      title,
      slug,
      description,
      format: blueprint.format,
      status: initialStatus,
      teamSelectionRule,
      maxParticipants: blueprint.maxParticipants,
      minParticipants: blueprint.minParticipants,
      entryFee,
      prizePool,
      rules: JSON.stringify(rulesObj),
      bannerUrl,
      adminId: adminUser.id,
    });

    return NextResponse.json(
      {
        tournament: {
          ...tournament,
          competitionType,
        },
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create competition';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
