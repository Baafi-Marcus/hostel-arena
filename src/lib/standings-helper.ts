import { db } from '@/prisma/db';
import { isLeagueFormat, parseCompetitionRules } from '@/lib/tournament-engine';

/**
 * Recomputes and persists all Standing rows for a league or group-stage competition
 * directly from its COMPLETED matches so edits/deletes never cause drift.
 */
export async function recomputeCompetitionStandings(tournamentId: number) {
  const tournament = await db.orm.public.Tournament.where({ id: tournamentId }).first();
  if (!tournament) return [];

  const isLeagueOrGroups =
    isLeagueFormat(tournament.format, tournament.rules) ||
    tournament.format === 'GROUP_TO_KNOCKOUT';

  if (!isLeagueOrGroups) return [];

  const rules = parseCompetitionRules(tournament.rules);
  const ptsWin = rules.pointsWin ?? 3;
  const ptsDraw = rules.pointsDraw ?? 1;
  const ptsLoss = rules.pointsLoss ?? 0;

  const allParticipants = await db.orm.public.TournamentParticipant.all();
  const participants = allParticipants.filter(
    (p) =>
      p.tournamentId === tournamentId &&
      (p.status === 'APPROVED' || p.status === 'CONFIRMED' || p.status === 'WINNER')
  );

  const allMatches = await db.orm.public.Match.all();
  const completedMatches = allMatches.filter(
    (m) =>
      m.tournamentId === tournamentId &&
      m.status === 'COMPLETED' &&
      m.homeScore !== null &&
      m.awayScore !== null &&
      (isLeagueFormat(tournament.format, tournament.rules) || m.stage === 'Group Stage')
  );

  const statsMap = new Map<
    number,
    {
      groupName: string | null;
      played: number;
      won: number;
      drawn: number;
      lost: number;
      goalsFor: number;
      goalsAgainst: number;
      points: number;
    }
  >();

  for (const p of participants) {
    statsMap.set(p.id, {
      groupName: p.groupName || null,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      points: 0,
    });
  }

  for (const m of completedMatches) {
    const hs = m.homeScore ?? 0;
    const as = m.awayScore ?? 0;
    const home = statsMap.get(m.homeParticipantId);
    const away = statsMap.get(m.awayParticipantId);

    if (home) {
      home.played += 1;
      home.goalsFor += hs;
      home.goalsAgainst += as;
      if (hs > as) {
        home.won += 1;
        home.points += ptsWin;
      } else if (hs === as) {
        home.drawn += 1;
        home.points += ptsDraw;
      } else {
        home.lost += 1;
        home.points += ptsLoss;
      }
      if (m.groupName && !home.groupName) home.groupName = m.groupName;
    }

    if (away) {
      away.played += 1;
      away.goalsFor += as;
      away.goalsAgainst += hs;
      if (as > hs) {
        away.won += 1;
        away.points += ptsWin;
      } else if (as === hs) {
        away.drawn += 1;
        away.points += ptsDraw;
      } else {
        away.lost += 1;
        away.points += ptsLoss;
      }
      if (m.groupName && !away.groupName) away.groupName = m.groupName;
    }
  }

  const existingStandings = (await db.orm.public.Standing.all()).filter(
    (s) => s.tournamentId === tournamentId
  );
  const existingByParticipant = new Map(existingStandings.map((s) => [s.participantId, s]));

  const saved = [];
  for (const p of participants) {
    const st = statsMap.get(p.id)!;
    const gd = st.goalsFor - st.goalsAgainst;
    const existing = existingByParticipant.get(p.id);
    if (existing) {
      const updated = await db.orm.public.Standing.where({ id: existing.id }).update({
        groupName: st.groupName,
        played: st.played,
        won: st.won,
        drawn: st.drawn,
        lost: st.lost,
        goalsFor: st.goalsFor,
        goalsAgainst: st.goalsAgainst,
        goalDifference: gd,
        points: st.points,
      });
      saved.push(updated);
    } else {
      const created = await db.orm.public.Standing.create({
        tournamentId,
        participantId: p.id,
        groupName: st.groupName,
        played: st.played,
        won: st.won,
        drawn: st.drawn,
        lost: st.lost,
        goalsFor: st.goalsFor,
        goalsAgainst: st.goalsAgainst,
        goalDifference: gd,
        points: st.points,
      });
      saved.push(created);
    }
  }

  return saved;
}
