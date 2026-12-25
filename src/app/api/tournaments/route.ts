import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import { isLeagueFormat } from '@/lib/tournament-engine';

export async function GET() {
  try {
    const tournaments = await db.orm.public.Tournament.all();
    const participants = await db.orm.public.TournamentParticipant.all();
    const matches = await db.orm.public.Match.all();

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
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const title = body.title?.trim();
    if (!title) {
      return NextResponse.json({ error: 'Competition title is required' }, { status: 400 });
    }

    const slug = body.slug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Date.now();
    const competitionType = body.competitionType === 'LEAGUE' ? 'LEAGUE' : 'TOURNAMENT';
    const format = body.format || (competitionType === 'LEAGUE' ? 'LEAGUE' : 'GROUP_TO_KNOCKOUT');
    const maxParticipants = Number(body.maxParticipants) || 16;
    const minParticipants = Number(body.minParticipants) || 2;
    const entryFee = body.entryFee?.trim() || 'Free';
    const prizePool = body.prizePool?.trim() || 'Trophy';
    const teamSelectionRule = body.teamSelectionRule || 'EXCLUSIVE';
    const description = body.description?.trim() || '';
    const bannerUrl = body.bannerUrl || null;
    const initialStatus = ['DRAFT', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'IN_PROGRESS'].includes(body.status)
      ? body.status
      : 'DRAFT';

    // Ensure valid adminId FK in User table
    let adminId = Number(body.adminId);
    let adminUser = adminId ? await db.orm.public.User.where({ id: adminId }).first() : null;
    if (!adminUser) {
      adminUser = await db.orm.public.User.where({ role: 'ADMIN' }).first();
    }
    if (!adminUser) {
      adminUser = await db.orm.public.User.create({
        name: 'Arena Director',
        username: 'arena_admin',
        email: 'admin@footyarena.gg',
        role: 'ADMIN',
        eloRating: 1500,
      });
    }
    adminId = adminUser.id;

    let rulesObj: Record<string, any> = {};
    if (typeof body.rules === 'object' && body.rules !== null) {
      rulesObj = { ...body.rules };
    } else if (typeof body.rules === 'string' && body.rules.trim()) {
      try {
        rulesObj = JSON.parse(body.rules);
      } catch {
        rulesObj = { customNotes: body.rules };
      }
    }
    rulesObj.competitionType = competitionType;

    const tournament = await db.orm.public.Tournament.create({
      title,
      slug,
      description,
      format,
      status: initialStatus,
      teamSelectionRule,
      maxParticipants,
      minParticipants,
      entryFee,
      prizePool,
      rules: JSON.stringify(rulesObj),
      bannerUrl,
      adminId,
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
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
