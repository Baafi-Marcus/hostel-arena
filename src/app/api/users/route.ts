import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import { requireAdminSession } from '@/lib/admin-session';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const includeAdmin = searchParams.get('includeAdmin') === 'true';

    const [allUsers, allParticipants, allMatches, allTournaments] = await Promise.all([
      db.orm.public.User.all(),
      db.orm.public.TournamentParticipant.all(),
      db.orm.public.Match.all(),
      db.orm.public.Tournament.all(),
    ]);

    const users = includeAdmin ? allUsers : allUsers.filter((u) => u.role !== 'ADMIN');

    const partToUser = new Map(allParticipants.map((p) => [p.id, p.userId]));
    const tourneyMap = new Map(allTournaments.map((t) => [t.id, t]));

    const statsByUser = new Map<
      number,
      {
        matchesPlayed: number;
        wins: number;
        draws: number;
        losses: number;
        goalsScored: number;
        goalsConceded: number;
        tournamentsWon: number;
        finalsReached: number;
      }
    >();

    const ensureStats = (userId: number) => {
      if (!statsByUser.has(userId)) {
        statsByUser.set(userId, {
          matchesPlayed: 0,
          wins: 0,
          draws: 0,
          losses: 0,
          goalsScored: 0,
          goalsConceded: 0,
          tournamentsWon: 0,
          finalsReached: 0,
        });
      }
      return statsByUser.get(userId)!;
    };

    for (const m of allMatches) {
      if (m.status !== 'COMPLETED' || m.homeScore === null || m.awayScore === null) continue;
      const homeUserId = partToUser.get(m.homeParticipantId);
      const awayUserId = partToUser.get(m.awayParticipantId);
      const hs = m.homeScore;
      const as = m.awayScore;

      if (homeUserId) {
        const st = ensureStats(homeUserId);
        st.matchesPlayed += 1;
        st.goalsScored += hs;
        st.goalsConceded += as;
        if (hs > as) st.wins += 1;
        else if (hs === as) st.draws += 1;
        else st.losses += 1;

        if (m.stage === 'Final') {
          st.finalsReached += 1;
          const t = tourneyMap.get(m.tournamentId);
          if (t?.status === 'COMPLETED' && hs > as) {
            st.tournamentsWon += 1;
          }
        }
      }

      if (awayUserId) {
        const st = ensureStats(awayUserId);
        st.matchesPlayed += 1;
        st.goalsScored += as;
        st.goalsConceded += hs;
        if (as > hs) st.wins += 1;
        else if (as === hs) st.draws += 1;
        else st.losses += 1;

        if (m.stage === 'Final') {
          st.finalsReached += 1;
          const t = tourneyMap.get(m.tournamentId);
          if (t?.status === 'COMPLETED' && as > hs) {
            st.tournamentsWon += 1;
          }
        }
      }
    }

    for (const p of allParticipants) {
      if (p.status === 'WINNER') {
        const st = ensureStats(p.userId);
        if (st.tournamentsWon === 0) st.tournamentsWon = 1;
      }
    }

    const sanitized = users.map((u) => {
      let favoriteTeam: string | undefined;
      if (u.bio) {
        try {
          const parsed = JSON.parse(u.bio);
          if (parsed?.team) favoriteTeam = parsed.team;
        } catch {
          // ignore plain text bio
        }
      }
      return {
        id: u.id,
        name: u.name,
        username: u.username,
        role: u.role,
        avatarUrl: u.avatarUrl,
        favoriteTeam,
        eloRating: u.eloRating,
        stats: ensureStats(u.id),
      };
    });

    return NextResponse.json({ users: sanitized });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch players';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const { errorResponse } = requireAdminSession(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const cleanName = body.name?.trim();
    if (!cleanName) {
      return NextResponse.json({ error: 'Player name is required' }, { status: 400 });
    }

    const allUsers = await db.orm.public.User.all();
    const existingUsernames = new Set(allUsers.map((u) => u.username.toLowerCase()));
    const existingEmails = new Set(allUsers.map((u) => u.email.toLowerCase()));

    const baseRaw =
      (body.username || cleanName)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'player';

    let uniqueUsername = baseRaw;
    let idx = 2;
    while (existingUsernames.has(uniqueUsername)) {
      uniqueUsername = `${baseRaw}_${idx++}`;
    }

    let email = body.email?.trim().toLowerCase() || `${uniqueUsername}@footyarena.local`;
    let eIdx = 2;
    while (existingEmails.has(email)) {
      email = `${uniqueUsername}_${eIdx++}@footyarena.local`;
    }

    const newUser = await db.orm.public.User.create({
      email,
      username: uniqueUsername,
      name: cleanName,
      role: body.role || 'PLAYER',
      bio: JSON.stringify({
        accountless: true,
        team: body.favoriteTeam?.trim() || null,
      }),
      eloRating: Number(body.eloRating) || 1200,
    });

    return NextResponse.json({ user: newUser }, { status: 201 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create player';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
