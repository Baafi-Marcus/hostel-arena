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
  /** Participant IDs granted a first-round bye when team count is not a power of 2 */
  byeParticipantIds?: number[];
  /** Current active knockout round number */
  currentRound?: number;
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

export interface InitialFixturePlan {
  matches: GeneratedMatchItem[];
  byeParticipantIds: number[];
  groupAssignments: Map<number, string>;
}

/**
 * Unbiased Fisher-Yates shuffle so every draw is freshly randomized
 * and never repeats the same sequence over and over.
 */
export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Orders participants for a draw: explicitly seeded players keep their seed order,
 * while all unseeded players are randomly shuffled.
 */
export function prepareDrawOrder<T extends { id: number; seed?: number | null }>(
  participants: T[]
): T[] {
  const seeded = participants
    .filter((p) => p.seed !== null && p.seed !== undefined)
    .sort((a, b) => (a.seed as number) - (b.seed as number));
  const unseeded = shuffleArray(
    participants.filter((p) => p.seed === null || p.seed === undefined)
  );
  return [...seeded, ...unseeded];
}

export function getKnockoutStageName(totalTeamsInRound: number, isPreliminary = false): string {
  if (isPreliminary) return 'Preliminary Round';
  if (totalTeamsInRound <= 2) return 'Final';
  if (totalTeamsInRound <= 4) return 'Semi-Finals';
  if (totalTeamsInRound <= 8) return 'Quarter-Finals';
  if (totalTeamsInRound <= 16) return 'Round of 16';
  if (totalTeamsInRound <= 32) return 'Round of 32';
  return `Knockout Round (${totalTeamsInRound})`;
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
 * Generates standard round-robin matchdays using the circle (Berger) algorithm
 * with randomized participant slot order and randomized matchday home/away balance
 * so every competition gets a fresh, fair schedule.
 */
function generateRoundRobinMatchdays(
  participantIds: number[],
  twoLegged: boolean,
  randomizeOrder = true
): GeneratedMatchItem[] {
  const matches: GeneratedMatchItem[] = [];
  let matchCounter = 1;

  const ordered = randomizeOrder ? shuffleArray(participantIds) : [...participantIds];
  const list: (number | null)[] = [...ordered];
  if (list.length % 2 !== 0) {
    list.push(null); // Bye slot for odd team count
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
        if ((r + i) % 2 === 1) {
          roundPairs.push({ home: t2, away: t1 });
        } else {
          roundPairs.push({ home: t1, away: t2 });
        }
      }
    }

    firstLegRounds.push(shuffleArray(roundPairs));
    const last = rotating.pop()!;
    rotating.unshift(last);
  }

  // Shuffle matchday sequence so Matchday 1 isn't always the same structural rotation
  const shuffledRounds = shuffleArray(firstLegRounds);

  shuffledRounds.forEach((pairs, roundIdx) => {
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
    shuffledRounds.forEach((pairs, roundIdx) => {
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
 * Generates knockout round ties for a given list of participant IDs.
 * If participant count is not a power of 2 on the opening round, calculates
 * standard preliminary matches + byes so no player is ever dropped.
 */
export function generateKnockoutRoundMatches(
  participantIds: number[],
  roundNumber: number,
  twoLegged: boolean,
  startMatchNumber = 1,
  randomizePairings = false
): { matches: GeneratedMatchItem[]; byeParticipantIds: number[] } {
  const n = participantIds.length;
  if (n < 2) return { matches: [], byeParticipantIds: [...participantIds] };

  const pool = randomizePairings ? shuffleArray(participantIds) : [...participantIds];

  // Nearest power of 2 <= n
  const lowerPow2 = Math.pow(2, Math.floor(Math.log2(n)));
  const isPowerOf2 = lowerPow2 === n;

  const matches: GeneratedMatchItem[] = [];
  let matchCounter = startMatchNumber;

  if (isPowerOf2) {
    const stageName = getKnockoutStageName(n);
    const useTwoLegs = twoLegged && stageName !== 'Final';
    const half = n / 2;

    for (let i = 0; i < half; i++) {
      const homeId = pool[i];
      const awayId = pool[n - 1 - i];
      const tieNum = i + 1;

      matches.push({
        stage: stageName,
        round: roundNumber,
        matchNumber: tieNum,
        homeParticipantId: homeId,
        awayParticipantId: awayId,
        status: 'SCHEDULED',
        notes: useTwoLegs ? `Tie #${tieNum} · Leg 1 of 2` : `Tie #${tieNum}`,
      });

      if (useTwoLegs) {
        matches.push({
          stage: stageName,
          round: roundNumber,
          matchNumber: tieNum,
          homeParticipantId: awayId,
          awayParticipantId: homeId,
          status: 'SCHEDULED',
          notes: `Tie #${tieNum} · Leg 2 of 2`,
        });
      }
    }

    return { matches, byeParticipantIds: [] };
  }

  // Non-power-of-2: (n - lowerPow2) ties reduce the field to exactly lowerPow2 for the next round
  const preliminaryTiesCount = n - lowerPow2;
  const playInCount = preliminaryTiesCount * 2;
  const byeParticipantIds = pool.slice(0, n - playInCount);
  const playInPlayers = pool.slice(n - playInCount);
  const stageName = getKnockoutStageName(lowerPow2 * 2, true);
  const useTwoLegs = twoLegged && lowerPow2 * 2 > 2;

  for (let i = 0; i < preliminaryTiesCount; i++) {
    const homeId = playInPlayers[i];
    const awayId = playInPlayers[playInCount - 1 - i];
    const tieNum = matchCounter++;

    matches.push({
      stage: stageName,
      round: roundNumber,
      matchNumber: tieNum,
      homeParticipantId: homeId,
      awayParticipantId: awayId,
      status: 'SCHEDULED',
      notes: useTwoLegs ? `Play-In #${tieNum} · Leg 1 of 2` : `Play-In #${tieNum}`,
    });

    if (useTwoLegs) {
      matches.push({
        stage: stageName,
        round: roundNumber,
        matchNumber: tieNum,
        homeParticipantId: awayId,
        awayParticipantId: homeId,
        status: 'SCHEDULED',
        notes: `Play-In #${tieNum} · Leg 2 of 2`,
      });
    }
  }

  return { matches, byeParticipantIds };
}

/**
 * Generates initial competition fixtures according to format, rules, and randomized draw.
 */
export function generateCompetitionDraw(
  format: string,
  rules: TournamentRulesConfig,
  participantIds: number[]
): InitialFixturePlan {
  const normalizedFormat = (format || 'SINGLE_ELIMINATION').toUpperCase();
  const isTwoLegged = normalizedFormat === 'HOME_AWAY' ? true : rules.legs === 2;
  const groupAssignments = new Map<number, string>();

  if (
    normalizedFormat === 'SINGLE_ELIMINATION' ||
    normalizedFormat === 'KNOCKOUT' ||
    normalizedFormat === 'DOUBLE_ELIMINATION'
  ) {
    const { matches, byeParticipantIds } = generateKnockoutRoundMatches(
      participantIds,
      1,
      isTwoLegged,
      1,
      false
    );
    return { matches, byeParticipantIds, groupAssignments };
  }

  if (normalizedFormat === 'GROUP_TO_KNOCKOUT') {
    const groupCount = Math.min(
      rules.groupCount || (participantIds.length >= 12 ? 4 : 2),
      Math.max(1, Math.floor(participantIds.length / 2))
    );
    const groups: { [groupName: string]: number[] } = {};
    const groupLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

    for (let g = 0; g < groupCount; g++) {
      groups[groupLetters[g]] = [];
    }

    // Snake / pot distribution across groups after draw order so groups are balanced and fresh
    participantIds.forEach((pid, idx) => {
      const cycle = Math.floor(idx / groupCount);
      const pos = idx % groupCount;
      const gIndex = cycle % 2 === 0 ? pos : groupCount - 1 - pos;
      const gLetter = groupLetters[gIndex];
      groups[gLetter].push(pid);
      groupAssignments.set(pid, `Group ${gLetter}`);
    });

    const matches: GeneratedMatchItem[] = [];
    let matchCounter = 1;
    for (const [groupName, members] of Object.entries(groups)) {
      if (members.length < 2) continue;
      const groupFixtures = generateRoundRobinMatchdays(members, isTwoLegged, true);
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

    return { matches, byeParticipantIds: [], groupAssignments };
  }

  // LEAGUE / HOME_AWAY / ROUND_ROBIN
  const matches = generateRoundRobinMatchdays(participantIds, isTwoLegged, true);
  return { matches, byeParticipantIds: [], groupAssignments };
}

/**
 * Backward-compatible wrapper returning GeneratedMatchItem[].
 */
export function generateTournamentFixtures(
  format: string,
  rules: TournamentRulesConfig,
  participantIds: number[]
): GeneratedMatchItem[] {
  return generateCompetitionDraw(format, rules, participantIds).matches;
}
