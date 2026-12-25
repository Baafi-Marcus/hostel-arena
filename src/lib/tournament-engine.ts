import { CompetitionType } from '@/types';

export interface TournamentRulesConfig {
  competitionType?: CompetitionType;
  legs: 1 | 2; // 1 = Single Leg, 2 = Two-Legged (Home & Away)
  groupCount?: number; // e.g. 2 or 4 groups for group stage
  advancePerGroup?: number; // e.g. Top 2 advance
  halfDurationMinutes?: number; // e.g. 6, 8, 10
  extraTime: 'NONE' | 'GOLDEN_GOAL' | 'CLASSIC';
  penaltiesEnabled: boolean;
  pointsWin?: number;
  pointsDraw?: number;
  pointsLoss?: number;
  seasonLabel?: string;
  tiebreaker?: 'GD_THEN_GF' | 'H2H_THEN_GD';
  gameSpeed?: 'NORMAL' | 'FAST';
  difficulty?: 'LEGENDARY' | 'WORLD_CLASS';
  customNotes?: string;
}

export interface GeneratedMatchItem {
  stage: string;
  round: number;
  matchNumber: number;
  groupName?: string;
  homeParticipantId: number;
  awayParticipantId: number;
  status: 'SCHEDULED';
  notes?: string;
}

export function isLeagueFormat(format?: string, rules?: string | TournamentRulesConfig | null): boolean {
  if (rules) {
    try {
      const parsed = typeof rules === 'string' ? JSON.parse(rules) : rules;
      if (parsed?.competitionType === 'LEAGUE') return true;
      if (parsed?.competitionType === 'TOURNAMENT') return false;
    } catch {
      // ignore invalid JSON
    }
  }
  const f = (format || '').toUpperCase();
  return f === 'LEAGUE' || f === 'HOME_AWAY' || f === 'ROUND_ROBIN';
}

export function parseCompetitionRules(rules?: string | null): TournamentRulesConfig {
  const defaults: TournamentRulesConfig = {
    legs: 1,
    extraTime: 'CLASSIC',
    penaltiesEnabled: true,
    pointsWin: 3,
    pointsDraw: 1,
    pointsLoss: 0,
    tiebreaker: 'GD_THEN_GF',
  };
  if (!rules) return defaults;
  try {
    const parsed = JSON.parse(rules);
    return { ...defaults, ...parsed };
  } catch {
    return { ...defaults, customNotes: rules };
  }
}

/**
 * Generates round-robin matchdays using the circle (Berger) algorithm
 * so every participant plays at most once per matchday.
 */
function generateRoundRobinMatchdays(participantIds: number[], twoLegged: boolean): GeneratedMatchItem[] {
  const matches: GeneratedMatchItem[] = [];
  let matchCounter = 1;

  const list: (number | null)[] = [...participantIds];
  if (list.length % 2 !== 0) {
    list.push(null); // Bye slot
  }

  const totalTeams = list.length;
  const totalRounds = totalTeams - 1;
  const half = totalTeams / 2;

  const firstLegRounds: { home: number; away: number }[][] = [];
  const rotating = list.slice(1);
  const fixed = list[0];

  for (let r = 0; r < totalRounds; r++) {
    const roundPairs: { home: number; away: number }[] = [];
    const current = [fixed, ...rotating];

    for (let i = 0; i < half; i++) {
      const t1 = current[i];
      const t2 = current[totalTeams - 1 - i];
      if (t1 !== null && t2 !== null) {
        // Alternate home/away for fairness
        if (r % 2 === 1 && i === 0) {
          roundPairs.push({ home: t2, away: t1 });
        } else {
          roundPairs.push({ home: t1, away: t2 });
        }
      }
    }

    firstLegRounds.push(roundPairs);
    // Rotate clockwise
    const last = rotating.pop()!;
    rotating.unshift(last);
  }

  firstLegRounds.forEach((pairs, roundIdx) => {
    const md = roundIdx + 1;
    pairs.forEach((pair) => {
      matches.push({
        stage: `Matchday ${md}`,
        round: md,
        matchNumber: matchCounter++,
        homeParticipantId: pair.home,
        awayParticipantId: pair.away,
        status: 'SCHEDULED',
        notes: twoLegged ? `Matchday ${md} · First Half` : `Matchday ${md}`,
      });
    });
  });

  if (twoLegged) {
    firstLegRounds.forEach((pairs, roundIdx) => {
      const md = totalRounds + roundIdx + 1;
      pairs.forEach((pair) => {
        matches.push({
          stage: `Matchday ${md}`,
          round: md,
          matchNumber: matchCounter++,
          homeParticipantId: pair.away,
          awayParticipantId: pair.home,
          status: 'SCHEDULED',
          notes: `Matchday ${md} · Reverse Fixture`,
        });
      });
    });
  }

  return matches;
}

/**
 * Generates match fixtures according to admin-defined competition format and rules.
 */
export function generateTournamentFixtures(
  format: string,
  rules: TournamentRulesConfig,
  participantIds: number[]
): GeneratedMatchItem[] {
  const matches: GeneratedMatchItem[] = [];
  let matchCounter = 1;
  const normalizedFormat = (format || 'SINGLE_ELIMINATION').toUpperCase();
  const isTwoLegged =
    normalizedFormat === 'HOME_AWAY' ? true : rules.legs === 2;

  if (normalizedFormat === 'SINGLE_ELIMINATION' || normalizedFormat === 'KNOCKOUT' || normalizedFormat === 'DOUBLE_ELIMINATION') {
    const n = participantIds.length;
    let stageName = 'Knockout Round 1';
    if (n <= 2) stageName = 'Final';
    else if (n <= 4) stageName = 'Semi-Finals';
    else if (n <= 8) stageName = 'Quarter-Finals';
    else if (n <= 16) stageName = 'Round of 16';
    else if (n <= 32) stageName = 'Round of 32';

    const half = Math.floor(n / 2);
    for (let i = 0; i < half; i++) {
      const homeId = participantIds[i];
      const awayId = participantIds[n - 1 - i];

      matches.push({
        stage: stageName,
        round: 1,
        matchNumber: matchCounter++,
        homeParticipantId: homeId,
        awayParticipantId: awayId,
        status: 'SCHEDULED',
        notes: isTwoLegged && stageName !== 'Final' ? 'Leg 1 of 2' : 'Single match tie',
      });

      if (isTwoLegged && stageName !== 'Final') {
        matches.push({
          stage: stageName,
          round: 1,
          matchNumber: matchCounter++,
          homeParticipantId: awayId,
          awayParticipantId: homeId,
          status: 'SCHEDULED',
          notes: 'Leg 2 of 2 (Return leg)',
        });
      }
    }
    return matches;
  }

  if (normalizedFormat === 'GROUP_TO_KNOCKOUT') {
    const groupCount = rules.groupCount || (participantIds.length >= 16 ? 4 : 2);
    const groups: { [groupName: string]: number[] } = {};
    const groupLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

    for (let g = 0; g < groupCount; g++) {
      groups[groupLetters[g]] = [];
    }

    participantIds.forEach((pid, idx) => {
      const gIndex = idx % groupCount;
      groups[groupLetters[gIndex]].push(pid);
    });

    for (const [groupName, members] of Object.entries(groups)) {
      if (members.length < 2) continue;
      const groupFixtures = generateRoundRobinMatchdays(members, isTwoLegged);
      for (const gf of groupFixtures) {
        matches.push({
          ...gf,
          stage: 'Group Stage',
          matchNumber: matchCounter++,
          groupName: `Group ${groupName}`,
          notes: `Group ${groupName} · ${gf.stage}`,
        });
      }
    }
    return matches;
  }

  if (normalizedFormat === 'LEAGUE' || normalizedFormat === 'HOME_AWAY' || normalizedFormat === 'ROUND_ROBIN') {
    return generateRoundRobinMatchdays(participantIds, isTwoLegged);
  }

  return generateTournamentFixtures('SINGLE_ELIMINATION', rules, participantIds);
}
