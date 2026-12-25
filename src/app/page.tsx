'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Trophy,
  Swords,
  Crown,
  Megaphone,
  Menu,
  X,
  CheckCircle2,
  Clock,
  Shield,
  LayoutDashboard,
  Home as HomeIcon,
  BarChart2,
  Calendar,
  History,
  Award,
  Layers,
  Bell,
  ArrowRight,
  UserCircle2,
} from 'lucide-react';
import { AuthModal } from '@/components/AuthModal';
import { FC_TEAMS } from '@/lib/teams';
import { isLeagueFormat, parseCompetitionRules } from '@/lib/tournament-engine';
import { Announcement, Match, Standing, Tournament, TournamentParticipant, User } from '@/types';

interface NotificationItem {
  id: number;
  title: string;
  message: string;
  time: string;
  unread: boolean;
}

interface RosterParticipantItem extends TournamentParticipant {
  user?: {
    id: number;
    name: string;
    username: string;
    eloRating: number;
    role: string;
  } | null;
}
import { cn } from '@/lib/utils';

const CURRENT_USER_SPECTATOR: User = {
  id: 0,
  username: 'guest',
  name: 'Guest',
  email: '',
  role: 'SPECTATOR',
  eloRating: 1200,
};

const STATUS_LABELS: Record<string, string> = {
  scheduled: 'Scheduled',
  in_progress: 'Live',
  awaiting_confirmation: 'Pending',
  pending_verification: 'Pending',
  disputed: 'Disputed',
  confirmed: 'Confirmed',
  walkover: 'Walkover',
  cancelled: 'Cancelled',
  draft: 'Setup',
  registration: 'Open',
  registration_open: 'Open',
  registration_closed: 'Locked',
  active: 'Live',
  completed: 'Completed',
};

const FORMAT_LABELS: Record<string, string> = {
  LEAGUE: 'Round-Robin League',
  HOME_AWAY: 'Home & Away League',
  ROUND_ROBIN: 'Round-Robin League',
  SINGLE_ELIMINATION: 'Knockout Cup',
  DOUBLE_ELIMINATION: 'Double Elimination',
  KNOCKOUT: 'Knockout Cup',
  GROUP_TO_KNOCKOUT: 'Groups + Knockout',
};

function StatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const colorMap: Record<string, string> = {
    confirmed: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    completed: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    awaiting_confirmation: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    pending_verification: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    disputed: 'bg-destructive/15 text-destructive border-destructive/30',
    active: 'bg-primary/15 text-primary border-primary/30',
    in_progress: 'bg-primary/15 text-primary border-primary/30',
    registration: 'bg-accent/15 text-accent border-accent/30',
    registration_open: 'bg-accent/15 text-accent border-accent/30',
    registration_closed: 'bg-secondary text-muted-foreground border-border',
    draft: 'bg-muted text-muted-foreground border-border',
    scheduled: 'bg-secondary text-muted-foreground border-border',
  };

  const badgeClass = colorMap[normalized] || 'bg-secondary text-secondary-foreground border-border';
  const label = STATUS_LABELS[normalized] || status.replace(/_/g, ' ');

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap uppercase tracking-wider',
        badgeClass
      )}
    >
      {label}
    </span>
  );
}

export default function HomePage() {
  const [currentUser, setCurrentUser] = useState<User>(CURRENT_USER_SPECTATOR);
  const [currentView, setCurrentView] = useState<
    'home' | 'tournaments' | 'leaderboard' | 'hall-of-fame' | 'head-to-head' | 'player-dashboard'
  >('home');

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Live DB state
  const [matches, setMatches] = useState<Match[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [usersList, setUsersList] = useState<User[]>([]);

  // Selected competition in Competitions Center
  const [competitionFilter, setCompetitionFilter] = useState<'ALL' | 'LEAGUE' | 'TOURNAMENT'>('ALL');
  const [selectedCompetitionId, setSelectedCompetitionId] = useState<number | null>(null);
  const [competitionTab, setCompetitionTab] = useState<'standings' | 'fixtures' | 'bracket' | 'roster'>('standings');
  const [selectedStandings, setSelectedStandings] = useState<Standing[]>([]);
  const [selectedRoster, setSelectedRoster] = useState<RosterParticipantItem[]>([]);

  // Modals
  const [registerModalTournament, setRegisterModalTournament] = useState<Tournament | null>(null);
  const [selectedClub, setSelectedClub] = useState<string>('Real Madrid');
  const [registrationSuccess, setRegistrationSuccess] = useState<string | null>(null);
  const [detailModalTournament, setDetailModalTournament] = useState<Tournament | null>(null);
  const [selectedPlayerProfile, setSelectedPlayerProfile] = useState<User | null>(null);
  const [activeMatchModal, setActiveMatchModal] = useState<Match | null>(null);

  // Optional Player Sign In Modal
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');

  // Head-to-head selectors
  const [h2hPlayer1Id, setH2hPlayer1Id] = useState<number>(0);
  const [h2hPlayer2Id, setH2hPlayer2Id] = useState<number>(0);

  // Notifications
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);

  // Player space sidebar tab
  const [playerSidebarTab, setPlayerSidebarTab] = useState<'overview' | 'fixtures' | 'results' | 'profile'>('overview');

  const fetchTournaments = useCallback(async () => {
    try {
      const res = await fetch('/api/tournaments');
      const data = await res.json();
      if (res.ok && Array.isArray(data.tournaments)) {
        const list = data.tournaments as Tournament[];
        setTournaments(list);
        setSelectedCompetitionId((prev) => {
          if (prev && list.some((t) => t.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      }
    } catch (e) {
      console.error('Failed to load competitions:', e);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const syncAll = async () => {
      try {
        const [tRes, uRes, mRes, aRes] = await Promise.all([
          fetch('/api/tournaments').then((r) => r.json()),
          fetch('/api/users').then((r) => r.json()),
          fetch('/api/matches').then((r) => r.json()),
          fetch('/api/announcements').then((r) => r.json()),
        ]);
        if (!active) return;
        if (Array.isArray(tRes.tournaments)) {
          const list = tRes.tournaments as Tournament[];
          setTournaments(list);
          setSelectedCompetitionId((prev) =>
            prev && list.some((t) => t.id === prev) ? prev : list[0]?.id ?? null
          );
        }
        if (Array.isArray(uRes.users)) {
          const sorted = (uRes.users as User[])
            .filter((u) => u.role !== 'ADMIN')
            .sort((a, b) => (b.eloRating || 1200) - (a.eloRating || 1200));
          setUsersList(sorted);
          if (sorted.length >= 2) {
            setH2hPlayer1Id((prev) => (sorted.some((s) => s.id === prev) ? prev : sorted[0].id));
            setH2hPlayer2Id((prev) => (sorted.some((s) => s.id === prev) ? prev : sorted[1].id));
          } else if (sorted.length === 1) {
            setH2hPlayer1Id(sorted[0].id);
          }
        }
        if (Array.isArray(mRes.matches)) setMatches(mRes.matches);
        if (Array.isArray(aRes.announcements)) setAnnouncements(aRes.announcements);
      } catch (e) {
        console.error('Failed to sync arena data:', e);
      }
    };

    syncAll();
    const onFocus = () => {
      syncAll();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  // Fetch standings & roster for the selected competition
  const selectedCompetition = useMemo(
    () => tournaments.find((t) => t.id === selectedCompetitionId) || tournaments[0] || null,
    [tournaments, selectedCompetitionId]
  );

  useEffect(() => {
    if (!selectedCompetition) return;
    let active = true;

    Promise.all([
      fetch(`/api/standings?tournamentId=${selectedCompetition.id}`).then((r) =>
        r.json().then((d) => ({ ok: r.ok, d }))
      ),
      fetch(`/api/tournaments/${selectedCompetition.id}/participants`).then((r) =>
        r.json().then((d) => ({ ok: r.ok, d }))
      ),
    ])
      .then(([stRes, pRes]) => {
        if (!active) return;
        if (stRes.ok && Array.isArray(stRes.d.standings)) {
          setSelectedStandings(stRes.d.standings);
        }
        if (pRes.ok && Array.isArray(pRes.d.participants)) {
          setSelectedRoster(
            (pRes.d.participants as RosterParticipantItem[]).filter(
              (p) => p.status !== 'PENDING_APPROVAL' && p.status !== 'REJECTED'
            )
          );
        }
      })
      .catch((e) => console.error('Failed to load competition details:', e));

    return () => {
      active = false;
    };
  }, [selectedCompetition]);

  const completedTournament = useMemo(
    () => tournaments.find((t) => t.status === 'COMPLETED'),
    [tournaments]
  );
  const activeTournament = useMemo(() => tournaments[0], [tournaments]);

  const allPlayers = usersList;

  const h2hStats = useMemo(() => {
    const p1 = allPlayers.find((u) => u.id === h2hPlayer1Id);
    const p2 = allPlayers.find((u) => u.id === h2hPlayer2Id);
    if (!p1 || !p2 || p1.id === p2.id) return null;

    const h2hMatches = matches.filter((m) => {
      const ids = [m.homeParticipant.userId, m.awayParticipant.userId];
      return ids.includes(p1.id) && ids.includes(p2.id) && m.status === 'COMPLETED';
    });

    let p1Wins = 0,
      p2Wins = 0,
      draws = 0,
      p1Goals = 0,
      p2Goals = 0;
    for (const m of h2hMatches) {
      const p1IsHome = m.homeParticipant.userId === p1.id;
      const hScore = m.homeScore ?? 0;
      const aScore = m.awayScore ?? 0;
      p1Goals += p1IsHome ? hScore : aScore;
      p2Goals += p1IsHome ? aScore : hScore;
      if (hScore === aScore) draws++;
      else if ((p1IsHome && hScore > aScore) || (!p1IsHome && aScore > hScore)) p1Wins++;
      else p2Wins++;
    }
    return { p1, p2, h2hMatches, p1Wins, p2Wins, draws, p1Goals, p2Goals };
  }, [allPlayers, h2hPlayer1Id, h2hPlayer2Id, matches]);

  const myMatches = useMemo(
    () =>
      matches.filter(
        (m) => m.homeParticipant.userId === currentUser.id || m.awayParticipant.userId === currentUser.id
      ),
    [matches, currentUser.id]
  );
  const myCompletedMatches = myMatches.filter((m) => m.status === 'COMPLETED');
  const myUpcomingMatches = myMatches.filter(
    (m) => m.status === 'SCHEDULED' || m.status === 'IN_PROGRESS' || m.status === 'PENDING_VERIFICATION'
  );

  const completedMatches = matches.filter((m) => m.status === 'COMPLETED');
  const upcomingMatches = matches.filter(
    (m) =>
      m.status === 'SCHEDULED' ||
      m.status === 'IN_PROGRESS' ||
      m.status === 'PENDING_VERIFICATION' ||
      m.status === 'DISPUTED'
  );

  const selectedCompetitionMatches = useMemo(() => {
    if (!selectedCompetition) return [];
    return matches.filter((m) => m.tournamentId === selectedCompetition.id);
  }, [matches, selectedCompetition]);

  const standingsByGroup = useMemo(() => {
    const groups = new Map<string, Standing[]>();
    for (const s of selectedStandings) {
      const key = s.groupName || 'League Table';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(s);
    }
    return Array.from(groups.entries());
  }, [selectedStandings]);

  const filteredCompetitions = useMemo(() => {
    return tournaments.filter((t) => {
      const isLeague = isLeagueFormat(t.format, t.rules);
      if (competitionFilter === 'LEAGUE') return isLeague;
      if (competitionFilter === 'TOURNAMENT') return !isLeague;
      return true;
    });
  }, [tournaments, competitionFilter]);

  const handleAuthSuccess = (userData: Record<string, unknown>) => {
    const user = userData as unknown as User;
    setCurrentUser(user);
    setUsersList((prev) => {
      if (prev.some((u) => u.id === user.id)) return prev;
      return [...prev, user];
    });

    setNotifications((prev) => [
      {
        id: Date.now(),
        title: 'Signed In',
        message: `Signed in as ${user.name}. ELO Rating: ${user.eloRating}.`,
        time: 'Just now',
        unread: true,
      },
      ...prev,
    ]);
  };

  const handleSignOut = () => {
    setCurrentUser(CURRENT_USER_SPECTATOR);
    setCurrentView('home');
    setIsMobileMenuOpen(false);
  };

  const handleRegisterTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!registerModalTournament) return;

    try {
      const res = await fetch(`/api/tournaments/${registerModalTournament.id}/participants`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: currentUser.id,
          teamName: selectedClub,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setRegistrationSuccess(`Notice: ${data.error || 'Failed to submit request'}`);
        return;
      }

      setRegistrationSuccess(
        `Request submitted for ${selectedClub}! The competition admin will confirm your spot.`
      );
      fetchTournaments();

      setTimeout(() => {
        setRegistrationSuccess(null);
        setRegisterModalTournament(null);
      }, 3000);
    } catch (err: unknown) {
      setRegistrationSuccess(`Error: ${err instanceof Error ? err.message : 'Request failed'}`);
    }
  };

  const openCompetitionCenter = (t: Tournament) => {
    setSelectedCompetitionId(t.id);
    const isLeague = isLeagueFormat(t.format, t.rules);
    setCompetitionTab(isLeague || t.format === 'GROUP_TO_KNOCKOUT' ? 'standings' : 'bracket');
    setCurrentView('tournaments');
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground font-sans selection:bg-primary selection:text-primary-foreground">
      {/* Main Header */}
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4">
          {/* Logo */}
          <button
            onClick={() => setCurrentView('home')}
            className="flex items-center gap-2.5 text-left group"
          >
            <div className="relative h-9 w-9 shrink-0 flex items-center justify-center rounded-full bg-black overflow-hidden border border-primary/40 group-hover:border-primary transition">
              <img
                src="/footy-arena-logo.jpeg"
                alt="Footy Arena Logo"
                className="h-full w-full object-cover group-hover:scale-105 transition"
              />
            </div>
            <span className="font-display text-xl tracking-wider uppercase">
              FOOTY <span className="text-primary">ARENA</span>
            </span>
          </button>

          {/* Navigation Links */}
          <nav className="hidden flex-1 items-center gap-6 md:flex">
            <button
              onClick={() => setCurrentView('home')}
              className={cn(
                'text-xs font-bold uppercase tracking-wider transition-colors flex items-center gap-1.5',
                currentView === 'home' ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <HomeIcon className="w-3.5 h-3.5" /> Home
            </button>

            {currentUser.role === 'PLAYER' && (
              <button
                onClick={() => setCurrentView('player-dashboard')}
                className={cn(
                  'text-xs font-bold uppercase tracking-wider transition-colors flex items-center gap-1.5',
                  currentView === 'player-dashboard' ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <LayoutDashboard className="w-3.5 h-3.5" /> My Space
              </button>
            )}

            <button
              onClick={() => setCurrentView('tournaments')}
              className={cn(
                'text-xs font-bold uppercase tracking-wider transition-colors',
                currentView === 'tournaments' ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Leagues &amp; Cups
            </button>
            <button
              onClick={() => setCurrentView('leaderboard')}
              className={cn(
                'text-xs font-bold uppercase tracking-wider transition-colors',
                currentView === 'leaderboard' ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Rankings
            </button>
            <button
              onClick={() => setCurrentView('hall-of-fame')}
              className={cn(
                'text-xs font-bold uppercase tracking-wider transition-colors',
                currentView === 'hall-of-fame' ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Hall of Fame
            </button>
            <button
              onClick={() => setCurrentView('head-to-head')}
              className={cn(
                'text-xs font-bold uppercase tracking-wider transition-colors',
                currentView === 'head-to-head' ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Head-to-head
            </button>
          </nav>

          {/* Right Controls */}
          <div className="ml-auto flex items-center gap-2.5">
            {/* Notification Bell */}
            <div className="relative">
              <button
                onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
                className="relative p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                {notifications.some((n) => n.unread) && (
                  <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-primary animate-pulse" />
                )}
              </button>

              {isNotificationsOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-lg border border-border bg-card p-4 shadow-2xl z-50 animate-in fade-in zoom-in-95 space-y-3">
                  <div className="flex items-center justify-between border-b border-border pb-2">
                    <div className="font-display text-base tracking-wide flex items-center gap-1.5">
                      <Bell className="w-4 h-4 text-primary" /> Notifications
                    </div>
                    <button
                      onClick={() =>
                        setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })))
                      }
                      className="text-[10px] text-primary hover:underline font-semibold"
                    >
                      Mark all read
                    </button>
                  </div>

                  <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className={cn(
                          'p-2.5 rounded-md border text-xs space-y-1 transition',
                          n.unread
                            ? 'bg-primary/5 border-primary/30'
                            : 'bg-secondary/40 border-border/60 text-muted-foreground'
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-foreground">{n.title}</span>
                          <span className="text-[10px] text-muted-foreground">{n.time}</span>
                        </div>
                        <p className="text-[11px] leading-relaxed">{n.message}</p>
                      </div>
                    ))}
                    {notifications.length === 0 && (
                      <div className="p-4 text-center text-xs text-muted-foreground">
                        No notifications yet.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {currentUser.role === 'SPECTATOR' ? (
              <div className="hidden sm:flex items-center gap-2">
                <span className="text-[11px] px-2.5 py-1 rounded-md bg-secondary/70 border border-border text-muted-foreground font-semibold flex items-center gap-1">
                  <UserCircle2 className="w-3.5 h-3.5 text-primary" /> Guest
                </span>
                <button
                  onClick={() => {
                    setAuthModalMode('login');
                    setIsAuthModalOpen(true);
                  }}
                  className="inline-flex items-center justify-center rounded-md border border-input bg-background px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-secondary"
                >
                  Player Sign In
                </button>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-2.5">
                <div className="text-xs font-semibold">
                  <span className="text-foreground">{currentUser.name}</span>{' '}
                  <span className="font-display text-primary text-sm ml-1">{currentUser.eloRating}</span>
                </div>
                <button
                  onClick={handleSignOut}
                  className="inline-flex items-center justify-center rounded-md border border-input bg-background px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-secondary"
                >
                  Sign out
                </button>
              </div>
            )}

            <Link
              href="/admin"
              className="inline-flex items-center gap-1 rounded-md bg-primary/15 border border-primary/30 px-2.5 py-1.5 text-xs font-bold text-primary hover:bg-primary/25 transition"
              title="Open Admin Control Room"
            >
              <Shield className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Admin</span>
            </Link>

            <button
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="md:hidden p-1.5 text-muted-foreground hover:text-foreground"
              aria-label="Menu"
            >
              {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile dropdown */}
        {isMobileMenuOpen && (
          <nav className="flex flex-col gap-3 border-t border-border px-4 py-4 md:hidden bg-background">
            <button
              onClick={() => {
                setCurrentView('home');
                setIsMobileMenuOpen(false);
              }}
              className="text-left text-sm font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground"
            >
              Home
            </button>
            {currentUser.role === 'PLAYER' && (
              <button
                onClick={() => {
                  setCurrentView('player-dashboard');
                  setIsMobileMenuOpen(false);
                }}
                className="text-left text-sm font-semibold uppercase tracking-wide text-primary"
              >
                My Space
              </button>
            )}
            <button
              onClick={() => {
                setCurrentView('tournaments');
                setIsMobileMenuOpen(false);
              }}
              className="text-left text-sm font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground"
            >
              Leagues &amp; Cups
            </button>
            <button
              onClick={() => {
                setCurrentView('leaderboard');
                setIsMobileMenuOpen(false);
              }}
              className="text-left text-sm font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground"
            >
              Rankings
            </button>
            <button
              onClick={() => {
                setCurrentView('hall-of-fame');
                setIsMobileMenuOpen(false);
              }}
              className="text-left text-sm font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground"
            >
              Hall of Fame
            </button>
            <button
              onClick={() => {
                setCurrentView('head-to-head');
                setIsMobileMenuOpen(false);
              }}
              className="text-left text-sm font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground"
            >
              Head-to-head
            </button>

            <div className="pt-3 border-t border-border flex items-center justify-between gap-2">
              {currentUser.role === 'SPECTATOR' ? (
                <button
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    setAuthModalMode('login');
                    setIsAuthModalOpen(true);
                  }}
                  className="w-full text-center py-2 rounded-md border border-input bg-background text-xs font-semibold"
                >
                  Player Sign In (Optional)
                </button>
              ) : (
                <>
                  <div className="text-xs">
                    <span className="font-semibold text-foreground">{currentUser.name}</span>
                    <span className="ml-2 font-display text-primary">{currentUser.eloRating} ELO</span>
                  </div>
                  <button
                    onClick={handleSignOut}
                    className="px-3 py-1 text-xs rounded-md border border-input text-muted-foreground hover:text-foreground"
                  >
                    Sign out
                  </button>
                </>
              )}
            </div>
          </nav>
        )}
      </header>

      {/* VIEW: PLAYER DASHBOARD (Optional) */}
      {currentView === 'player-dashboard' && currentUser.role === 'PLAYER' && (
        <div className="mx-auto max-w-7xl px-4 py-8 flex-1 w-full flex flex-col md:flex-row gap-8">
          <aside className="w-full md:w-64 shrink-0 space-y-6">
            <div className="rounded-lg border border-border bg-card p-4 space-y-4">
              <div className="flex items-center gap-3 pb-3 border-b border-border">
                <div className="w-10 h-10 rounded-md bg-primary/20 text-primary grid place-items-center font-display text-lg">
                  {currentUser.name.charAt(0)}
                </div>
                <div className="overflow-hidden">
                  <div className="font-semibold text-sm truncate">{currentUser.name}</div>
                  <div className="text-[11px] text-muted-foreground">@{currentUser.username}</div>
                </div>
              </div>

              <nav className="space-y-1">
                <button
                  onClick={() => setPlayerSidebarTab('overview')}
                  className={cn(
                    'w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-semibold uppercase tracking-wider transition-colors',
                    playerSidebarTab === 'overview'
                      ? 'bg-primary text-primary-foreground font-bold'
                      : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                  )}
                >
                  <span className="flex items-center gap-2">
                    <LayoutDashboard className="w-4 h-4" /> Overview
                  </span>
                </button>

                <button
                  onClick={() => setPlayerSidebarTab('fixtures')}
                  className={cn(
                    'w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-semibold uppercase tracking-wider transition-colors',
                    playerSidebarTab === 'fixtures'
                      ? 'bg-primary text-primary-foreground font-bold'
                      : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                  )}
                >
                  <span className="flex items-center gap-2">
                    <Calendar className="w-4 h-4" /> My Fixtures
                  </span>
                  {myUpcomingMatches.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-primary/20 text-primary">
                      {myUpcomingMatches.length}
                    </span>
                  )}
                </button>

                <button
                  onClick={() => setPlayerSidebarTab('results')}
                  className={cn(
                    'w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-semibold uppercase tracking-wider transition-colors',
                    playerSidebarTab === 'results'
                      ? 'bg-primary text-primary-foreground font-bold'
                      : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                  )}
                >
                  <span className="flex items-center gap-2">
                    <History className="w-4 h-4" /> Match History
                  </span>
                  <span className="text-[10px] opacity-70">{myCompletedMatches.length}</span>
                </button>

                <button
                  onClick={() => setPlayerSidebarTab('profile')}
                  className={cn(
                    'w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-semibold uppercase tracking-wider transition-colors',
                    playerSidebarTab === 'profile'
                      ? 'bg-primary text-primary-foreground font-bold'
                      : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                  )}
                >
                  <span className="flex items-center gap-2">
                    <Award className="w-4 h-4" /> Player Card
                  </span>
                </button>
              </nav>

              <div className="pt-3 border-t border-border space-y-2 text-xs">
                <div className="flex justify-between items-center py-1">
                  <span className="text-muted-foreground font-medium">Favorite Team:</span>
                  <span className="font-bold text-foreground">
                    {currentUser.favoriteTeam ||
                      (myMatches[0]?.homeParticipant.userId === currentUser.id
                        ? myMatches[0]?.homeParticipant.teamName
                        : myMatches[0]?.awayParticipant.teamName) ||
                      'Unassigned'}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1">
                  <span className="text-muted-foreground font-medium">ELO Rating:</span>
                  <span className="font-display text-base text-primary">{currentUser.eloRating}</span>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card p-4 space-y-2 text-xs">
              <div className="font-bold uppercase tracking-wider text-muted-foreground mb-2">Explore</div>
              <button
                onClick={() => setCurrentView('tournaments')}
                className="w-full text-left text-muted-foreground hover:text-primary transition py-1 flex items-center justify-between"
              >
                <span>Leagues &amp; Cups</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setCurrentView('leaderboard')}
                className="w-full text-left text-muted-foreground hover:text-primary transition py-1 flex items-center justify-between"
              >
                <span>Arena Rankings</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setCurrentView('head-to-head')}
                className="w-full text-left text-muted-foreground hover:text-primary transition py-1 flex items-center justify-between"
              >
                <span>Head-to-head</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </aside>

          <main className="flex-1 w-full min-w-0 space-y-8">
            <div className="border-b border-border pb-6">
              <div className="text-xs font-bold uppercase tracking-[0.2em] text-primary">
                Player Space · {playerSidebarTab.toUpperCase()}
              </div>
              <h1 className="font-display text-4xl md:text-5xl tracking-wide mt-1">
                {playerSidebarTab === 'overview' && 'My Player Dashboard'}
                {playerSidebarTab === 'fixtures' && 'My Upcoming Fixtures'}
                {playerSidebarTab === 'results' && 'My Results History'}
                {playerSidebarTab === 'profile' && 'Player Statistics & Card'}
              </h1>
            </div>

            {playerSidebarTab === 'overview' && (
              <div className="space-y-8">
                {currentUser.stats && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: 'Matches', value: currentUser.stats.matchesPlayed },
                      {
                        label: 'W / D / L',
                        value: `${currentUser.stats.wins} / ${currentUser.stats.draws} / ${currentUser.stats.losses}`,
                      },
                      { label: 'Goals Scored', value: currentUser.stats.goalsScored },
                      {
                        label: 'Win Rate',
                        value:
                          currentUser.stats.matchesPlayed > 0
                            ? `${Math.round((currentUser.stats.wins / currentUser.stats.matchesPlayed) * 100)}%`
                            : '0%',
                      },
                    ].map(({ label, value }) => (
                      <div key={label} className="rounded-md border border-border bg-card p-4 space-y-1">
                        <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{label}</div>
                        <div className="font-display text-2xl text-primary">{value}</div>
                      </div>
                    ))}
                  </div>
                )}

                <section className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-2xl tracking-wide flex items-center gap-2">
                      <Swords className="h-5 w-5 text-primary" />
                      Next Fixtures
                    </h2>
                    <button
                      onClick={() => setPlayerSidebarTab('fixtures')}
                      className="text-xs text-primary font-bold hover:underline"
                    >
                      View all ({myUpcomingMatches.length}) →
                    </button>
                  </div>

                  <div className="space-y-3">
                    {myUpcomingMatches.slice(0, 4).map((m) => (
                      <div
                        key={m.id}
                        onClick={() => setActiveMatchModal(m)}
                        className="cursor-pointer grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-md border border-border bg-card px-4 py-3.5 transition hover:border-primary/50"
                      >
                        <div className="truncate text-right">
                          <div className="font-semibold text-sm">{m.homeParticipant.userName}</div>
                          <div className="text-xs text-muted-foreground">{m.homeParticipant.teamName}</div>
                        </div>

                        <div className="flex flex-col items-center gap-1">
                          <div className="font-display min-w-16 rounded bg-secondary px-3 py-1 text-center text-lg text-primary">
                            vs
                          </div>
                          <StatusBadge status={m.status} />
                        </div>

                        <div className="truncate">
                          <div className="font-semibold text-sm">{m.awayParticipant.userName}</div>
                          <div className="text-xs text-muted-foreground">{m.awayParticipant.teamName}</div>
                        </div>
                      </div>
                    ))}
                    {myUpcomingMatches.length === 0 && (
                      <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
                        No upcoming fixtures right now.
                      </p>
                    )}
                  </div>
                </section>
              </div>
            )}

            {playerSidebarTab === 'fixtures' && (
              <div className="space-y-3">
                {myUpcomingMatches.length > 0 ? (
                  myUpcomingMatches.map((m) => (
                    <div
                      key={m.id}
                      onClick={() => setActiveMatchModal(m)}
                      className="cursor-pointer grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-md border border-border bg-card px-4 py-3.5 transition hover:border-primary/50"
                    >
                      <div className="truncate text-right">
                        <div className="font-semibold text-sm">{m.homeParticipant.userName}</div>
                        <div className="text-xs text-muted-foreground">{m.homeParticipant.teamName}</div>
                      </div>
                      <div className="flex flex-col items-center gap-1">
                        <div className="font-display min-w-16 rounded bg-secondary px-3 py-1 text-center text-lg text-primary">
                          vs
                        </div>
                        <StatusBadge status={m.status} />
                      </div>
                      <div className="truncate">
                        <div className="font-semibold text-sm">{m.awayParticipant.userName}</div>
                        <div className="text-xs text-muted-foreground">{m.awayParticipant.teamName}</div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="rounded-md border border-dashed border-border p-12 text-center text-muted-foreground text-sm">
                    No upcoming fixtures scheduled.
                  </div>
                )}
              </div>
            )}

            {playerSidebarTab === 'results' && (
              <div className="space-y-3">
                {myCompletedMatches.length > 0 ? (
                  myCompletedMatches.map((m) => (
                    <div
                      key={m.id}
                      onClick={() => setActiveMatchModal(m)}
                      className="cursor-pointer grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-md border border-border bg-card px-4 py-3 transition hover:border-primary/50"
                    >
                      <div className="truncate text-right">
                        <div className="font-semibold text-sm">{m.homeParticipant.userName}</div>
                        <div className="text-xs text-muted-foreground">{m.homeParticipant.teamName}</div>
                      </div>
                      <div className="flex flex-col items-center gap-1">
                        <div className="font-display min-w-16 rounded bg-secondary px-3 py-1 text-center text-lg text-primary">
                          {m.homeScore} – {m.awayScore}
                        </div>
                        <div className="text-[10px] text-muted-foreground">{m.stage}</div>
                      </div>
                      <div className="truncate">
                        <div className="font-semibold text-sm">{m.awayParticipant.userName}</div>
                        <div className="text-xs text-muted-foreground">{m.awayParticipant.teamName}</div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="rounded-md border border-dashed border-border p-12 text-center text-muted-foreground text-sm">
                    No completed matches yet.
                  </div>
                )}
              </div>
            )}

            {playerSidebarTab === 'profile' && (
              <div className="rounded-lg border border-border bg-card p-6 flex flex-col sm:flex-row items-center gap-6">
                <div className="w-20 h-20 rounded-lg bg-primary/20 border border-primary/30 text-primary grid place-items-center font-display text-4xl shadow-glow">
                  {currentUser.name.charAt(0)}
                </div>
                <div className="space-y-1 text-center sm:text-left flex-1">
                  <h2 className="font-display text-3xl">{currentUser.name}</h2>
                  <p className="text-sm text-muted-foreground">@{currentUser.username}</p>
                </div>
                <div className="text-center sm:text-right border-t sm:border-t-0 sm:border-l border-border pt-4 sm:pt-0 sm:pl-6">
                  <div className="text-xs uppercase font-bold tracking-wider text-muted-foreground">ELO Rating</div>
                  <div className="font-display text-4xl text-primary">{currentUser.eloRating}</div>
                </div>
              </div>
            )}
          </main>
        </div>
      )}

      {/* VIEW: HOME */}
      {currentView === 'home' && (
        <div className="flex-1">
          <section className="bg-pitch relative overflow-hidden border-b border-border">
            <div className="mx-auto max-w-7xl px-4 py-12 md:py-24 flex flex-col md:flex-row items-center md:items-start justify-between gap-8">
              <div className="flex-1 w-full">
                <div className="flex items-center justify-between gap-3 sm:gap-6">
                  <div className="flex-1 min-w-0">
                    <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-bold uppercase tracking-[0.2em] text-primary mb-2">
                      <img src="/footy-arena-logo.jpeg" alt="Footy Arena" className="h-4 w-4 rounded-full object-cover" />
                      <span>Football Gaming Arena</span>
                    </div>
                    <h1 className="font-display mt-2 sm:mt-4 max-w-4xl text-4xl sm:text-7xl md:text-8xl leading-[0.95]">
                      Every league.
                      <br />
                      Every cup.
                      <br />
                      <span className="text-primary">One champion.</span>
                    </h1>
                  </div>

                  <div className="md:hidden relative shrink-0 flex items-center justify-center w-28 h-32 sm:w-44 sm:h-48">
                    <div className="absolute inset-0 rounded-full bg-primary/15 blur-xl" />
                    <img
                      src="/UEFA-Champions-League-Trophy-Cup-44187.png"
                      alt="Champions Trophy"
                      className="relative z-10 max-h-32 sm:max-h-48 w-auto object-contain filter drop-shadow-[0_12px_24px_rgba(0,0,0,0.85)] animate-pulse"
                    />
                  </div>
                </div>

                <p className="mt-5 max-w-xl text-base sm:text-lg text-muted-foreground leading-relaxed">
                  Follow live football gaming leagues, knockout cups, matchday scoreboards, and player ELO rankings — open to every guest with no account required.
                </p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <button
                    onClick={() => setCurrentView('tournaments')}
                    className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-7 text-sm font-bold text-primary-foreground shadow-glow transition hover:bg-primary/90"
                  >
                    Browse Leagues &amp; Cups
                  </button>
                  <button
                    onClick={() => setCurrentView('leaderboard')}
                    className="inline-flex h-11 items-center justify-center rounded-md border border-input bg-background/50 px-7 text-sm font-semibold text-foreground transition hover:bg-accent/10 hover:border-accent"
                  >
                    See Rankings
                  </button>
                  {currentUser.role === 'SPECTATOR' && (
                    <button
                      onClick={() => {
                        setAuthModalMode('login');
                        setIsAuthModalOpen(true);
                      }}
                      className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-secondary/60 text-foreground px-6 text-sm font-semibold transition hover:bg-secondary"
                    >
                      Player Sign In (Optional)
                    </button>
                  )}
                </div>
              </div>

              <div className="hidden md:flex relative shrink-0 items-center justify-center w-72 h-72 lg:w-84 lg:h-84">
                <div className="absolute inset-0 rounded-full bg-primary/10 blur-3xl" />
                <img
                  src="/UEFA-Champions-League-Trophy-Cup-44187.png"
                  alt="Champions Trophy"
                  className="relative z-10 max-h-72 w-auto object-contain filter drop-shadow-[0_20px_30px_rgba(0,0,0,0.8)] animate-pulse"
                />
              </div>
            </div>
          </section>

          <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 lg:grid-cols-3">
            <div className="space-y-8 lg:col-span-2">
              {/* Matchday Centre */}
              <section>
                <h2 className="font-display mb-4 flex items-center gap-2 text-2xl uppercase tracking-wider">
                  <Swords className="h-5 w-5 text-primary" />
                  MATCHDAY CENTRE
                </h2>

                <div className="grid gap-6 md:grid-cols-2">
                  <div>
                    <div className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Latest results
                    </div>
                    <div className="space-y-2">
                      {completedMatches.length > 0 ? (
                        completedMatches.slice(0, 6).map((m) => (
                          <div
                            key={m.id}
                            onClick={() => setActiveMatchModal(m)}
                            className="cursor-pointer grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-md border border-border bg-card px-4 py-3 transition hover:border-primary/50"
                          >
                            <div className="truncate text-right">
                              <div className="font-semibold text-sm">{m.homeParticipant.userName}</div>
                              <div className="text-xs text-muted-foreground">{m.homeParticipant.teamName}</div>
                            </div>

                            <div className="flex flex-col items-center gap-1">
                              <div className="font-display min-w-16 rounded bg-secondary px-3 py-1 text-center text-lg text-primary">
                                {m.homeScore} – {m.awayScore}
                              </div>
                              <StatusBadge status={m.status} />
                            </div>

                            <div className="truncate">
                              <div className="font-semibold text-sm">{m.awayParticipant.userName}</div>
                              <div className="text-xs text-muted-foreground">{m.awayParticipant.teamName}</div>
                            </div>
                          </div>
                        ))
                      ) : (
                        <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
                          No completed matches yet.
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Up next
                    </div>
                    <div className="space-y-2">
                      {upcomingMatches.length > 0 ? (
                        upcomingMatches.slice(0, 6).map((m) => (
                          <div
                            key={m.id}
                            onClick={() => setActiveMatchModal(m)}
                            className="cursor-pointer grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-md border border-border bg-card px-4 py-3 transition hover:border-primary/50"
                          >
                            <div className="truncate text-right">
                              <div className="font-semibold text-sm">{m.homeParticipant.userName}</div>
                              <div className="text-xs text-muted-foreground">{m.homeParticipant.teamName}</div>
                            </div>

                            <div className="flex flex-col items-center gap-1">
                              <div className="font-display min-w-16 rounded bg-secondary px-3 py-1 text-center text-lg">
                                vs
                              </div>
                              <StatusBadge status={m.status} />
                            </div>

                            <div className="truncate">
                              <div className="font-semibold text-sm">{m.awayParticipant.userName}</div>
                              <div className="text-xs text-muted-foreground">{m.awayParticipant.teamName}</div>
                            </div>
                          </div>
                        ))
                      ) : (
                        <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
                          No upcoming fixtures scheduled.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </section>

              {/* Active Competitions (Leagues & Tournaments) */}
              <section>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-display text-2xl uppercase tracking-wider">
                    ACTIVE LEAGUES &amp; TOURNAMENTS
                  </h2>
                  <button
                    onClick={() => setCurrentView('tournaments')}
                    className="text-xs font-bold text-primary hover:underline uppercase tracking-wider"
                  >
                    View all →
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {tournaments.map((t) => {
                    const isLeague = isLeagueFormat(t.format, t.rules);
                    return (
                      <div
                        key={t.id}
                        onClick={() => openCompetitionCenter(t)}
                        className="cursor-pointer rounded-md border border-border bg-card p-5 hover:border-primary/50 transition group"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-primary">
                              {isLeague ? <Layers className="w-3 h-3" /> : <Trophy className="w-3 h-3" />}
                              {isLeague ? 'League' : 'Tournament'}
                            </span>
                            <div className="font-display text-xl group-hover:text-primary transition-colors">
                              {t.title}
                            </div>
                          </div>
                          <StatusBadge status={t.status} />
                        </div>
                        <div className="mt-1 text-sm text-muted-foreground">
                          {FORMAT_LABELS[t.format] || t.format.replace(/_/g, ' ')}
                        </div>
                        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs uppercase tracking-wider text-muted-foreground">
                          <span>
                            {t.approvedParticipantsCount ?? t.currentParticipantsCount ?? t.participantsCount ?? 0} /{' '}
                            {t.maxParticipants} players
                          </span>
                          <span>{t.prizePool ? `Prize: ${t.prizePool}` : 'Champion Trophy'}</span>
                        </div>
                      </div>
                    );
                  })}
                  {tournaments.length === 0 && (
                    <div className="col-span-2 rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                      No competitions created yet. An Admin can create a League or Tournament and add players from the Admin panel.
                    </div>
                  )}
                </div>
              </section>
            </div>

            {/* Right Sidebar */}
            <aside className="space-y-8">
              <div className="relative overflow-hidden rounded-md border border-accent/40 bg-accent/10 p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-accent">
                    <img src="/Kings-League-Golden-Crown-7845498.png" alt="Golden Crown" className="h-5 w-auto" />
                    {completedTournament ? 'Latest Champion' : 'Featured Competition'}
                  </div>
                  <img src="/Ballon-dOr-Trophy-78415.png" alt="Golden Ball" className="h-7 w-auto drop-shadow" />
                </div>
                <div className="font-display mt-2 text-2xl sm:text-3xl tracking-wide">
                  {completedTournament
                    ? completedTournament.title
                    : activeTournament?.title || 'FOOTY ARENA'}
                </div>
                <div className="text-sm text-muted-foreground">
                  {completedTournament
                    ? 'Season completed — see Hall of Fame'
                    : activeTournament
                    ? `${activeTournament.approvedParticipantsCount ?? activeTournament.participantsCount ?? 0} players competing`
                    : 'Leagues and cups will appear here once created.'}
                </div>
              </div>

              <div className="rounded-md border border-border bg-card p-5">
                <div className="font-display mb-3 text-xl uppercase tracking-wider flex items-center justify-between">
                  <span>TOP PLAYERS</span>
                  <button
                    onClick={() => setCurrentView('leaderboard')}
                    className="text-xs font-sans font-semibold text-primary hover:underline"
                  >
                    Full table
                  </button>
                </div>
                {usersList.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-4">
                    No players added yet.
                  </p>
                ) : (
                  <ol className="space-y-2.5">
                    {usersList.slice(0, 5).map((user, idx) => (
                      <li key={user.id} className="flex items-center justify-between text-sm">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-bold text-muted-foreground w-4 text-right">{idx + 1}</span>
                          <button
                            type="button"
                            onClick={() => setSelectedPlayerProfile(user)}
                            className="font-semibold hover:text-primary transition-colors truncate text-left"
                          >
                            {user.name}
                          </button>
                        </div>
                        <span className="font-display text-primary text-base shrink-0">{user.eloRating}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              <div className="rounded-md border border-border bg-card p-5">
                <div className="font-display mb-3 flex items-center justify-between text-xl uppercase tracking-wider">
                  <span className="flex items-center gap-2">
                    <Megaphone className="h-4 w-4 text-primary" /> ANNOUNCEMENTS
                  </span>
                </div>
                <div className="space-y-4">
                  {announcements.length > 0 ? (
                    announcements.map((a) => (
                      <div key={a.id} className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <div className="font-semibold text-sm text-foreground">{a.title}</div>
                          {a.badge && (
                            <span className="text-[10px] bg-secondary px-1.5 py-0.2 rounded text-primary font-bold">
                              {a.badge}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground leading-relaxed">{a.content}</p>
                        <div className="text-[10px] text-muted-foreground pt-0.5">
                          {a.createdAt
                            ? new Date(a.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
                            : 'Recent'}
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-muted-foreground">No announcements published yet.</p>
                  )}
                </div>
              </div>
            </aside>
          </div>
        </div>
      )}

      {/* VIEW: LEAGUES & TOURNAMENTS */}
      {currentView === 'tournaments' && (
        <div className="mx-auto max-w-7xl px-4 py-12 flex-1 w-full space-y-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.2em] text-primary">
                Competitions
              </div>
              <h1 className="font-display text-4xl md:text-5xl tracking-wide">
                Leagues &amp; Tournaments
              </h1>
            </div>

            <div className="flex rounded-lg bg-secondary p-1 border border-border text-xs font-bold">
              <button
                onClick={() => setCompetitionFilter('ALL')}
                className={cn(
                  'px-3.5 py-1.5 rounded-md transition',
                  competitionFilter === 'ALL'
                    ? 'bg-primary text-primary-foreground shadow'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                All ({tournaments.length})
              </button>
              <button
                onClick={() => setCompetitionFilter('LEAGUE')}
                className={cn(
                  'px-3.5 py-1.5 rounded-md transition',
                  competitionFilter === 'LEAGUE'
                    ? 'bg-primary text-primary-foreground shadow'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                Leagues ({tournaments.filter((t) => isLeagueFormat(t.format, t.rules)).length})
              </button>
              <button
                onClick={() => setCompetitionFilter('TOURNAMENT')}
                className={cn(
                  'px-3.5 py-1.5 rounded-md transition',
                  competitionFilter === 'TOURNAMENT'
                    ? 'bg-primary text-primary-foreground shadow'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                Tournaments ({tournaments.filter((t) => !isLeagueFormat(t.format, t.rules)).length})
              </button>
            </div>
          </div>

          {filteredCompetitions.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-12 text-center space-y-3">
              <Trophy className="w-10 h-10 text-muted-foreground mx-auto opacity-40" />
              <h3 className="font-display text-2xl">No Competitions Found</h3>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                No competitions match this filter yet. Check back soon or create one in the Admin panel.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredCompetitions.map((t) => {
                const isLeague = isLeagueFormat(t.format, t.rules);
                const isSelected = selectedCompetition?.id === t.id;
                return (
                  <div
                    key={t.id}
                    onClick={() => openCompetitionCenter(t)}
                    className={cn(
                      'cursor-pointer rounded-md border bg-card p-5 transition space-y-3 relative overflow-hidden',
                      isSelected ? 'border-primary shadow-glow' : 'border-border hover:border-primary/50'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={t.bannerUrl || '/UEFA-Champions-League-Trophy-Cup-44187.png'}
                          alt="Trophy"
                          className="h-8 w-8 shrink-0 object-contain drop-shadow"
                        />
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-primary flex items-center gap-1">
                            {isLeague ? <Layers className="w-3 h-3" /> : <Trophy className="w-3 h-3" />}
                            {isLeague ? 'League' : 'Tournament'}
                          </div>
                          <div className="font-display text-xl tracking-wide truncate">{t.title}</div>
                        </div>
                      </div>
                      <StatusBadge status={t.status} />
                    </div>

                    <div className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                      {t.description || FORMAT_LABELS[t.format] || t.format}
                    </div>

                    <div className="pt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs uppercase tracking-wider text-muted-foreground border-t border-border/60">
                      <span>{FORMAT_LABELS[t.format] || t.format}</span>
                      <span>
                        {t.approvedParticipantsCount ?? t.currentParticipantsCount ?? 0} / {t.maxParticipants} players
                      </span>
                    </div>

                    <div className="pt-1 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDetailModalTournament(t);
                        }}
                        className="text-xs text-primary font-bold hover:underline py-1"
                      >
                        Rules &amp; Info →
                      </button>

                      {t.status === 'REGISTRATION_OPEN' && currentUser.role === 'PLAYER' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRegisterModalTournament(t);
                          }}
                          className="py-1.5 px-3 rounded bg-primary text-primary-foreground font-bold text-xs uppercase tracking-wider hover:bg-primary/90 transition shadow"
                        >
                          Request Spot
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* LIVE COMPETITION VIEWER */}
          {selectedCompetition && (
            <section className="mt-10 pt-8 border-t border-border space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
                    {isLeagueFormat(selectedCompetition.format, selectedCompetition.rules) ? (
                      <>
                        <Layers className="w-3.5 h-3.5" /> League Standings &amp; Matchdays
                      </>
                    ) : (
                      <>
                        <Trophy className="w-3.5 h-3.5" /> Tournament Centre
                      </>
                    )}
                  </div>
                  <h2 className="font-display text-3xl tracking-wide">{selectedCompetition.title}</h2>
                  <p className="text-xs text-muted-foreground">
                    {selectedCompetition.description || FORMAT_LABELS[selectedCompetition.format] || selectedCompetition.format}
                  </p>
                </div>

                <div className="flex flex-wrap rounded-lg bg-secondary p-1 border border-border text-xs font-bold">
                  {(isLeagueFormat(selectedCompetition.format, selectedCompetition.rules) ||
                    selectedCompetition.format === 'GROUP_TO_KNOCKOUT') && (
                    <button
                      onClick={() => setCompetitionTab('standings')}
                      className={cn(
                        'px-4 py-1.5 rounded-md uppercase tracking-wider transition',
                        competitionTab === 'standings'
                          ? 'bg-primary text-primary-foreground shadow'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {isLeagueFormat(selectedCompetition.format, selectedCompetition.rules)
                        ? 'League Table'
                        : 'Group Standings'}
                    </button>
                  )}
                  <button
                    onClick={() => setCompetitionTab('fixtures')}
                    className={cn(
                      'px-4 py-1.5 rounded-md uppercase tracking-wider transition',
                      competitionTab === 'fixtures'
                        ? 'bg-primary text-primary-foreground shadow'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    Fixtures ({selectedCompetitionMatches.length})
                  </button>
                  {!isLeagueFormat(selectedCompetition.format, selectedCompetition.rules) && (
                    <button
                      onClick={() => setCompetitionTab('bracket')}
                      className={cn(
                        'px-4 py-1.5 rounded-md uppercase tracking-wider transition',
                        competitionTab === 'bracket'
                          ? 'bg-primary text-primary-foreground shadow'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      Bracket
                    </button>
                  )}
                  <button
                    onClick={() => setCompetitionTab('roster')}
                    className={cn(
                      'px-4 py-1.5 rounded-md uppercase tracking-wider transition',
                      competitionTab === 'roster'
                        ? 'bg-primary text-primary-foreground shadow'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    Players ({selectedRoster.length})
                  </button>
                </div>
              </div>

              {/* STANDINGS / LEAGUE TABLE */}
              {competitionTab === 'standings' && (
                <div className="space-y-8">
                  {standingsByGroup.length > 0 ? (
                    standingsByGroup.map(([groupLabel, rows]) => (
                      <div key={groupLabel} className="space-y-3">
                        <h3 className="font-display text-xl tracking-wide text-primary">{groupLabel}</h3>
                        <div className="overflow-x-auto rounded-md border border-border bg-card">
                          <table className="w-full text-left text-sm">
                            <thead className="bg-secondary/60 border-b border-border text-xs uppercase font-bold text-muted-foreground tracking-wider">
                              <tr>
                                <th className="py-3 px-4">#</th>
                                <th className="py-3 px-4">Player &amp; Club</th>
                                <th className="py-3 px-3 text-center">P</th>
                                <th className="py-3 px-3 text-center">W</th>
                                <th className="py-3 px-3 text-center">D</th>
                                <th className="py-3 px-3 text-center">L</th>
                                <th className="py-3 px-3 text-center">GF</th>
                                <th className="py-3 px-3 text-center">GA</th>
                                <th className="py-3 px-3 text-center">GD</th>
                                <th className="py-3 px-3 text-center">Form</th>
                                <th className="py-3 px-4 text-center font-bold text-primary">PTS</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {rows.map((s, idx) => (
                                <tr key={s.id} className="hover:bg-secondary/30 transition-colors">
                                  <td className="py-3 px-4 font-bold text-muted-foreground">{idx + 1}</td>
                                  <td className="py-3 px-4">
                                    <div className="font-semibold text-foreground">{s.participantName}</div>
                                    <div className="text-xs text-muted-foreground">{s.teamName}</div>
                                  </td>
                                  <td className="py-3 px-3 text-center text-muted-foreground">{s.played}</td>
                                  <td className="py-3 px-3 text-center text-muted-foreground">{s.won}</td>
                                  <td className="py-3 px-3 text-center text-muted-foreground">{s.drawn}</td>
                                  <td className="py-3 px-3 text-center text-muted-foreground">{s.lost}</td>
                                  <td className="py-3 px-3 text-center text-muted-foreground">{s.goalsFor}</td>
                                  <td className="py-3 px-3 text-center text-muted-foreground">{s.goalsAgainst}</td>
                                  <td className="py-3 px-3 text-center font-bold text-foreground">
                                    {s.goalDifference > 0 ? `+${s.goalDifference}` : s.goalDifference}
                                  </td>
                                  <td className="py-3 px-3">
                                    <div className="flex items-center justify-center gap-1">
                                      {(s.form || []).length > 0 ? (
                                        (s.form || []).map((f, fIdx) => (
                                          <span
                                            key={fIdx}
                                            className={cn(
                                              'w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center',
                                              f === 'W'
                                                ? 'bg-emerald-500/20 text-emerald-400'
                                                : f === 'D'
                                                ? 'bg-secondary text-muted-foreground'
                                                : 'bg-destructive/20 text-destructive'
                                            )}
                                          >
                                            {f}
                                          </span>
                                        ))
                                      ) : (
                                        <span className="text-xs text-muted-foreground">—</span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-3 px-4 text-center font-display text-lg text-primary">
                                    {s.points}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-md border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                      Standings will appear once the Admin adds players and generates fixtures.
                    </div>
                  )}
                </div>
              )}

              {/* FIXTURES & RESULTS */}
              {competitionTab === 'fixtures' && (
                <div className="space-y-3">
                  {selectedCompetitionMatches.length > 0 ? (
                    selectedCompetitionMatches.map((m) => (
                      <div
                        key={m.id}
                        onClick={() => setActiveMatchModal(m)}
                        className="cursor-pointer grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-md border border-border bg-card px-4 py-3.5 transition hover:border-primary/50"
                      >
                        <div className="truncate text-right">
                          <div className="font-semibold text-sm">{m.homeParticipant.userName}</div>
                          <div className="text-xs text-muted-foreground">{m.homeParticipant.teamName}</div>
                        </div>
                        <div className="flex flex-col items-center gap-1">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            {m.stage} {m.groupName ? `· ${m.groupName}` : ''}
                          </div>
                          <div className="font-display min-w-16 rounded bg-secondary px-3 py-1 text-center text-lg text-primary">
                            {m.status === 'COMPLETED' && m.homeScore !== null
                              ? `${m.homeScore} – ${m.awayScore}`
                              : 'vs'}
                          </div>
                          <StatusBadge status={m.status} />
                        </div>
                        <div className="truncate">
                          <div className="font-semibold text-sm">{m.awayParticipant.userName}</div>
                          <div className="text-xs text-muted-foreground">{m.awayParticipant.teamName}</div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-md border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                      No fixtures scheduled for this competition yet.
                    </div>
                  )}
                </div>
              )}

              {/* KNOCKOUT BRACKET */}
              {competitionTab === 'bracket' && (
                <div className="rounded-lg border border-border bg-card p-6 overflow-x-auto">
                  {(() => {
                    const koMatches = selectedCompetitionMatches.filter(
                      (m) => m.stage !== 'Group Stage'
                    );
                    if (koMatches.length === 0) {
                      return (
                        <div className="p-8 text-center text-sm text-muted-foreground">
                          Knockout bracket will appear once knockout fixtures are generated.
                        </div>
                      );
                    }

                    const stageOrder: string[] = [];
                    const byStage = new Map<string, Match[]>();
                    const sortedKo = [...koMatches].sort((a, b) => (a.round - b.round) || (a.id - b.id));
                    for (const m of sortedKo) {
                      if (!byStage.has(m.stage)) {
                        byStage.set(m.stage, []);
                        stageOrder.push(m.stage);
                      }
                      byStage.get(m.stage)!.push(m);
                    }

                    return (
                      <div
                        className="grid gap-6 min-w-[680px]"
                        style={{ gridTemplateColumns: `repeat(${Math.max(1, stageOrder.length)}, minmax(220px, 1fr))` }}
                      >
                        {stageOrder.map((stageName) => {
                          const stageMatches = byStage.get(stageName) || [];
                          const isFinalStage = stageName === 'Final';
                          return (
                            <div key={stageName} className="space-y-4">
                              <div
                                className={cn(
                                  'text-xs font-bold uppercase tracking-wider border-b border-border pb-2 flex items-center justify-between',
                                  isFinalStage ? 'text-accent' : 'text-muted-foreground'
                                )}
                              >
                                <span className="flex items-center gap-1.5">
                                  {isFinalStage ? (
                                    <img src="/Kings-League-Golden-Crown-7845498.png" alt="Crown" className="h-4 w-auto" />
                                  ) : (
                                    <Swords className="w-3.5 h-3.5 text-primary" />
                                  )}
                                  {stageName}
                                </span>
                                {isFinalStage && (
                                  <img src="/UEFA-Champions-League-Trophy-Cup-44187.png" alt="Cup" className="h-5 w-auto" />
                                )}
                              </div>

                              {isFinalStage && (
                                <div className="flex justify-center pt-2">
                                  <img
                                    src="/UEFA-Champions-League-Trophy-Cup-44187.png"
                                    alt="Trophy"
                                    className="h-16 w-auto object-contain filter drop-shadow"
                                  />
                                </div>
                              )}

                              <div className="space-y-4">
                                {stageMatches.map((m) => {
                                  const hWin =
                                    m.status === 'COMPLETED' &&
                                    (m.homeScore ?? -1) > (m.awayScore ?? -1);
                                  const aWin =
                                    m.status === 'COMPLETED' &&
                                    (m.awayScore ?? -1) > (m.homeScore ?? -1);
                                  return (
                                    <div
                                      key={m.id}
                                      onClick={() => setActiveMatchModal(m)}
                                      className={cn(
                                        'cursor-pointer rounded-md border p-3 transition space-y-2 shadow-sm',
                                        isFinalStage
                                          ? 'border-accent/40 bg-accent/5 hover:border-accent shadow-glow'
                                          : 'border-border bg-secondary/40 hover:border-primary/50'
                                      )}
                                    >
                                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                                        <span>
                                          {isFinalStage ? 'Grand Final' : `Tie #${m.matchNumber ?? m.id}`}
                                        </span>
                                        <StatusBadge status={m.status} />
                                      </div>
                                      <div className="space-y-1 text-xs">
                                        <div
                                          className={cn(
                                            'flex items-center justify-between px-2 py-1 rounded bg-card',
                                            hWin && 'ring-1 ring-primary font-bold text-foreground'
                                          )}
                                        >
                                          <span className="truncate">
                                            {m.homeParticipant.userName} ({m.homeParticipant.teamName})
                                          </span>
                                          <span className="font-display text-sm text-primary ml-2">
                                            {m.homeScore ?? '-'}
                                          </span>
                                        </div>
                                        <div
                                          className={cn(
                                            'flex items-center justify-between px-2 py-1 rounded bg-card',
                                            aWin && 'ring-1 ring-primary font-bold text-foreground'
                                          )}
                                        >
                                          <span className="truncate">
                                            {m.awayParticipant.userName} ({m.awayParticipant.teamName})
                                          </span>
                                          <span className="font-display text-sm text-primary ml-2">
                                            {m.awayScore ?? '-'}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* ROSTER TAB */}
              {competitionTab === 'roster' && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {selectedRoster.length > 0 ? (
                    selectedRoster.map((p: RosterParticipantItem, idx: number) => (
                      <div
                        key={p.id}
                        className="p-4 rounded-lg border border-border bg-card flex items-center justify-between"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-display text-lg text-muted-foreground w-5">{idx + 1}</span>
                          <div className="min-w-0">
                            <div className="font-semibold text-sm truncate flex items-center gap-1.5">
                              <span className="truncate">{p.userName}</span>
                              {p.status === 'WINNER' && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 font-bold uppercase">
                                  Champion
                                </span>
                              )}
                              {p.status === 'ELIMINATED' && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-secondary text-muted-foreground font-bold uppercase">
                                  Out
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-muted-foreground truncate">
                              {p.teamName || 'Unassigned'} {p.groupName ? `· ${p.groupName}` : ''}
                            </div>
                          </div>
                        </div>
                        <span className="font-display text-primary text-base shrink-0">
                          {p.user?.eloRating ?? 1200}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="col-span-full rounded-md border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                      No players added to this competition yet.
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* VIEW: RANKINGS */}
      {currentView === 'leaderboard' && (
        <div className="mx-auto max-w-7xl px-4 py-12 flex-1 w-full space-y-8">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-primary">
              All-Time ELO
            </div>
            <h1 className="font-display text-4xl md:text-5xl tracking-wide">Player Rankings</h1>
          </div>

          <div className="overflow-x-auto rounded-md border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="bg-secondary/60 border-b border-border text-xs uppercase font-bold text-muted-foreground tracking-wider">
                <tr>
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">Player</th>
                  <th className="py-3 px-4">Club / Tag</th>
                  <th className="py-3 px-3 text-center">Played</th>
                  <th className="py-3 px-3 text-center">W / D / L</th>
                  <th className="py-3 px-3 text-center">Win Rate</th>
                  <th className="py-3 px-4 text-center font-bold text-primary">ELO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {[...usersList]
                  .sort((a, b) => b.eloRating - a.eloRating)
                  .map((user, idx) => {
                    const rate =
                      user.stats && user.stats.matchesPlayed > 0
                        ? Math.round((user.stats.wins / user.stats.matchesPlayed) * 100)
                        : 0;

                    return (
                      <tr key={user.id} className="hover:bg-secondary/30 transition-colors">
                        <td className="py-3 px-4 font-bold text-muted-foreground">
                          {idx === 0 ? (
                            <span className="flex items-center gap-1 text-accent">
                              <img src="/Kings-League-Golden-Crown-7845498.png" alt="1st" className="h-4 w-auto inline" />
                              1
                            </span>
                          ) : (
                            idx + 1
                          )}
                        </td>
                        <td className="py-3 px-4 font-semibold text-foreground">
                          <button
                            type="button"
                            onClick={() => setSelectedPlayerProfile(user)}
                            className="text-left font-semibold hover:text-primary transition-colors flex items-center gap-1.5"
                          >
                            <span>{user.name}</span>
                            {idx === 0 && (
                              <img
                                src="/Ballon-dOr-Trophy-78415.png"
                                alt="MVP"
                                className="h-4 w-auto inline drop-shadow"
                                title="Top Ranked Player"
                              />
                            )}
                            {user.id === currentUser.id && (
                              <span className="text-[10px] bg-primary/20 text-primary px-1.5 py-0.5 rounded font-bold">
                                YOU
                              </span>
                            )}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {user.favoriteTeam || `@${user.username}`}
                        </td>
                        <td className="py-3 px-3 text-center text-muted-foreground">
                          {user.stats?.matchesPlayed ?? 0}
                        </td>
                        <td className="py-3 px-3 text-center text-muted-foreground">
                          {user.stats ? `${user.stats.wins} / ${user.stats.draws} / ${user.stats.losses}` : '0 / 0 / 0'}
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-foreground">{rate}%</td>
                        <td className="py-3 px-4 text-center font-display text-lg text-primary">
                          {user.eloRating}
                        </td>
                      </tr>
                    );
                  })}
                {usersList.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                      No players ranked yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW: HALL OF FAME */}
      {currentView === 'hall-of-fame' && (
        <div className="mx-auto max-w-7xl px-4 py-12 flex-1 w-full space-y-8">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-accent">
              Arena History
            </div>
            <h1 className="font-display text-4xl md:text-5xl tracking-wide">Hall of Fame</h1>
          </div>

          <section className="space-y-4">
            <h2 className="font-display text-2xl tracking-wide flex items-center gap-2">
              <img src="/Kings-League-Golden-Crown-7845498.png" alt="Crown" className="h-6 w-auto" />
              Competition Champions
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
              {tournaments
                .filter((t) => t.status === 'COMPLETED')
                .map((t, i) => (
                  <div
                    key={t.id}
                    className={cn(
                      'relative overflow-hidden rounded-md border p-6 space-y-2',
                      i === 0 ? 'border-accent/40 bg-accent/10 shadow-glow' : 'border-border bg-card'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <img
                        src={t.bannerUrl || '/CONCACAF-Gold-Cup-Trophy-77.png'}
                        alt="Trophy"
                        className="h-10 w-auto object-contain filter drop-shadow"
                      />
                      <img src="/Kings-League-Golden-Crown-7845498.png" alt="Crown" className="h-6 w-auto" />
                    </div>
                    <div
                      className={cn(
                        'text-xs uppercase font-bold tracking-wider pt-1',
                        i === 0 ? 'text-accent' : 'text-muted-foreground'
                      )}
                    >
                      {t.title}
                    </div>
                    <div className="font-display text-2xl text-foreground">
                      {isLeagueFormat(t.format, t.rules) ? 'League Champions' : 'Cup Champions'}
                    </div>
                    <p className="text-xs text-muted-foreground">{t.description?.split('.')[0]}</p>
                  </div>
                ))}

              {tournaments.filter((t) => t.status === 'COMPLETED').length === 0 && (
                <div className="relative overflow-hidden rounded-md border border-accent/40 bg-accent/10 shadow-glow p-6 space-y-2">
                  <div className="flex items-center justify-between">
                    <img
                      src="/CONCACAF-Gold-Cup-Trophy-77.png"
                      alt="Gold Cup"
                      className="h-10 w-auto object-contain filter drop-shadow"
                    />
                    <img src="/Kings-League-Golden-Crown-7845498.png" alt="Crown" className="h-6 w-auto" />
                  </div>
                  <div className="text-xs uppercase font-bold tracking-wider pt-1 text-accent">
                    Current Season
                  </div>
                  <div className="font-display text-2xl text-foreground">
                    {tournaments[0]?.title || 'FOOTY ARENA'}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Champions will be enshrined here once competitions conclude.
                  </p>
                </div>
              )}

              {usersList
                .filter((u) => (u.stats?.tournamentsWon ?? 0) > 0)
                .sort((a, b) => (b.stats?.tournamentsWon ?? 0) - (a.stats?.tournamentsWon ?? 0))
                .map((u) => (
                  <div key={u.id} className="relative overflow-hidden rounded-md border border-border bg-card p-6 space-y-2">
                    <div className="flex items-center justify-between">
                      <img
                        src="/Ballon-dOr-Trophy-78415.png"
                        alt="Ballon d'Or"
                        className="h-9 w-auto object-contain filter drop-shadow"
                      />
                      <span className="text-[10px] bg-secondary px-2 py-0.5 rounded font-bold text-primary">
                        Arena Elite
                      </span>
                    </div>
                    <div className="text-xs uppercase font-bold tracking-wider text-muted-foreground pt-1">
                      {u.stats?.tournamentsWon}× Champion
                    </div>
                    <div className="font-display text-2xl text-foreground">{u.name}</div>
                    <p className="text-xs text-muted-foreground">
                      {u.stats?.matchesPlayed} matches · {u.stats?.wins} wins · ELO {u.eloRating}
                    </p>
                  </div>
                ))}
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="font-display text-2xl tracking-wide">All-Time Top Scorers</h2>
            <div className="rounded-md border border-border bg-card overflow-hidden">
              <table className="w-full text-sm text-left">
                <thead className="bg-secondary/60 border-b border-border text-xs uppercase tracking-wider text-muted-foreground font-bold">
                  <tr>
                    <th className="py-3 px-4">#</th>
                    <th className="py-3 px-4">Player</th>
                    <th className="py-3 px-3 text-center">Goals</th>
                    <th className="py-3 px-3 text-center">Matches</th>
                    <th className="py-3 px-3 text-center">Goals/Match</th>
                    <th className="py-3 px-4 text-center">Titles</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {[...usersList]
                    .filter((u) => u.stats)
                    .sort((a, b) => (b.stats?.goalsScored ?? 0) - (a.stats?.goalsScored ?? 0))
                    .map((u, idx) => (
                      <tr key={u.id} className="hover:bg-secondary/30 transition-colors">
                        <td className="py-3 px-4 font-bold text-muted-foreground">{idx + 1}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground">{u.name}</div>
                          <div className="text-xs text-muted-foreground">@{u.username}</div>
                        </td>
                        <td className="py-3 px-3 text-center font-display text-lg text-primary">
                          {u.stats?.goalsScored ?? 0}
                        </td>
                        <td className="py-3 px-3 text-center text-muted-foreground">
                          {u.stats?.matchesPlayed ?? 0}
                        </td>
                        <td className="py-3 px-3 text-center text-muted-foreground">
                          {u.stats?.matchesPlayed
                            ? (u.stats.goalsScored / u.stats.matchesPlayed).toFixed(1)
                            : '0.0'}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {(u.stats?.tournamentsWon ?? 0) > 0 ? (
                            <span className="inline-flex items-center gap-1 text-accent font-bold">
                              <Crown className="w-3.5 h-3.5" />
                              {u.stats?.tournamentsWon}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* VIEW: HEAD TO HEAD */}
      {currentView === 'head-to-head' && (
        <div className="mx-auto max-w-7xl px-4 py-12 flex-1 w-full space-y-8">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-primary">Rivalries</div>
            <h1 className="font-display text-4xl md:text-5xl tracking-wide">Head-to-head</h1>
          </div>

          <div className="grid grid-cols-2 gap-4 max-w-2xl">
            <div className="space-y-1">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Player 1</label>
              <select
                value={h2hPlayer1Id}
                onChange={(e) => setH2hPlayer1Id(Number(e.target.value))}
                className="w-full rounded bg-secondary border border-border px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
              >
                {allPlayers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Player 2</label>
              <select
                value={h2hPlayer2Id}
                onChange={(e) => setH2hPlayer2Id(Number(e.target.value))}
                className="w-full rounded bg-secondary border border-border px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
              >
                {allPlayers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!h2hStats ? (
            <div className="rounded-md border border-dashed border-border p-8 text-center text-muted-foreground text-sm">
              Select two different players to compare their head-to-head record.
            </div>
          ) : (
            <div className="space-y-6">
              <div className="rounded-md border border-border bg-card p-6">
                <div className="grid grid-cols-3 items-center text-center gap-4">
                  <div>
                    <div className="font-display text-2xl">{h2hStats.p1.name}</div>
                    <div className="text-xs text-muted-foreground">@{h2hStats.p1.username}</div>
                    <div className="font-display text-5xl text-primary mt-2">{h2hStats.p1Wins}</div>
                    <div className="text-xs text-muted-foreground uppercase tracking-wider">Wins</div>
                  </div>
                  <div className="space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Head-to-Head</div>
                    <div className="font-display text-xl text-foreground">{h2hStats.draws} Draws</div>
                    <div className="text-xs text-muted-foreground">
                      Goals: {h2hStats.p1Goals} – {h2hStats.p2Goals}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {h2hStats.h2hMatches.length} matches played
                    </div>
                  </div>
                  <div>
                    <div className="font-display text-2xl">{h2hStats.p2.name}</div>
                    <div className="text-xs text-muted-foreground">@{h2hStats.p2.username}</div>
                    <div className="font-display text-5xl text-primary mt-2">{h2hStats.p2Wins}</div>
                    <div className="text-xs text-muted-foreground uppercase tracking-wider">Wins</div>
                  </div>
                </div>

                {h2hStats.h2hMatches.length > 0 && (
                  <div className="mt-4">
                    <div className="flex rounded-full overflow-hidden h-2">
                      <div
                        className="bg-primary transition-all"
                        style={{ width: `${(h2hStats.p1Wins / h2hStats.h2hMatches.length) * 100}%` }}
                      />
                      <div
                        className="bg-secondary transition-all"
                        style={{ width: `${(h2hStats.draws / h2hStats.h2hMatches.length) * 100}%` }}
                      />
                      <div
                        className="bg-accent/60 transition-all"
                        style={{ width: `${(h2hStats.p2Wins / h2hStats.h2hMatches.length) * 100}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {h2hStats.h2hMatches.length > 0 ? (
                <section className="space-y-3">
                  <h2 className="font-display text-xl tracking-wide">Match History</h2>
                  {h2hStats.h2hMatches.map((m) => (
                    <div
                      key={m.id}
                      className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-md border border-border bg-card px-4 py-3"
                    >
                      <div className="truncate text-right">
                        <div className="font-semibold text-sm">{m.homeParticipant.userName}</div>
                        <div className="text-xs text-muted-foreground">{m.homeParticipant.teamName}</div>
                      </div>
                      <div className="flex flex-col items-center gap-1">
                        <div className="font-display min-w-16 rounded bg-secondary px-3 py-1 text-center text-lg text-primary">
                          {m.homeScore} – {m.awayScore}
                        </div>
                        <div className="text-[10px] text-muted-foreground">{m.stage}</div>
                      </div>
                      <div className="truncate">
                        <div className="font-semibold text-sm">{m.awayParticipant.userName}</div>
                        <div className="text-xs text-muted-foreground">{m.awayParticipant.teamName}</div>
                      </div>
                    </div>
                  ))}
                </section>
              ) : (
                <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  No completed matches between these two players yet.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Footer */}
      <footer className="py-8 text-center text-xs text-muted-foreground border-t border-border/40">
        FOOTY ARENA · Football Gaming Leagues, Tournaments &amp; Rankings.
      </footer>

      {/* MODAL: Match Result Viewer */}
      {activeMatchModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-lg w-full max-w-md p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="font-display text-xl tracking-wide">Match Details</h3>
                <p className="text-xs text-muted-foreground">
                  {activeMatchModal.tournamentTitle} · {activeMatchModal.stage}
                </p>
              </div>
              <button
                onClick={() => setActiveMatchModal(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-pitch rounded-md border border-border bg-card p-4 space-y-4">
              <div className="flex justify-center">
                <StatusBadge status={activeMatchModal.status} />
              </div>
              <div className="flex items-center justify-between text-center gap-2">
                <div className="flex-1">
                  <div className="font-semibold text-sm">{activeMatchModal.homeParticipant.userName}</div>
                  <div className="text-xs text-muted-foreground">{activeMatchModal.homeParticipant.teamName}</div>
                </div>
                <div className="font-display rounded bg-secondary px-4 py-2 text-2xl text-primary">
                  {activeMatchModal.homeScore !== null && activeMatchModal.homeScore !== undefined
                    ? `${activeMatchModal.homeScore} – ${activeMatchModal.awayScore}`
                    : 'vs'}
                </div>
                <div className="flex-1">
                  <div className="font-semibold text-sm">{activeMatchModal.awayParticipant.userName}</div>
                  <div className="text-xs text-muted-foreground">{activeMatchModal.awayParticipant.teamName}</div>
                </div>
              </div>
            </div>

            {activeMatchModal.status === 'COMPLETED' ? (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-1.5 text-xs">
                <div className="flex items-center gap-2 font-bold text-emerald-400 uppercase tracking-wider">
                  <CheckCircle2 className="w-4 h-4" /> Official Result Recorded
                </div>
                {activeMatchModal.notes && (
                  <div className="text-muted-foreground italic">
                    &quot;{activeMatchModal.notes.replace(/\s*\[PK_WINNER:\d+\]/g, '').trim() || 'Decided on penalties'}&quot;
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-border bg-secondary/40 p-4 space-y-1.5 text-xs text-muted-foreground">
                <div className="flex items-center gap-2 font-bold text-primary uppercase tracking-wider">
                  <Clock className="w-4 h-4" /> Scheduled Fixture
                </div>
                <p>The Arena Admin will record the official score once this match finishes.</p>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setActiveMatchModal(null)}
                className="px-5 py-2 rounded text-xs font-semibold border border-border hover:bg-secondary"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Optional Player Registration to Open Competition */}
      {registerModalTournament && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-lg w-full max-w-md p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="font-display text-xl tracking-wide">Join Competition</h3>
                <p className="text-xs text-muted-foreground">{registerModalTournament.title}</p>
              </div>
              <button
                onClick={() => setRegisterModalTournament(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {registrationSuccess ? (
              <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-6 text-center space-y-2">
                <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                <div className="font-display text-xl text-foreground">Request Sent!</div>
                <p className="text-xs text-muted-foreground">{registrationSuccess}</p>
              </div>
            ) : (
              <form onSubmit={handleRegisterTournament} className="space-y-4">
                <div className="rounded-md bg-secondary/50 border border-border p-3 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Player:</span>
                    <span className="font-semibold text-foreground">{currentUser.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">ELO:</span>
                    <span className="font-bold text-primary">{currentUser.eloRating}</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-muted-foreground">Select Your Team</label>
                  <select
                    value={selectedClub}
                    onChange={(e) => setSelectedClub(e.target.value)}
                    className="w-full text-xs rounded bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                  >
                    <optgroup label="── Top Club Teams ──">
                      {FC_TEAMS.clubs.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name} ({c.detail})
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="── Top National Teams ──">
                      {FC_TEAMS.nationalTeams.map((n) => (
                        <option key={n.name} value={n.name}>
                          {n.name} ({n.detail})
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setRegisterModalTournament(null)}
                    className="px-4 py-2 rounded text-xs font-semibold border border-border hover:bg-secondary"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded text-xs font-bold bg-primary text-primary-foreground shadow hover:bg-primary/90"
                  >
                    Submit Request
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Competition Detail View */}
      {detailModalTournament && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-card border border-border rounded-t-2xl sm:rounded-lg w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-5 animate-in fade-in slide-in-from-bottom sm:zoom-in-95">
            <div className="flex items-start justify-between border-b border-border pb-4 gap-2">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <StatusBadge status={detailModalTournament.status} />
                  <span className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">
                    {FORMAT_LABELS[detailModalTournament.format] || detailModalTournament.format}
                  </span>
                </div>
                <h3 className="font-display text-2xl sm:text-3xl tracking-wide">
                  {detailModalTournament.title}
                </h3>
                <p className="text-xs text-muted-foreground">{detailModalTournament.description}</p>
              </div>
              <button
                onClick={() => setDetailModalTournament(null)}
                className="p-1.5 rounded-full hover:bg-secondary text-muted-foreground hover:text-foreground shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-md bg-secondary/50 border border-border space-y-1">
                <span className="text-muted-foreground uppercase font-bold text-[10px]">Players</span>
                <div className="font-display text-lg text-foreground">
                  {detailModalTournament.approvedParticipantsCount ??
                    detailModalTournament.currentParticipantsCount ??
                    0}{' '}
                  / {detailModalTournament.maxParticipants}
                </div>
              </div>
              <div className="p-3 rounded-md bg-secondary/50 border border-border space-y-1">
                <span className="text-muted-foreground uppercase font-bold text-[10px]">Team Pick</span>
                <div className="font-bold text-foreground truncate">{detailModalTournament.teamSelectionRule}</div>
              </div>
              <div className="p-3 rounded-md bg-secondary/50 border border-border space-y-1">
                <span className="text-muted-foreground uppercase font-bold text-[10px]">Entry Fee</span>
                <div className="font-bold text-accent">{detailModalTournament.entryFee || 'Free'}</div>
              </div>
              <div className="p-3 rounded-md bg-secondary/50 border border-border space-y-1">
                <span className="text-muted-foreground uppercase font-bold text-[10px]">Prize</span>
                <div className="font-bold text-primary truncate">
                  {detailModalTournament.prizePool || 'Trophy'}
                </div>
              </div>
            </div>

            {(() => {
              const r = parseCompetitionRules(detailModalTournament.rules);
              return (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-primary" /> Match Settings
                  </h4>
                  <div className="rounded-md border border-border bg-secondary/30 p-3.5 text-xs text-foreground space-y-2 leading-relaxed">
                    <div>{r.customNotes || 'Standard competitive football rules apply.'}</div>
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/50 text-[11px] text-muted-foreground">
                      <div>Half-Length: <span className="font-semibold text-foreground">{r.halfDurationMinutes || 6} Mins</span></div>
                      <div>Legs: <span className="font-semibold text-foreground">{r.legs === 2 ? 'Home & Away' : 'Single Match'}</span></div>
                      <div>Difficulty: <span className="font-semibold text-foreground">{r.difficulty || 'LEGENDARY'}</span></div>
                      <div>Extra Time: <span className="font-semibold text-foreground">{r.extraTime || 'CLASSIC'}</span></div>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setDetailModalTournament(null)}
                className="px-4 py-2 rounded text-xs font-semibold border border-border hover:bg-secondary"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const t = detailModalTournament;
                  setDetailModalTournament(null);
                  openCompetitionCenter(t);
                }}
                className="px-5 py-2 rounded text-xs font-bold bg-primary text-primary-foreground shadow hover:bg-primary/90"
              >
                Open Table &amp; Fixtures →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Player Profile Card */}
      {selectedPlayerProfile && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-card border border-border rounded-t-2xl sm:rounded-lg w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-5 animate-in fade-in slide-in-from-bottom sm:zoom-in-95">
            <div className="flex items-start justify-between border-b border-border pb-4">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-xl bg-primary/20 border border-primary/30 text-primary grid place-items-center font-display text-3xl shadow-glow">
                  {selectedPlayerProfile.name.charAt(0)}
                </div>
                <div>
                  <h3 className="font-display text-2xl tracking-wide">{selectedPlayerProfile.name}</h3>
                  <p className="text-xs text-muted-foreground">@{selectedPlayerProfile.username}</p>
                  {selectedPlayerProfile.favoriteTeam && (
                    <div className="text-[11px] text-primary font-semibold pt-0.5">
                      {selectedPlayerProfile.favoriteTeam}
                    </div>
                  )}
                </div>
              </div>
              <button
                onClick={() => setSelectedPlayerProfile(null)}
                className="p-1.5 rounded-full hover:bg-secondary text-muted-foreground hover:text-foreground shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="p-3 rounded-lg border border-border bg-secondary/40 space-y-1">
                <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground">ELO Rating</span>
                <div className="font-display text-3xl text-primary">{selectedPlayerProfile.eloRating}</div>
              </div>
              <div className="p-3 rounded-lg border border-border bg-secondary/40 space-y-1">
                <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground">Arena Rank</span>
                <div className="font-display text-3xl text-foreground">
                  #{usersList.findIndex((u) => u.id === selectedPlayerProfile.id) + 1 || 1}
                </div>
              </div>
            </div>

            {selectedPlayerProfile.stats && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <BarChart2 className="w-3.5 h-3.5 text-primary" /> Career Record
                </h4>
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="p-2.5 rounded bg-secondary/30 border border-border">
                    <div className="text-muted-foreground text-[10px] font-bold uppercase">Matches</div>
                    <div className="font-display text-lg text-foreground">
                      {selectedPlayerProfile.stats.matchesPlayed}
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-secondary/30 border border-border">
                    <div className="text-muted-foreground text-[10px] font-bold uppercase">W - D - L</div>
                    <div className="font-display text-lg text-primary">
                      {selectedPlayerProfile.stats.wins}-{selectedPlayerProfile.stats.draws}-
                      {selectedPlayerProfile.stats.losses}
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-secondary/30 border border-border">
                    <div className="text-muted-foreground text-[10px] font-bold uppercase">Win Rate</div>
                    <div className="font-display text-lg text-foreground">
                      {selectedPlayerProfile.stats.matchesPlayed > 0
                        ? Math.round(
                            (selectedPlayerProfile.stats.wins / selectedPlayerProfile.stats.matchesPlayed) * 100
                          )
                        : 0}
                      %
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-border gap-2">
              <button
                type="button"
                onClick={() => {
                  const other = allPlayers.find((u) => u.id !== selectedPlayerProfile.id);
                  setH2hPlayer1Id(selectedPlayerProfile.id);
                  if (other) setH2hPlayer2Id(other.id);
                  setSelectedPlayerProfile(null);
                  setCurrentView('head-to-head');
                }}
                className="w-full py-2 px-3 rounded bg-secondary hover:bg-secondary/80 border border-border text-xs font-bold text-foreground transition flex items-center justify-center gap-1.5"
              >
                <Swords className="w-3.5 h-3.5 text-primary" /> Compare Head-to-Head
              </button>
              <button
                type="button"
                onClick={() => setSelectedPlayerProfile(null)}
                className="py-2 px-4 rounded text-xs font-semibold border border-border hover:bg-secondary"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Optional Player Auth Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        initialMode={authModalMode}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}
