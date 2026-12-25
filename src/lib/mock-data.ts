import { User, Tournament, Match, Standing, Announcement } from '@/types';

export const CURRENT_USER_ADMIN: User = {
  id: 1,
  username: 'arena_admin',
  name: 'Tournament Director',
  email: 'admin@footyarena.gg',
  role: 'ADMIN',
  eloRating: 1480,
};

export const CURRENT_USER_SPECTATOR: User = {
  id: 0,
  username: 'guest',
  name: 'Guest Spectator',
  email: '',
  role: 'SPECTATOR',
  eloRating: 1200,
};

export const MOCK_TOURNAMENTS: Tournament[] = [];
export const MOCK_STANDINGS_GROUP_A: Standing[] = [];
export const MOCK_STANDINGS_GROUP_B: Standing[] = [];
export const MOCK_MATCHES: Match[] = [];
export const MOCK_ANNOUNCEMENTS: Announcement[] = [];
export const MOCK_LEADERBOARD_USERS: User[] = [];
