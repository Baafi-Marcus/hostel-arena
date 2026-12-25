import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import { sortStandingRows } from '@/lib/standings-helper';
import { parseCompetitionRules } from '@/lib/tournament-engine';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const tournamentIdParam = searchParams.get('tournamentId');
    const tId = tournamentIdParam ? parseInt(tournamentIdParam, 10) : NaN;
    const hasFilter = !isNaN(tId);

    const [filteredStandings, participants, allUsers, matches, tournament] = await Promise.all([
      hasFilter ? db.orm.public.Standing.where({ tournamentId: tId }).all() : db.orm.public.Standing.all(),
      hasFilter
        ? db.orm.public.TournamentParticipant.where({ tournamentId: tId }).all()
        : db.orm.public.TournamentParticipant.all(),
      db.orm.public.User.all(),
      hasFilter ? db.orm.public.Match.where({ tournamentId: tId }).all() : db.orm.public.Match.all(),
      hasFilter ? db.orm.public.Tournament.where({ id: tId }).first() : Promise.resolve(null),
    ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const partMap = new Map(participants.map((p) => [p.id, p]));

    const completedMatches = matches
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

    const enriched = filteredStandings.map((s) => {
      const part = partMap.get(s.participantId);
      const user = part ? userMap.get(part.userId) : null;
      return {
        ...s,
        participantName: user?.name || `Player #${s.participantId}`,
        username: user?.username || '',
        teamName: part?.teamName || 'Unassigned',
        form: formByParticipant.get(s.participantId) || [],
      };
    });

    const rules = parseCompetitionRules(tournament?.rules);
    const sorted = sortStandingRows(
      enriched,
      completedMatches,
      rules.tiebreaker || 'GD_THEN_GF',
      rules.pointsWin ?? 3,
      rules.pointsDraw ?? 1,
      rules.pointsLoss ?? 0
    );

    return NextResponse.json({ standings: sorted });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load standings';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
