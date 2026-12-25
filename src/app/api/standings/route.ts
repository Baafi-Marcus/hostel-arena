import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import { recomputeCompetitionStandings } from '@/lib/standings-helper';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const tournamentIdParam = searchParams.get('tournamentId');

    if (tournamentIdParam) {
      const tId = parseInt(tournamentIdParam, 10);
      if (!isNaN(tId)) {
        // Ensure standings reflect latest match results
        await recomputeCompetitionStandings(tId);
      }
    }

    const allStandings = await db.orm.public.Standing.all();
    const allParticipants = await db.orm.public.TournamentParticipant.all();
    const allUsers = await db.orm.public.User.all();
    const allMatches = await db.orm.public.Match.all();

    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const partMap = new Map(allParticipants.map((p) => [p.id, p]));

    let filtered = allStandings;
    if (tournamentIdParam) {
      const tId = parseInt(tournamentIdParam, 10);
      if (!isNaN(tId)) {
        filtered = filtered.filter((s) => s.tournamentId === tId);
      }
    }

    // Build recent form (last 5 completed matches) per participant
    const completedMatches = allMatches
      .filter((m) => m.status === 'COMPLETED' && m.homeScore !== null && m.awayScore !== null)
      .sort((a, b) => a.id - b.id);

    const formByParticipant = new Map<number, ('W' | 'D' | 'L')[]>();
    for (const m of completedMatches) {
      const hs = m.homeScore ?? 0;
      const as = m.awayScore ?? 0;
      const homeRes: 'W' | 'D' | 'L' = hs > as ? 'W' : hs === as ? 'D' : 'L';
      const awayRes: 'W' | 'D' | 'L' = as > hs ? 'W' : as === hs ? 'D' : 'L';

      const hf = formByParticipant.get(m.homeParticipantId) || [];
      hf.push(homeRes);
      formByParticipant.set(m.homeParticipantId, hf.slice(-5));

      const af = formByParticipant.get(m.awayParticipantId) || [];
      af.push(awayRes);
      formByParticipant.set(m.awayParticipantId, af.slice(-5));
    }

    const enriched = filtered
      .map((s) => {
        const part = partMap.get(s.participantId);
        const user = part ? userMap.get(part.userId) : null;
        return {
          ...s,
          participantName: user?.name || `Player #${s.participantId}`,
          username: user?.username || '',
          teamName: part?.teamName || 'Unassigned',
          form: formByParticipant.get(s.participantId) || [],
        };
      })
      .sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.goalDifference !== a.goalDifference) return b.goalDifference - a.goalDifference;
        return b.goalsFor - a.goalsFor;
      });

    return NextResponse.json({ standings: enriched });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
