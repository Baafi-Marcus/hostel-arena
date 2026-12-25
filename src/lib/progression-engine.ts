import { db } from '@/prisma/db';
import { recomputeCompetitionStandings } from '@/lib/standings-helper';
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

/**
 * Resolves the winner & loser of a knockout tie (supports 1-leg and 2-leg aggregate ties).
 * Returns null if the tie is still drawn on aggregate.
 */
function resolveTieOutcome(tieMatches: any[]): { winnerId: number; loserId: number } | null {
  if (tieMatches.length === 0) return null;

  const firstLeg = [...tieMatches].sort((a, b) => a.id - b.id)[0];
  const teamA = firstLeg.homeParticipantId;
  const teamB = firstLeg.awayParticipantId;

  let goalsA = 0;
  let goalsB = 0;

  for (const m of tieMatches) {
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
  return null;
}

/**
 * Cross-pairs group qualifiers so Group A #1 plays Group B #2, Group B #1 plays Group A #2, etc.
 */
function buildCrossGroupQualifiers(
  groupedStandings: Map<string, any[]>,
  advancePerGroup: number
): number[] {
  const groupKeys = Array.from(groupedStandings.keys()).sort();
  if (groupKeys.length === 0) return [];

  const winners: number[] = [];
  const runnersUp: number[] = [];
  const extras: number[] = [];

  for (const key of groupKeys) {
    const rows = (groupedStandings.get(key) || []).sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.goalDifference !== a.goalDifference) return b.goalDifference - a.goalDifference;
      return b.goalsFor - a.goalsFor;
    });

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
 * - Leagues: recomputes table and crowns Champion once all matchdays complete.
 * - Group + Knockout: advances top qualifiers into Knockout once all group games complete.
 * - Knockouts: generates next round (Quarter-Finals -> Semi-Finals -> Final) and crowns Champion.
 */
export async function checkAndAdvanceCompetition(
  tournamentId: number,
  justCompletedMatch?: any
): Promise<ProgressionOutcome> {
  const tournament = await db.orm.public.Tournament.where({ id: tournamentId }).first();
  if (!tournament) return { progressed: false };

  const rules = parseCompetitionRules(tournament.rules);
  const allMatches = (await db.orm.public.Match.all()).filter(
    (m) => m.tournamentId === tournamentId
  );
  if (allMatches.length === 0) return { progressed: false };

  const allParticipants = (await db.orm.public.TournamentParticipant.all()).filter(
    (p) => p.tournamentId === tournamentId
  );
  const userList = await db.orm.public.User.all();
  const userMap = new Map(userList.map((u) => [u.id, u]));
  const partMap = new Map(allParticipants.map((p) => [p.id, p]));

  const getPlayerLabel = (participantId: number) => {
    const p = partMap.get(participantId);
    const u = p ? userMap.get(p.userId) : null;
    return u?.name || `Player #${participantId}`;
  };

  // 1. LEAGUE / ROUND-ROBIN PROGRESSION
  if (isLeagueFormat(tournament.format, tournament.rules)) {
    const savedStandings = await recomputeCompetitionStandings(tournamentId);
    const allDone = allMatches.every((m) => m.status === 'COMPLETED');

    if (allDone && tournament.status !== 'COMPLETED' && savedStandings.length > 0) {
      const sorted = [...savedStandings]
        .filter((s): s is NonNullable<typeof s> => Boolean(s))
        .sort((a, b) => {
          if (b.points !== a.points) return b.points - a.points;
          if (b.goalDifference !== a.goalDifference) return b.goalDifference - a.goalDifference;
          return b.goalsFor - a.goalsFor;
        });

      const champion = sorted[0];
      if (champion) {
        await db.orm.public.TournamentParticipant.where({ id: champion.participantId }).update({
          status: 'WINNER',
        });
        await db.orm.public.Tournament.where({ id: tournamentId }).update({
          status: 'COMPLETED',
        });
        await db.orm.public.Announcement.create({
          tournamentId,
          title: `League Champion Crowned: ${getPlayerLabel(champion.participantId)}!`,
          content: `${getPlayerLabel(champion.participantId)} finished top of ${tournament.title} with ${champion.points} points!`,
        });
        return { progressed: true, championParticipantId: champion.participantId };
      }
    }
    return { progressed: false };
  }

  // 2. GROUP STAGE -> KNOCKOUT PROGRESSION
  if (tournament.format === 'GROUP_TO_KNOCKOUT') {
    await recomputeCompetitionStandings(tournamentId);

    const groupMatches = allMatches.filter((m) => m.stage === 'Group Stage');
    const knockoutMatches = allMatches.filter((m) => m.stage !== 'Group Stage');

    if (groupMatches.length > 0 && knockoutMatches.length === 0) {
      const allGroupsFinished = groupMatches.every((m) => m.status === 'COMPLETED');
      if (!allGroupsFinished) return { progressed: false };

      const standings = (await db.orm.public.Standing.all()).filter(
        (s) => s.tournamentId === tournamentId
      );
      const grouped = new Map<string, any[]>();
      for (const s of standings) {
        const key = s.groupName || 'Group A';
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key)!.push(s);
      }

      const advancePerGroup = rules.advancePerGroup || 2;
      const qualifiers = buildCrossGroupQualifiers(grouped, advancePerGroup);

      if (qualifiers.length >= 2) {
        const qualifierSet = new Set(qualifiers);
        for (const p of allParticipants) {
          if (
            !qualifierSet.has(p.id) &&
            (p.status === 'APPROVED' || p.status === 'CONFIRMED')
          ) {
            await db.orm.public.TournamentParticipant.where({ id: p.id }).update({
              status: 'ELIMINATED',
            });
          }
        }

        const firstKoRound = 100;
        const isTwoLegged = rules.legs === 2;
        const { matches: koPlan, byeParticipantIds } = generateKnockoutRoundMatches(
          qualifiers,
          firstKoRound,
          isTwoLegged,
          1,
          false
        );

        for (const fixture of koPlan) {
          await db.orm.public.Match.create({
            tournamentId,
            stage: fixture.stage,
            round: fixture.round,
            matchNumber: fixture.matchNumber,
            groupName: 'Knockout Stage',
            homeParticipantId: fixture.homeParticipantId,
            awayParticipantId: fixture.awayParticipantId,
            status: 'SCHEDULED',
            notes: fixture.notes || null,
          });
        }

        const updatedRules = { ...rules, byeParticipantIds };
        await db.orm.public.Tournament.where({ id: tournamentId }).update({
          rules: JSON.stringify(updatedRules),
        });

        const stageLabel = koPlan[0]?.stage || 'Knockout Stage';
        await db.orm.public.Announcement.create({
          tournamentId,
          title: `${stageLabel} Draw Live!`,
          content: `Group Stage complete for ${tournament.title}! Top ${advancePerGroup} per group have advanced to ${stageLabel}.`,
        });

        return {
          progressed: true,
          stageCreated: stageLabel,
          matchesCreated: koPlan.length,
        };
      }

      return { progressed: false };
    }
  }

  // 3. KNOCKOUT ROUND-BY-ROUND PROGRESSION (Handles single-leg, 2-leg, and byes)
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
  if (roundMatches.length === 0) return { progressed: false };

  if (!roundMatches.every((m) => m.status === 'COMPLETED')) {
    return { progressed: false };
  }

  const nextRound = targetRound + 1;
  const nextRoundExists = knockoutPool.some((m) => (m.round || 1) === nextRound);
  if (nextRoundExists) {
    return { progressed: false };
  }

  const tiesMap = new Map<number, any[]>();
  for (const m of roundMatches) {
    const tieKey = m.matchNumber ?? m.id;
    if (!tiesMap.has(tieKey)) tiesMap.set(tieKey, []);
    tiesMap.get(tieKey)!.push(m);
  }

  const orderedTieKeys = Array.from(tiesMap.keys()).sort((a, b) => a - b);
  const winners: number[] = [];
  const losers: number[] = [];

  for (const key of orderedTieKeys) {
    const outcome = resolveTieOutcome(tiesMap.get(key)!);
    if (!outcome) {
      return { progressed: false };
    }
    winners.push(outcome.winnerId);
    losers.push(outcome.loserId);
  }

  for (const loserId of losers) {
    await db.orm.public.TournamentParticipant.where({ id: loserId }).update({
      status: 'ELIMINATED',
    });
  }

  const byeIds: number[] = Array.isArray(rules.byeParticipantIds) ? rules.byeParticipantIds : [];
  const advancingPlayers = [...byeIds, ...winners];

  if (advancingPlayers.length === 1) {
    const champId = advancingPlayers[0];
    await db.orm.public.TournamentParticipant.where({ id: champId }).update({
      status: 'WINNER',
    });
    await db.orm.public.Tournament.where({ id: tournamentId }).update({
      status: 'COMPLETED',
      rules: JSON.stringify({ ...rules, byeParticipantIds: [] }),
    });
    await db.orm.public.Announcement.create({
      tournamentId,
      title: `Champion Crowned: ${getPlayerLabel(champId)}!`,
      content: `${getPlayerLabel(champId)} won ${tournament.title}!`,
    });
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

    for (const fixture of nextPlan) {
      await db.orm.public.Match.create({
        tournamentId,
        stage: fixture.stage,
        round: fixture.round,
        matchNumber: fixture.matchNumber,
        groupName: 'Knockout Stage',
        homeParticipantId: fixture.homeParticipantId,
        awayParticipantId: fixture.awayParticipantId,
        status: 'SCHEDULED',
        notes: fixture.notes || null,
      });
    }

    await db.orm.public.Tournament.where({ id: tournamentId }).update({
      rules: JSON.stringify({ ...rules, byeParticipantIds: nextByes }),
    });

    const nextStageLabel = nextPlan[0]?.stage || `Round ${nextRound}`;
    await db.orm.public.Announcement.create({
      tournamentId,
      title: `${nextStageLabel} Fixtures Set!`,
      content: `${nextStageLabel} for ${tournament.title} is now live (${nextPlan.length} match${nextPlan.length > 1 ? 'es' : ''}).`,
    });

    return {
      progressed: true,
      stageCreated: nextStageLabel,
      matchesCreated: nextPlan.length,
    };
  }

  return { progressed: false };
}
