import { db } from '@/prisma/db';
import {
  CompletedMatchSummary,
  recomputeCompetitionStandings,
  sortStandingRows,
} from '@/lib/standings-helper';
import {
  generateKnockoutRoundMatches,
  isLeagueFormat,
  parseCompetitionRules,
} from '@/lib/tournament-engine';

export interface ProgressionOutcome {
  progressed: boolean;
  stageCreated?: string;
  matchesCreated?: number;
  championParticipantId?: number;
}

const PENALTY_TAG_REGEX = /\[PK_WINNER:(\d+)\]/;

export function encodePenaltyWinnerNote(notes: string | null | undefined, winnerParticipantId?: number | null): string | null {
  const cleaned = (notes || '').replace(/\s*\[PK_WINNER:\d+\]/g, '').trim();
  if (!winnerParticipantId) return cleaned || null;
  return `${cleaned ? cleaned + ' ' : ''}[PK_WINNER:${winnerParticipantId}]`;
}

export function extractPenaltyWinnerFromNotes(notes?: string | null): number | null {
  if (!notes) return null;
  const match = notes.match(PENALTY_TAG_REGEX);
  return match ? Number(match[1]) : null;
}

interface TieMatchRecord {
  id: number;
  homeParticipantId: number;
  awayParticipantId: number;
  homeScore: number | null;
  awayScore: number | null;
  notes?: string | null;
}

/**
 * Resolves the winner & loser of a knockout tie (supports 1-leg, 2-leg aggregate,
 * and penalty shootout winner marker `[PK_WINNER:<participantId>]`).
 */
function resolveTieOutcome(
  tieMatches: TieMatchRecord[],
  overridePenaltyWinnerId?: number | null
): { winnerId: number; loserId: number } | null {
  if (tieMatches.length === 0) return null;

  const sorted = [...tieMatches].sort((a, b) => a.id - b.id);
  const firstLeg = sorted[0];
  const teamA = firstLeg.homeParticipantId;
  const teamB = firstLeg.awayParticipantId;

  let goalsA = 0;
  let goalsB = 0;

  for (const m of sorted) {
    const hs = m.homeScore ?? 0;
    const as = m.awayScore ?? 0;
    if (m.homeParticipantId === teamA) {
      goalsA += hs;
      goalsB += as;
    } else {
      goalsB += hs;
      goalsA += as;
    }
  }

  if (goalsA > goalsB) return { winnerId: teamA, loserId: teamB };
  if (goalsB > goalsA) return { winnerId: teamB, loserId: teamA };

  const pkWinner =
    overridePenaltyWinnerId ||
    sorted.map((m) => extractPenaltyWinnerFromNotes(m.notes)).find(Boolean) ||
    null;

  if (pkWinner === teamA) return { winnerId: teamA, loserId: teamB };
  if (pkWinner === teamB) return { winnerId: teamB, loserId: teamA };
  return null;
}

/**
 * Cross-pairs group qualifiers so Group A #1 plays Group B #2, Group B #1 plays Group A #2, etc.
 */
function buildCrossGroupQualifiers(
  groupedStandings: Map<string, Array<{ participantId: number; points: number; goalDifference: number; goalsFor: number }>>,
  advancePerGroup: number,
  completedMatches: CompletedMatchSummary[],
  tiebreaker: 'GD_THEN_GF' | 'H2H_THEN_GD',
  ptsWin: number,
  ptsDraw: number,
  ptsLoss: number
): number[] {
  const groupKeys = Array.from(groupedStandings.keys()).sort();
  if (groupKeys.length === 0) return [];

  const winners: number[] = [];
  const runnersUp: number[] = [];
  const extras: number[] = [];

  for (const key of groupKeys) {
    const rows = sortStandingRows(
      groupedStandings.get(key) || [],
      completedMatches,
      tiebreaker,
      ptsWin,
      ptsDraw,
      ptsLoss
    );

    const limit = Math.min(advancePerGroup, rows.length);
    for (let i = 0; i < limit; i++) {
      if (i === 0) winners.push(rows[i].participantId);
      else if (i === 1) runnersUp.push(rows[i].participantId);
      else extras.push(rows[i].participantId);
    }
  }

  if (groupKeys.length >= 2 && runnersUp.length === winners.length) {
    const ordered: number[] = [];
    const leftSide: number[] = [];
    const rightSide: number[] = [];

    for (let i = 0; i < winners.length; i++) {
      const oppIdx = i % 2 === 0 ? (i + 1 < runnersUp.length ? i + 1 : 0) : i - 1;
      leftSide.push(winners[i]);
      rightSide.unshift(runnersUp[oppIdx]);
    }
    ordered.push(...leftSide, ...rightSide, ...extras);
    return ordered;
  }

  return [...winners, ...runnersUp, ...extras];
}

/**
 * Automatically advances a tournament or league after any match score is recorded.
 */
export async function checkAndAdvanceCompetition(
  tournamentId: number,
  justCompletedMatch?: { id: number; stage: string; round: number },
  penaltyWinnerParticipantId?: number | null
): Promise<ProgressionOutcome> {
  const [tournament, allMatches, allParticipants] = await Promise.all([
    db.orm.public.Tournament.where({ id: tournamentId }).first(),
    db.orm.public.Match.where({ tournamentId }).all(),
    db.orm.public.TournamentParticipant.where({ tournamentId }).all(),
  ]);

  if (!tournament || allMatches.length === 0) return { progressed: false };

  const rules = parseCompetitionRules(tournament.rules);
  const partMap = new Map(allParticipants.map((p) => [p.id, p]));

  const getPlayerLabel = async (participantId: number) => {
    const p = partMap.get(participantId);
    if (!p) return `Player #${participantId}`;
    const u = await db.orm.public.User.where({ id: p.userId }).first();
    return u?.name || `Player #${participantId}`;
  };

  // 1. LEAGUE / ROUND-ROBIN PROGRESSION
  if (isLeagueFormat(tournament.format, tournament.rules)) {
    const savedStandings = await recomputeCompetitionStandings(tournamentId);
    const allDone = allMatches.every((m) => m.status === 'COMPLETED');

    if (allDone && tournament.status !== 'COMPLETED' && savedStandings.length > 0) {
      const champion = savedStandings[0];
      if (champion) {
        const champName = await getPlayerLabel(champion.participantId);
        await Promise.all([
          db.orm.public.TournamentParticipant.where({ id: champion.participantId }).update({
            status: 'WINNER',
          }),
          db.orm.public.Tournament.where({ id: tournamentId }).update({
            status: 'COMPLETED',
          }),
          db.orm.public.Announcement.create({
            tournamentId,
            title: `League Champion Crowned: ${champName}!`,
            content: `${champName} finished top of ${tournament.title} with ${champion.points} points!`,
          }),
        ]);
        return { progressed: true, championParticipantId: champion.participantId };
      }
    }
    return { progressed: false };
  }

  // 2. GROUP STAGE -> KNOCKOUT PROGRESSION
  if (tournament.format === 'GROUP_TO_KNOCKOUT') {
    const updatedStandings = await recomputeCompetitionStandings(tournamentId);

    const groupMatches = allMatches.filter((m) => m.stage === 'Group Stage');
    const knockoutMatches = allMatches.filter((m) => m.stage !== 'Group Stage');

    if (groupMatches.length > 0 && knockoutMatches.length === 0) {
      const allGroupsFinished = groupMatches.every((m) => m.status === 'COMPLETED');
      if (!allGroupsFinished) return { progressed: false };

      const grouped = new Map<string, typeof updatedStandings>();
      for (const s of updatedStandings) {
        const key = s.groupName || 'Group A';
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key)!.push(s);
      }

      const advancePerGroup = rules.advancePerGroup || 2;
      const qualifiers = buildCrossGroupQualifiers(
        grouped,
        advancePerGroup,
        groupMatches,
        rules.tiebreaker || 'GD_THEN_GF',
        rules.pointsWin ?? 3,
        rules.pointsDraw ?? 1,
        rules.pointsLoss ?? 0
      );

      if (qualifiers.length >= 2) {
        const qualifierSet = new Set(qualifiers);
        const eliminations = allParticipants
          .filter(
            (p) =>
              !qualifierSet.has(p.id) &&
              (p.status === 'APPROVED' || p.status === 'CONFIRMED')
          )
          .map((p) =>
            db.orm.public.TournamentParticipant.where({ id: p.id }).update({
              status: 'ELIMINATED',
            })
          );

        const firstKoRound = 100;
        const isTwoLegged = rules.legs === 2;
        const { matches: koPlan, byeParticipantIds } = generateKnockoutRoundMatches(
          qualifiers,
          firstKoRound,
          isTwoLegged,
          1,
          false
        );

        const stageLabel = koPlan[0]?.stage || 'Knockout Stage';
        const updatedRules = { ...rules, byeParticipantIds };

        await Promise.all([
          ...eliminations,
          ...koPlan.map((fixture) =>
            db.orm.public.Match.create({
              tournamentId,
              stage: fixture.stage,
              round: fixture.round,
              matchNumber: fixture.matchNumber,
              groupName: 'Knockout Stage',
              homeParticipantId: fixture.homeParticipantId,
              awayParticipantId: fixture.awayParticipantId,
              status: 'SCHEDULED',
              notes: fixture.notes || null,
            })
          ),
          db.orm.public.Tournament.where({ id: tournamentId }).update({
            rules: JSON.stringify(updatedRules),
          }),
          db.orm.public.Announcement.create({
            tournamentId,
            title: `${stageLabel} Draw Live!`,
            content: `Group Stage complete for ${tournament.title}! Top ${advancePerGroup} per group have advanced to ${stageLabel}.`,
          }),
        ]);

        return {
          progressed: true,
          stageCreated: stageLabel,
          matchesCreated: koPlan.length,
        };
      }

      return { progressed: false };
    }
  }

  // 3. KNOCKOUT ROUND-BY-ROUND PROGRESSION
  const knockoutPool =
    tournament.format === 'GROUP_TO_KNOCKOUT'
      ? allMatches.filter((m) => m.stage !== 'Group Stage')
      : allMatches;

  if (knockoutPool.length === 0) return { progressed: false };

  const targetRound =
    justCompletedMatch && justCompletedMatch.stage !== 'Group Stage'
      ? justCompletedMatch.round
      : Math.max(...knockoutPool.map((m) => m.round || 1));

  const roundMatches = knockoutPool.filter((m) => (m.round || 1) === targetRound);
  if (roundMatches.length === 0 || !roundMatches.every((m) => m.status === 'COMPLETED')) {
    return { progressed: false };
  }

  const nextRound = targetRound + 1;
  if (knockoutPool.some((m) => (m.round || 1) === nextRound)) {
    return { progressed: false };
  }

  const tiesMap = new Map<number, TieMatchRecord[]>();
  for (const m of roundMatches) {
    const tieKey = m.matchNumber ?? m.id;
    if (!tiesMap.has(tieKey)) tiesMap.set(tieKey, []);
    tiesMap.get(tieKey)!.push(m);
  }

  const orderedTieKeys = Array.from(tiesMap.keys()).sort((a, b) => a - b);
  const winners: number[] = [];
  const losers: number[] = [];

  for (const key of orderedTieKeys) {
    const tieMatches = tiesMap.get(key)!;
    const isCurrentTie = justCompletedMatch
      ? tieMatches.some((tm) => tm.id === justCompletedMatch.id)
      : false;
    const outcome = resolveTieOutcome(
      tieMatches,
      isCurrentTie ? penaltyWinnerParticipantId : undefined
    );
    if (!outcome) {
      return { progressed: false };
    }
    winners.push(outcome.winnerId);
    losers.push(outcome.loserId);
  }

  const eliminationWrites = losers.map((loserId) =>
    db.orm.public.TournamentParticipant.where({ id: loserId }).update({
      status: 'ELIMINATED',
    })
  );

  const byeIds: number[] = Array.isArray(rules.byeParticipantIds) ? rules.byeParticipantIds : [];
  const advancingPlayers = [...byeIds, ...winners];

  if (advancingPlayers.length === 1) {
    const champId = advancingPlayers[0];
    const champName = await getPlayerLabel(champId);
    await Promise.all([
      ...eliminationWrites,
      db.orm.public.TournamentParticipant.where({ id: champId }).update({
        status: 'WINNER',
      }),
      db.orm.public.Tournament.where({ id: tournamentId }).update({
        status: 'COMPLETED',
        rules: JSON.stringify({ ...rules, byeParticipantIds: [] }),
      }),
      db.orm.public.Announcement.create({
        tournamentId,
        title: `Champion Crowned: ${champName}!`,
        content: `${champName} won ${tournament.title}!`,
      }),
    ]);
    return { progressed: true, championParticipantId: champId };
  }

  if (advancingPlayers.length >= 2) {
    const isTwoLegged = rules.legs === 2;
    const { matches: nextPlan, byeParticipantIds: nextByes } = generateKnockoutRoundMatches(
      advancingPlayers,
      nextRound,
      isTwoLegged,
      1,
      false
    );

    const nextStageLabel = nextPlan[0]?.stage || `Round ${nextRound}`;

    await Promise.all([
      ...eliminationWrites,
      ...nextPlan.map((fixture) =>
        db.orm.public.Match.create({
          tournamentId,
          stage: fixture.stage,
          round: fixture.round,
          matchNumber: fixture.matchNumber,
          groupName: 'Knockout Stage',
          homeParticipantId: fixture.homeParticipantId,
          awayParticipantId: fixture.awayParticipantId,
          status: 'SCHEDULED',
          notes: fixture.notes || null,
        })
      ),
      db.orm.public.Tournament.where({ id: tournamentId }).update({
        rules: JSON.stringify({ ...rules, byeParticipantIds: nextByes }),
      }),
      db.orm.public.Announcement.create({
        tournamentId,
        title: `${nextStageLabel} Fixtures Set!`,
        content: `${nextStageLabel} for ${tournament.title} is now live (${nextPlan.length} match${nextPlan.length > 1 ? 'es' : ''}).`,
      }),
    ]);

    return {
      progressed: true,
      stageCreated: nextStageLabel,
      matchesCreated: nextPlan.length,
    };
  }

  return { progressed: false };
}
