import { db } from '@/prisma/db';
import { isLeagueFormat, parseCompetitionRules } from '@/lib/tournament-engine';

export interface SortableStanding {
  participantId: number;
  points: number;
  goalDifference: number;
  goalsFor: number;
  groupName?: string | null;
}

export interface CompletedMatchSummary {
  homeParticipantId: number;
  awayParticipantId: number;
  homeScore: number | null;
  awayScore: number | null;
  status: string;
}

/**
 * Sorts standings using either Goal Difference -> Goals For,
 * or Head-to-Head mini-table among tied teams -> Goal Difference -> Goals For.
 */
export function sortStandingRows<T extends SortableStanding>(
  rows: T[],
  completedMatches: CompletedMatchSummary[],
  tiebreaker: 'GD_THEN_GF' | 'H2H_THEN_GD' = 'GD_THEN_GF',
  pointsWin = 3,
  pointsDraw = 1,
  pointsLoss = 0
): T[] {
  if (rows.length <= 1) return [...rows];

  if (tiebreaker !== 'H2H_THEN_GD') {
    return [...rows].sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.goalDifference !== a.goalDifference) return b.goalDifference - a.goalDifference;
      return b.goalsFor - a.goalsFor;
    });
  }

  // Group rows by identical total points to evaluate mini-league head-to-head
  const byPoints = new Map<number, T[]>();
  for (const r of rows) {
    if (!byPoints.has(r.points)) byPoints.set(r.points, []);
    byPoints.get(r.points)!.push(r);
  }

  const sortedPoints = Array.from(byPoints.keys()).sort((a, b) => b - a);
  const result: T[] = [];

  for (const pts of sortedPoints) {
    const group = byPoints.get(pts)!;
    if (group.length === 1) {
      result.push(group[0]);
      continue;
    }

    const tiedIds = new Set(group.map((g) => g.participantId));
    const h2hStats = new Map<number, { pts: number; gd: number; gf: number }>();
    for (const id of tiedIds) {
      h2hStats.set(id, { pts: 0, gd: 0, gf: 0 });
    }

    for (const m of completedMatches) {
      if (
        m.status !== 'COMPLETED' ||
        m.homeScore === null ||
        m.awayScore === null ||
        !tiedIds.has(m.homeParticipantId) ||
        !tiedIds.has(m.awayParticipantId)
      ) {
        continue;
      }

      const hs = m.homeScore;
      const as = m.awayScore;
      const h = h2hStats.get(m.homeParticipantId)!;
      const a = h2hStats.get(m.awayParticipantId)!;

      h.gf += hs;
      h.gd += hs - as;
      a.gf += as;
      a.gd += as - hs;

      if (hs > as) {
        h.pts += pointsWin;
        a.pts += pointsLoss;
      } else if (hs === as) {
        h.pts += pointsDraw;
        a.pts += pointsDraw;
      } else {
        a.pts += pointsWin;
        h.pts += pointsLoss;
      }
    }

    group.sort((a, b) => {
      const ha = h2hStats.get(a.participantId)!;
      const hb = h2hStats.get(b.participantId)!;
      if (hb.pts !== ha.pts) return hb.pts - ha.pts;
      if (hb.gd !== ha.gd) return hb.gd - ha.gd;
      if (hb.gf !== ha.gf) return hb.gf - ha.gf;
      if (b.goalDifference !== a.goalDifference) return b.goalDifference - a.goalDifference;
      return b.goalsFor - a.goalsFor;
    });

    result.push(...group);
  }

  return result;
}

/**
 * Recomputes and persists all Standing rows for a league or group-stage competition
 * directly from its COMPLETED matches using parallel DB queries.
 */
export async function recomputeCompetitionStandings(tournamentId: number) {
  const [tournament, participantsRaw, matchesRaw, existingStandings] = await Promise.all([
    db.orm.public.Tournament.where({ id: tournamentId }).first(),
    db.orm.public.TournamentParticipant.where({ tournamentId }).all(),
    db.orm.public.Match.where({ tournamentId }).all(),
    db.orm.public.Standing.where({ tournamentId }).all(),
  ]);

  if (!tournament) return [];

  const isLeague = isLeagueFormat(tournament.format, tournament.rules);
  const isLeagueOrGroups = isLeague || tournament.format === 'GROUP_TO_KNOCKOUT';
  if (!isLeagueOrGroups) return [];

  const rules = parseCompetitionRules(tournament.rules);
  const ptsWin = rules.pointsWin ?? 3;
  const ptsDraw = rules.pointsDraw ?? 1;
  const ptsLoss = rules.pointsLoss ?? 0;

  const participants = participantsRaw.filter(
    (p) => p.status !== 'PENDING_APPROVAL' && p.status !== 'REJECTED'
  );

  const completedMatches = matchesRaw.filter(
    (m) =>
      m.status === 'COMPLETED' &&
      m.homeScore !== null &&
      m.awayScore !== null &&
      (isLeague || m.stage === 'Group Stage')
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

  const existingByParticipant = new Map(existingStandings.map((s) => [s.participantId, s]));

  const saved = await Promise.all(
    participants.map((p) => {
      const st = statsMap.get(p.id)!;
      const gd = st.goalsFor - st.goalsAgainst;
      const existing = existingByParticipant.get(p.id);
      if (existing) {
        return db.orm.public.Standing.where({ id: existing.id }).update({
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
      }
      return db.orm.public.Standing.create({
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
    })
  );

  const nonNull = saved.filter((s): s is NonNullable<typeof s> => Boolean(s));
  return sortStandingRows(
    nonNull,
    completedMatches,
    rules.tiebreaker || 'GD_THEN_GF',
    ptsWin,
    ptsDraw,
    ptsLoss
  );
}
