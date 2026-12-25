export type UserRole = 'ADMIN' | 'PLAYER' | 'SPECTATOR';

export interface PlayerStats {
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  goalsScored: number;
  goalsConceded: number;
  tournamentsWon: number;
  finalsReached: number;
}

export interface User {
  id: number;
  email: string;
  username: string;
  name: string;
  role: UserRole;
  avatarUrl?: string;
  bio?: string;
  location?: string;
  gamerTag?: string;
  favoriteTeam?: string;
  eloRating: number;
  stats?: PlayerStats;
}

export type CompetitionType = 'TOURNAMENT' | 'LEAGUE';

export type TournamentFormat =
  | 'LEAGUE'
  | 'HOME_AWAY'
  | 'ROUND_ROBIN'
  | 'SINGLE_ELIMINATION'
  | 'DOUBLE_ELIMINATION'
  | 'KNOCKOUT'
  | 'GROUP_TO_KNOCKOUT';

export type TournamentStatus =
  | 'DRAFT'
  | 'REGISTRATION_OPEN'
  | 'REGISTRATION_CLOSED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

export type TeamSelectionRule =
  | 'EXCLUSIVE'
  | 'OPEN'
  | 'UNRESTRICTED'
  | 'RESTRICTED'
  | 'MATCH_BY_MATCH'
  | 'TOURNAMENT_LOCKED';

export interface Tournament {
  id: number;
  title: string;
  slug: string;
  description: string;
  competitionType?: CompetitionType;
  format: TournamentFormat | string;
  status: TournamentStatus;
  teamSelectionRule: TeamSelectionRule | string;
  maxParticipants: number;
  minParticipants?: number;
  currentParticipantsCount?: number;
  approvedParticipantsCount?: number;
  participantsCount?: number;
  pendingParticipantsCount?: number;
  matchesCount?: number;
  completedMatchesCount?: number;
  entryFee?: string;
  prizePool?: string;
  rules?: string;
  bannerUrl?: string;
  startDate?: string;
  endDate?: string;
  adminId: number;
  adminName?: string;
}

export type ParticipantStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'CONFIRMED'
  | 'REGISTERED'
  | 'ELIMINATED'
  | 'DISQUALIFIED'
  | 'WINNER';

export interface TournamentParticipant {
  id: number;
  tournamentId: number;
  userId: number;
  userName: string;
  username?: string;
  userAvatar?: string;
  playerTag?: string;
  teamName: string;
  teamBadgeUrl?: string;
  groupName?: string;
  seed?: number | null;
  status: ParticipantStatus;
}

export type MatchStatus =
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'PENDING_VERIFICATION'
  | 'DISPUTED'
  | 'COMPLETED'
  | 'CANCELLED';

export interface MatchDispute {
  id: number;
  matchId: number;
  raisedByUserId: number;
  raisedByUserName: string;
  reason: string;
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED';
  adminNotes?: string;
  createdAt: string;
}

export interface Match {
  id: number;
  tournamentId: number;
  tournamentTitle: string;
  stage: string;
  round: number;
  matchNumber?: number | null;
  groupName?: string | null;
  homeParticipantId?: number;
  awayParticipantId?: number;
  homeParticipant: TournamentParticipant;
  awayParticipant: TournamentParticipant;
  homeScore?: number | null;
  awayScore?: number | null;
  status: MatchStatus;
  submittedByUserId?: number | null;
  submittedByUserName?: string | null;
  submittedHomeScore?: number | null;
  submittedAwayScore?: number | null;
  proofScreenshotUrl?: string | null;
  notes?: string | null;
  scheduledTime?: string | null;
  playedAt?: string | null;
  disputes?: MatchDispute[];
}

export interface Standing {
  id: number;
  tournamentId: number;
  participantId: number;
  participantName: string;
  username?: string;
  userAvatar?: string;
  teamName: string;
  groupName?: string | null;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  form?: ('W' | 'D' | 'L')[];
}

export interface Announcement {
  id: number;
  tournamentId: number;
  tournamentTitle: string;
  title: string;
  content: string;
  createdAt: string;
  authorName: string;
  badge?: string;
}
