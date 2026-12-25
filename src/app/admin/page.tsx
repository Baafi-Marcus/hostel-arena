'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Shield,
  KeyRound,
  Lock,
  Eye,
  EyeOff,
  Trophy,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  LayoutDashboard,
  Clock,
  AlertTriangle,
  UserPlus,
  PlusCircle,
  Layers,
  Users,
  X,
} from 'lucide-react';
import { TournamentCreateModal } from '@/components/TournamentCreateModal';
import { TournamentEditModal } from '@/components/TournamentEditModal';
import { ApplicantReviewQueue } from '@/components/ApplicantReviewQueue';
import { TournamentManagerTab } from '@/components/TournamentManagerTab';
import { MatchesManagerTab } from '@/components/MatchesManagerTab';
import { PlayersManagerTab } from '@/components/PlayersManagerTab';
import { isLeagueFormat } from '@/lib/tournament-engine';
import { Match, Tournament, User } from '@/types';
import { cn } from '@/lib/utils';

interface AdminSessionUser {
  id: number;
  name: string;
  username: string;
  role: string;
}

export default function AdminPage() {
  const [adminUser, setAdminUser] = useState<AdminSessionUser | null>(null);
  const [isSetup, setIsSetup] = useState<boolean | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(true);

  const [adminCode, setAdminCode] = useState('');
  const [confirmCode, setConfirmCode] = useState('');
  const [adminName, setAdminName] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [sidebarTab, setSidebarTab] = useState<
    'overview' | 'disputes' | 'pending' | 'approvals' | 'tournaments' | 'fixtures' | 'players'
  >('overview');
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [usersList, setUsersList] = useState<User[]>([]);
  const [activeTournamentId, setActiveTournamentId] = useState<number>(1);
  const [editingTournament, setEditingTournament] = useState<Tournament | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createInitialType, setCreateInitialType] = useState<'TOURNAMENT' | 'LEAGUE'>('TOURNAMENT');

  const [scoreModalMatch, setScoreModalMatch] = useState<Match | null>(null);
  const [modalHomeScore, setModalHomeScore] = useState<number>(0);
  const [modalAwayScore, setModalAwayScore] = useState<number>(0);
  const [modalStatus, setModalStatus] = useState<string>('COMPLETED');
  const [modalNotes, setModalNotes] = useState<string>('');
  const [modalPkWinnerId, setModalPkWinnerId] = useState<number | ''>('');
  const [savingScore, setSavingScore] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/auth')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setIsSetup(Boolean(data.isSetup));
        if (data.admin) setAdminUser(data.admin);
      })
      .catch(() => {
        if (active) setErrorMsg('Failed to check administrative security status.');
      })
      .finally(() => {
        if (active) setCheckingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchAdminData = async () => {
    try {
      const [tRes, mRes, uRes] = await Promise.all([
        fetch('/api/tournaments').then((r) => r.json()),
        fetch('/api/matches').then((r) => r.json()),
        fetch('/api/users').then((r) => r.json()),
      ]);

      if (tRes.tournaments) {
        setTournaments(tRes.tournaments);
        if (tRes.tournaments.length > 0) {
          setActiveTournamentId((prev) =>
            tRes.tournaments.some((t: Tournament) => t.id === prev) ? prev : tRes.tournaments[0].id
          );
        }
      }
      if (mRes.matches) setMatches(mRes.matches);
      if (uRes.users) setUsersList(uRes.users);
    } catch (e) {
      console.error('Failed to load admin data:', e);
    }
  };

  useEffect(() => {
    if (!adminUser) return;
    let active = true;
    Promise.all([
      fetch('/api/tournaments').then((r) => r.json()),
      fetch('/api/matches').then((r) => r.json()),
      fetch('/api/users').then((r) => r.json()),
    ])
      .then(([tRes, mRes, uRes]) => {
        if (!active) return;
        if (tRes.tournaments) {
          setTournaments(tRes.tournaments);
          if (tRes.tournaments.length > 0) {
            setActiveTournamentId((prev) =>
              tRes.tournaments.some((t: Tournament) => t.id === prev) ? prev : tRes.tournaments[0].id
            );
          }
        }
        if (mRes.matches) setMatches(mRes.matches);
        if (uRes.users) setUsersList(uRes.users);
      })
      .catch((e) => console.error('Failed to load admin data:', e));
    return () => {
      active = false;
    };
  }, [adminUser]);

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (adminCode.length < 4) {
      setErrorMsg('Admin security code must be at least 4 characters/digits.');
      return;
    }
    if (adminCode !== confirmCode) {
      setErrorMsg('Security codes do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'setup',
          adminCode,
          adminName: adminName.trim() || 'Arena Director',
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to initialize admin security code.');

      setSuccessMsg('Master security code established. Entering Command Center...');
      setTimeout(() => {
        setAdminUser(data.admin);
        setIsSetup(true);
      }, 600);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to initialize');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'login',
          adminCode,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid admin code.');

      setSuccessMsg('Access granted. Unlocking Command Center...');
      setTimeout(() => {
        setAdminUser(data.admin);
      }, 400);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenScoreModal = (match: Match) => {
    if (!match) return;
    setScoreModalMatch(match);
    setModalHomeScore(match.homeScore !== null && match.homeScore !== undefined ? match.homeScore : 0);
    setModalAwayScore(match.awayScore !== null && match.awayScore !== undefined ? match.awayScore : 0);
    setModalStatus('COMPLETED');
    setModalNotes((match.notes ?? '').replace(/\s*\[PK_WINNER:\d+\]/g, '').trim());
    setModalPkWinnerId('');
  };

  const handleSaveScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scoreModalMatch) return;
    setSavingScore(true);
    try {
      const res = await fetch(`/api/matches/${scoreModalMatch.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          homeScore: Number(modalHomeScore),
          awayScore: Number(modalAwayScore),
          status: modalStatus,
          notes: modalNotes || null,
          penaltyWinnerParticipantId:
            Number(modalHomeScore) === Number(modalAwayScore) && modalPkWinnerId !== ''
              ? Number(modalPkWinnerId)
              : null,
        }),
      });
      if (res.ok) {
        setScoreModalMatch(null);
        await fetchAdminData();
      } else {
        const err = await res.json();
        alert(err.error || 'Failed to save score');
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Error recording score');
    } finally {
      setSavingScore(false);
    }
  };

  const handleLockSession = async () => {
    try {
      await fetch('/api/admin/auth', { method: 'DELETE' });
    } catch {
      // ignore network errors during lock
    }
    setAdminUser(null);
    setAdminCode('');
    setConfirmCode('');
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const pendingApplicantsCount = tournaments.reduce(
    (acc, t) => acc + (t.pendingParticipantsCount || 0),
    0
  );
  const leaguesCount = tournaments.filter((t) => isLeagueFormat(t.format, t.rules)).length;
  const disputedMatches = matches.filter((m) => m.status === 'DISPUTED');
  const pendingMatches = matches.filter(
    (m) => m.status === 'PENDING_VERIFICATION' || (m.status as string) === 'AWAITING_CONFIRMATION'
  );

  const scoreModalTournament = scoreModalMatch
    ? tournaments.find((t) => t.id === scoreModalMatch.tournamentId)
    : null;
  const isKnockoutDrawModal =
    Boolean(scoreModalMatch) &&
    Number(modalHomeScore) === Number(modalAwayScore) &&
    scoreModalMatch?.stage !== 'Group Stage' &&
    !isLeagueFormat(scoreModalTournament?.format, scoreModalTournament?.rules);

  if (checkingStatus) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 rounded-xl bg-primary/20 border border-primary/30 flex items-center justify-center text-primary animate-pulse mb-3">
          <Shield className="w-6 h-6" />
        </div>
        <div className="font-display text-lg tracking-wider uppercase text-foreground">
          Checking Security Status...
        </div>
      </div>
    );
  }

  if (!adminUser) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground mb-6 transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Return to FOOTY ARENA
        </Link>

        <div className="w-full max-w-md rounded-2xl bg-card border border-border p-6 sm:p-8 shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary via-accent to-primary" />

          <div className="text-center space-y-2 mb-6">
            <div className="w-14 h-14 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary mx-auto shadow-inner">
              <Shield className="w-7 h-7" />
            </div>
            <h1 className="font-display text-2xl tracking-wide uppercase">
              {isSetup ? 'Admin Security Gate' : 'Initialize First Admin'}
            </h1>
            <p className="text-xs text-muted-foreground max-w-xs mx-auto">
              {isSetup
                ? 'Enter your private arena director passcode to unlock the command center.'
                : 'Welcome! Create your master security code to manage tournaments, leagues, and players.'}
            </p>
          </div>

          {errorMsg && (
            <div className="mb-4 p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-4 p-3 rounded-lg bg-primary/10 border border-primary/30 text-primary text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {!isSetup ? (
            <form onSubmit={handleSetup} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Director Name</label>
                <input
                  type="text"
                  placeholder="Enter your name or official title"
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2.5 text-foreground focus:border-primary focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                  <KeyRound className="w-3.5 h-3.5 text-primary" /> Create Security Code / Passcode
                </label>
                <div className="relative">
                  <input
                    type={showCode ? 'text' : 'password'}
                    required
                    placeholder="Enter new admin code"
                    value={adminCode}
                    onChange={(e) => setAdminCode(e.target.value)}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2.5 pr-9 text-foreground focus:border-primary focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCode(!showCode)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Confirm Security Code</label>
                <input
                  type={showCode ? 'text' : 'password'}
                  required
                  placeholder="Re-enter security code to verify"
                  value={confirmCode}
                  onChange={(e) => setConfirmCode(e.target.value)}
                  className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2.5 text-foreground focus:border-primary focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider bg-primary text-primary-foreground hover:bg-primary/90 transition shadow flex items-center justify-center gap-2 cursor-pointer mt-2"
              >
                {loading ? 'Initializing Code...' : 'Establish Security Code & Enter'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5 text-primary" /> Admin Security Passcode
                </label>
                <div className="relative">
                  <input
                    type={showCode ? 'text' : 'password'}
                    required
                    autoFocus
                    placeholder="Enter master admin code"
                    value={adminCode}
                    onChange={(e) => setAdminCode(e.target.value)}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2.5 pr-9 text-foreground focus:border-primary focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCode(!showCode)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider bg-primary text-primary-foreground hover:bg-primary/90 transition shadow flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading ? 'Unlocking...' : 'Unlock Admin Command Center'}
              </button>
            </form>
          )}

          <div className="mt-6 pt-4 border-t border-border/80 text-center">
            <span className="text-[11px] text-muted-foreground">
              FOOTY ARENA &middot; Private Administrative Portal
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col text-foreground font-sans selection:bg-primary selection:text-primary-foreground">
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-black overflow-hidden border border-primary/40 flex items-center justify-center shrink-0">
              <img
                src="/footy-arena-logo.jpeg"
                alt="Footy Arena Logo"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <span className="font-display text-lg tracking-wider uppercase">
                FOOTY <span className="text-primary">ARENA</span>
              </span>
              <span className="ml-2 text-[10px] bg-primary/20 text-primary font-bold uppercase tracking-wider px-2 py-0.5 rounded">
                Admin Control Room
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="text-xs font-semibold text-muted-foreground hover:text-foreground transition hidden sm:inline"
            >
              Public Arena Site
            </Link>
            <button
              onClick={handleLockSession}
              className="px-3 py-1.5 rounded-md border border-input text-xs font-semibold hover:bg-secondary transition"
            >
              Lock &amp; Exit
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-8 flex-1 w-full flex flex-col md:flex-row gap-8">
        <aside className="w-full md:w-64 shrink-0 space-y-6">
          <div className="rounded-lg border border-border bg-card p-4 space-y-3">
            <div className="flex items-center gap-3 pb-3 border-b border-border">
              <div className="w-10 h-10 rounded-md bg-primary/20 text-primary grid place-items-center font-display text-lg">
                {adminUser.name.charAt(0)}
              </div>
              <div className="overflow-hidden">
                <div className="font-semibold text-sm truncate">{adminUser.name}</div>
                <div className="text-[11px] text-primary font-bold uppercase tracking-wider flex items-center gap-1">
                  <Shield className="w-3 h-3" /> System Admin
                </div>
              </div>
            </div>

            <nav className="space-y-1">
              <button
                onClick={() => setSidebarTab('overview')}
                className={cn(
                  'w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-semibold uppercase tracking-wider transition-colors',
                  sidebarTab === 'overview'
                    ? 'bg-primary text-primary-foreground font-bold'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                )}
              >
                <span className="flex items-center gap-2">
                  <LayoutDashboard className="w-4 h-4" /> Overview
                </span>
              </button>

              <button
                onClick={() => setSidebarTab('tournaments')}
                className={cn(
                  'w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-semibold uppercase tracking-wider transition-colors',
                  sidebarTab === 'tournaments'
                    ? 'bg-primary text-primary-foreground font-bold'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                )}
              >
                <span className="flex items-center gap-2">
                  <Trophy className="w-4 h-4" /> Cups &amp; Leagues
                </span>
                <span className="text-[10px] opacity-70">{tournaments.length}</span>
              </button>

              <button
                onClick={() => setSidebarTab('approvals')}
                className={cn(
                  'w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-semibold uppercase tracking-wider transition-colors',
                  sidebarTab === 'approvals'
                    ? 'bg-primary text-primary-foreground font-bold'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                )}
              >
                <span className="flex items-center gap-2">
                  <UserPlus className="w-4 h-4" /> Roster &amp; Draw
                </span>
                {pendingApplicantsCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-400 text-black">
                    {pendingApplicantsCount}
                  </span>
                )}
              </button>

              <button
                onClick={() => setSidebarTab('fixtures')}
                className={cn(
                  'w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-semibold uppercase tracking-wider transition-colors',
                  sidebarTab === 'fixtures'
                    ? 'bg-primary text-primary-foreground font-bold'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                )}
              >
                <span className="flex items-center gap-2">
                  <PlusCircle className="w-4 h-4" /> Fixtures &amp; Scores
                </span>
                <span className="text-[10px] opacity-70">{matches.length}</span>
              </button>

              <button
                onClick={() => setSidebarTab('players')}
                className={cn(
                  'w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-semibold uppercase tracking-wider transition-colors',
                  sidebarTab === 'players'
                    ? 'bg-primary text-primary-foreground font-bold'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                )}
              >
                <span className="flex items-center gap-2">
                  <Users className="w-4 h-4" /> Players Directory
                </span>
                <span className="text-[10px] opacity-70">{usersList.length}</span>
              </button>

              <button
                onClick={() => setSidebarTab('pending')}
                className={cn(
                  'w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-semibold uppercase tracking-wider transition-colors',
                  sidebarTab === 'pending'
                    ? 'bg-primary text-primary-foreground font-bold'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                )}
              >
                <span className="flex items-center gap-2">
                  <Clock className="w-4 h-4" /> Pending Scores
                </span>
                {pendingMatches.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-400">
                    {pendingMatches.length}
                  </span>
                )}
              </button>

              <button
                onClick={() => setSidebarTab('disputes')}
                className={cn(
                  'w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-semibold uppercase tracking-wider transition-colors',
                  sidebarTab === 'disputes'
                    ? 'bg-primary text-primary-foreground font-bold'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                )}
              >
                <span className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" /> Contested Disputes
                </span>
                {disputedMatches.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-destructive text-destructive-foreground">
                    {disputedMatches.length}
                  </span>
                )}
              </button>
            </nav>

            <div className="pt-2 border-t border-border space-y-2">
              <button
                onClick={() => {
                  setCreateInitialType('TOURNAMENT');
                  setIsCreateModalOpen(true);
                }}
                className="w-full py-2 rounded-md bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:bg-primary/90 transition flex items-center justify-center gap-1.5 shadow"
              >
                <PlusCircle className="w-4 h-4" /> Create Tournament
              </button>
              <button
                onClick={() => {
                  setCreateInitialType('LEAGUE');
                  setIsCreateModalOpen(true);
                }}
                className="w-full py-2 rounded-md bg-accent text-accent-foreground text-xs font-bold uppercase tracking-wider hover:bg-accent/90 transition flex items-center justify-center gap-1.5 shadow"
              >
                <Layers className="w-4 h-4" /> Create League
              </button>
            </div>
          </div>
        </aside>

        <main className="flex-1 min-w-0 space-y-6">
          {sidebarTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="p-4 rounded-lg border border-border bg-card">
                  <div className="text-xs uppercase font-semibold text-muted-foreground">Players</div>
                  <div className="font-display text-3xl text-primary mt-1">{usersList.length}</div>
                </div>
                <div className="p-4 rounded-lg border border-border bg-card">
                  <div className="text-xs uppercase font-semibold text-muted-foreground">Tournaments</div>
                  <div className="font-display text-3xl text-foreground mt-1">
                    {tournaments.length - leaguesCount}
                  </div>
                </div>
                <div className="p-4 rounded-lg border border-border bg-card">
                  <div className="text-xs uppercase font-semibold text-muted-foreground">Leagues</div>
                  <div className="font-display text-3xl text-accent mt-1">{leaguesCount}</div>
                </div>
                <div className="p-4 rounded-lg border border-border bg-card">
                  <div className="text-xs uppercase font-semibold text-muted-foreground">Matches Total</div>
                  <div className="font-display text-3xl text-foreground mt-1">{matches.length}</div>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-card p-6">
                <TournamentManagerTab
                  tournaments={tournaments}
                  onOpenCreate={(type = 'TOURNAMENT') => {
                    setCreateInitialType(type);
                    setIsCreateModalOpen(true);
                  }}
                  onOpenEdit={(t) => setEditingTournament(t)}
                  onOpenReview={(tId) => {
                    setActiveTournamentId(tId);
                    setSidebarTab('approvals');
                  }}
                  onSelectTournament={(t) => {
                    setActiveTournamentId(t.id);
                  }}
                  onDeleteTournament={async () => {
                    await fetchAdminData();
                  }}
                />
              </div>
            </div>
          )}

          {sidebarTab === 'approvals' && (
            <ApplicantReviewQueue
              tournaments={tournaments}
              activeTournamentId={activeTournamentId}
              onSelectTournament={(id) => setActiveTournamentId(id)}
              existingPlayers={usersList}
              onRosterUpdated={fetchAdminData}
              onFixturesGenerated={() => {
                fetchAdminData();
                setSidebarTab('fixtures');
              }}
            />
          )}

          {sidebarTab === 'tournaments' && (
            <TournamentManagerTab
              tournaments={tournaments}
              onOpenCreate={(type = 'TOURNAMENT') => {
                setCreateInitialType(type);
                setIsCreateModalOpen(true);
              }}
              onOpenEdit={(t) => setEditingTournament(t)}
              onOpenReview={(tId) => {
                setActiveTournamentId(tId);
                setSidebarTab('approvals');
              }}
              onSelectTournament={(t) => {
                setActiveTournamentId(t.id);
              }}
              onDeleteTournament={async () => {
                await fetchAdminData();
              }}
            />
          )}

          {sidebarTab === 'fixtures' && (
            <MatchesManagerTab
              matches={matches}
              tournaments={tournaments}
              activeTournamentId={activeTournamentId}
              onSelectTournament={(id) => setActiveTournamentId(id)}
              onRefreshMatches={fetchAdminData}
              onOpenMatchModal={handleOpenScoreModal}
            />
          )}

          {sidebarTab === 'players' && (
            <PlayersManagerTab users={usersList} onRefresh={fetchAdminData} />
          )}

          {sidebarTab === 'disputes' && (
            <div className="space-y-4">
              <h2 className="font-display text-2xl">Contested Disputes</h2>
              {disputedMatches.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                  No contested matches currently pending arbitration.
                </div>
              ) : (
                <MatchesManagerTab
                  matches={disputedMatches}
                  tournaments={tournaments}
                  activeTournamentId={activeTournamentId}
                  onRefreshMatches={fetchAdminData}
                  onOpenMatchModal={handleOpenScoreModal}
                />
              )}
            </div>
          )}

          {sidebarTab === 'pending' && (
            <div className="space-y-4">
              <h2 className="font-display text-2xl">Pending Match Verifications</h2>
              {pendingMatches.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                  All match results are verified and up to date.
                </div>
              ) : (
                <MatchesManagerTab
                  matches={pendingMatches}
                  tournaments={tournaments}
                  activeTournamentId={activeTournamentId}
                  onRefreshMatches={fetchAdminData}
                  onOpenMatchModal={handleOpenScoreModal}
                />
              )}
            </div>
          )}
        </main>
      </div>

      {isCreateModalOpen && (
        <TournamentCreateModal
          key={createInitialType}
          isOpen={isCreateModalOpen}
          initialType={createInitialType}
          currentUserId={adminUser?.id || 1}
          onClose={() => setIsCreateModalOpen(false)}
          onCreated={async (newT) => {
            await fetchAdminData();
            if (newT?.id) {
              setActiveTournamentId(newT.id);
              setSidebarTab('approvals');
            }
          }}
        />
      )}

      {editingTournament && (
        <TournamentEditModal
          key={editingTournament.id}
          tournament={editingTournament}
          isOpen={Boolean(editingTournament)}
          onClose={() => setEditingTournament(null)}
          onUpdated={fetchAdminData}
          onDeleted={() => {
            setEditingTournament(null);
            fetchAdminData();
          }}
        />
      )}

      {scoreModalMatch && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-xl w-full max-w-lg p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-primary" />
                  <span className="text-xs font-bold uppercase tracking-wider text-primary">
                    Official Match Scoring
                  </span>
                </div>
                <h3 className="font-display text-2xl tracking-wide mt-1">
                  Record Match #{scoreModalMatch.matchNumber ?? scoreModalMatch.id}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {scoreModalMatch.stage} {scoreModalMatch.groupName ? `· ${scoreModalMatch.groupName}` : ''}
                </p>
              </div>
              <button
                onClick={() => setScoreModalMatch(null)}
                className="text-muted-foreground hover:text-foreground p-1 rounded-md hover:bg-secondary"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveScore} className="space-y-5">
              <div className="rounded-xl border border-border bg-secondary/30 p-4">
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                  <div className="space-y-2 text-center">
                    <div className="font-bold text-sm truncate">
                      {scoreModalMatch.homeParticipant?.userName || 'Home Player'}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">
                      {scoreModalMatch.homeParticipant?.teamName || 'Home Club'}
                    </div>
                    <input
                      type="number"
                      min="0"
                      max="99"
                      required
                      value={modalHomeScore}
                      onChange={(e) => setModalHomeScore(parseInt(e.target.value, 10) || 0)}
                      className="font-display h-14 w-20 mx-auto rounded-lg bg-card text-center text-3xl font-bold border border-border focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div className="text-center font-display text-xl text-muted-foreground px-2">
                    VS
                  </div>

                  <div className="space-y-2 text-center">
                    <div className="font-bold text-sm truncate">
                      {scoreModalMatch.awayParticipant?.userName || 'Away Player'}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">
                      {scoreModalMatch.awayParticipant?.teamName || 'Away Club'}
                    </div>
                    <input
                      type="number"
                      min="0"
                      max="99"
                      required
                      value={modalAwayScore}
                      onChange={(e) => setModalAwayScore(parseInt(e.target.value, 10) || 0)}
                      className="font-display h-14 w-20 mx-auto rounded-lg bg-card text-center text-3xl font-bold border border-border focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {isKnockoutDrawModal && (
                <div className="space-y-1.5 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30">
                  <label className="text-xs font-bold uppercase tracking-wider text-amber-400">
                    Penalty Shootout / Tiebreaker Winner
                  </label>
                  <select
                    value={modalPkWinnerId}
                    onChange={(e) =>
                      setModalPkWinnerId(e.target.value === '' ? '' : Number(e.target.value))
                    }
                    className="w-full text-xs rounded-lg bg-card border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                  >
                    <option value="">Decide later / Level after 1st leg</option>
                    <option value={scoreModalMatch.homeParticipant.id}>
                      {scoreModalMatch.homeParticipant.userName} ({scoreModalMatch.homeParticipant.teamName}) advances on penalties
                    </option>
                    <option value={scoreModalMatch.awayParticipant.id}>
                      {scoreModalMatch.awayParticipant.userName} ({scoreModalMatch.awayParticipant.teamName}) advances on penalties
                    </option>
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Match Status</label>
                <select
                  value={modalStatus}
                  onChange={(e) => setModalStatus(e.target.value)}
                  className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2.5 text-foreground focus:border-primary focus:outline-none"
                >
                  <option value="COMPLETED">COMPLETED (Official Result — Updates Standings &amp; ELO)</option>
                  <option value="IN_PROGRESS">IN_PROGRESS (Live Match)</option>
                  <option value="SCHEDULED">SCHEDULED (Upcoming)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Match Notes (optional)</label>
                <input
                  type="text"
                  placeholder="e.g. 2-2 FT, won 4-3 on penalties"
                  value={modalNotes}
                  onChange={(e) => setModalNotes(e.target.value)}
                  className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setScoreModalMatch(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold border border-border hover:bg-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingScore}
                  className="px-5 py-2 rounded-lg text-xs font-bold bg-primary text-primary-foreground shadow hover:bg-primary/90 flex items-center gap-1.5 cursor-pointer"
                >
                  {savingScore ? 'Saving...' : 'Record & Finalize Score'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
