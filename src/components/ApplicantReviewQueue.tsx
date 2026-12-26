'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  UserCheck,
  UserX,
  UserPlus,
  Shield,
  AlertTriangle,
  Trash2,
  Edit2,
  Users,
  RefreshCw,
  Sparkles,
  X,
  ListPlus,
} from 'lucide-react';
import { FC_TEAMS } from '@/lib/teams';
import { isLeagueFormat, parseCompetitionRules } from '@/lib/tournament-engine';
import { Match, Tournament, User } from '@/types';

interface ParticipantItem {
  id: number;
  tournamentId: number;
  userId: number;
  teamName: string | null;
  seed: number | null;
  groupName: string | null;
  status: string;
  createdAt: string;
  user?: {
    id: number;
    name: string;
    username: string;
    eloRating: number;
    role: string;
  } | null;
}

interface ApplicantReviewQueueProps {
  tournaments: Tournament[];
  activeTournamentId: number;
  onSelectTournament: (id: number) => void;
  onFixturesGenerated: (tournament: Tournament, matches: Match[]) => void;
  existingPlayers?: User[];
  onRosterUpdated?: () => void;
}

export function ApplicantReviewQueue({
  tournaments,
  activeTournamentId,
  onSelectTournament,
  onFixturesGenerated,
  existingPlayers = [],
  onRosterUpdated,
}: ApplicantReviewQueueProps) {
  const [participants, setParticipants] = useState<ParticipantItem[]>([]);
  const [allPlayers, setAllPlayers] = useState<User[]>(existingPlayers);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [editingParticipant, setEditingParticipant] = useState<ParticipantItem | null>(null);
  const [editTeamName, setEditTeamName] = useState('');
  const [editSeed, setEditSeed] = useState<number | ''>('');
  const [generating, setGenerating] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Direct Admin Player Addition State (Accountless Players)
  const [addMode, setAddMode] = useState<'new' | 'existing' | 'bulk'>('new');
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerTag, setNewPlayerTag] = useState('');
  const [newPlayerClub, setNewPlayerClub] = useState('Real Madrid');
  const [newCustomClub, setNewCustomClub] = useState('');
  const [newPlayerSeed, setNewPlayerSeed] = useState<string>('');
  const [selectedExistingId, setSelectedExistingId] = useState<string>('');
  const [bulkNamesText, setBulkNamesText] = useState('');
  const [addingPlayer, setAddingPlayer] = useState(false);

  const selectedTournament = tournaments.find((t) => t.id === activeTournamentId) || tournaments[0];

  const fetchParticipants = useCallback(async () => {
    if (!selectedTournament) return;
    setLoading(true);
    try {
      const [pRes, uRes] = await Promise.all([
        fetch(`/api/tournaments/${selectedTournament.id}/participants`),
        fetch('/api/users'),
      ]);
      const pData = await pRes.json();
      if (pRes.ok) {
        setParticipants(pData.participants || []);
      }
      const uData = await uRes.json();
      if (uRes.ok && Array.isArray(uData.users)) {
        setAllPlayers(uData.users.filter((u: User) => u.role !== 'ADMIN'));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [selectedTournament]);

  useEffect(() => {
    let active = true;
    const tourneyId = selectedTournament?.id;
    if (!tourneyId) return;
    Promise.all([
      fetch(`/api/tournaments/${tourneyId}/participants`).then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
      fetch('/api/users').then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
    ])
      .then(([pRes, uRes]) => {
        if (!active) return;
        if (pRes.ok) setParticipants(pRes.d.participants || []);
        if (uRes.ok && Array.isArray(uRes.d.users)) {
          setAllPlayers(uRes.d.users.filter((u: User) => u.role !== 'ADMIN'));
        }
      })
      .catch((e) => console.error(e));
    return () => {
      active = false;
    };
  }, [selectedTournament?.id]);

  const handleDirectAddPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTournament) return;
    setMessage(null);
    setAddingPlayer(true);

    const chosenClub = newPlayerClub === '__CUSTOM__' ? newCustomClub.trim() || 'Custom Club' : newPlayerClub;

    try {
      let payload: Record<string, unknown> = { addedByAdmin: true };

      if (addMode === 'new') {
        if (!newPlayerName.trim()) {
          throw new Error('Please enter the player name.');
        }
        payload = {
          addedByAdmin: true,
          playerName: newPlayerName.trim(),
          username: newPlayerTag.trim() || undefined,
          teamName: chosenClub,
          seed: newPlayerSeed ? Number(newPlayerSeed) : null,
        };
      } else if (addMode === 'existing') {
        if (!selectedExistingId) {
          throw new Error('Please select an existing player.');
        }
        payload = {
          addedByAdmin: true,
          userId: Number(selectedExistingId),
          teamName: chosenClub,
          seed: newPlayerSeed ? Number(newPlayerSeed) : null,
        };
      } else {
        const names = bulkNamesText
          .split(/[\n,]+/)
          .map((n) => n.trim())
          .filter(Boolean);
        if (names.length === 0) {
          throw new Error('Enter at least one player name (separated by commas or new lines).');
        }
        const allClubNames = [...FC_TEAMS.clubs, ...FC_TEAMS.nationalTeams].map((t) => t.name);
        const takenClubs = new Set(
          participants.map((p) => (p.teamName || '').toLowerCase())
        );
        const availableClubs = allClubNames.filter((c) => !takenClubs.has(c.toLowerCase()));

        payload = {
          addedByAdmin: true,
          players: names.map((name, idx) => ({
            playerName: name,
            teamName:
              selectedTournament.teamSelectionRule === 'EXCLUSIVE'
                ? availableClubs[idx] || 'Unassigned'
                : availableClubs[idx % Math.max(1, availableClubs.length)] || 'Real Madrid',
          })),
        };
      }

      const res = await fetch(`/api/tournaments/${selectedTournament.id}/participants`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to add player(s)');
      }

      setMessage({ text: data.message || 'Player added to roster!', type: 'success' });
      setNewPlayerName('');
      setNewPlayerTag('');
      setNewCustomClub('');
      setNewPlayerSeed('');
      setBulkNamesText('');
      await fetchParticipants();
      onRosterUpdated?.();
    } catch (err: unknown) {
      setMessage({ text: err instanceof Error ? err.message : 'Failed to add player', type: 'error' });
    } finally {
      setAddingPlayer(false);
    }
  };

  const handleApprove = async (participantId: number) => {
    try {
      const res = await fetch(
        `/api/tournaments/${selectedTournament.id}/participants/${participantId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'APPROVED' }),
        }
      );
      if (res.ok) {
        setMessage({ text: 'Player approved!', type: 'success' });
        await fetchParticipants();
        onRosterUpdated?.();
      }
    } catch {
      setMessage({ text: 'Error approving player', type: 'error' });
    }
  };

  const handleReject = async (participantId: number) => {
    try {
      const res = await fetch(
        `/api/tournaments/${selectedTournament.id}/participants/${participantId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'REJECTED' }),
        }
      );
      if (res.ok) {
        setMessage({ text: 'Player status updated to rejected.', type: 'success' });
        await fetchParticipants();
        onRosterUpdated?.();
      }
    } catch {
      setMessage({ text: 'Error updating player', type: 'error' });
    }
  };

  const handleRemove = async (participantId: number) => {
    if (!confirm('Remove this player from the competition roster?')) return;
    try {
      const res = await fetch(
        `/api/tournaments/${selectedTournament.id}/participants/${participantId}`,
        {
          method: 'DELETE',
        }
      );
      if (res.ok) {
        setMessage({ text: 'Player removed from roster.', type: 'success' });
        await fetchParticipants();
        onRosterUpdated?.();
      }
    } catch {
      setMessage({ text: 'Error removing player', type: 'error' });
    }
  };

  const handleSaveEdit = async () => {
    if (!editingParticipant) return;
    try {
      const res = await fetch(
        `/api/tournaments/${selectedTournament.id}/participants/${editingParticipant.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            teamName: editTeamName,
            seed: editSeed === '' ? null : Number(editSeed),
          }),
        }
      );
      if (res.ok) {
        setMessage({ text: 'Player club & seed updated.', type: 'success' });
        setEditingParticipant(null);
        await fetchParticipants();
        onRosterUpdated?.();
      }
    } catch {
      setMessage({ text: 'Failed to update player', type: 'error' });
    }
  };

  const handleGenerateFixtures = async () => {
    if (!selectedTournament) return;
    setGenerating(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/tournaments/${selectedTournament.id}/generate-fixtures`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate fixtures');
      }

      setMessage({
        text: `Success! Generated ${data.matchesGenerated} official matches.`,
        type: 'success',
      });
      onFixturesGenerated(data.tournament, data.fixtures);
    } catch (err: unknown) {
      setMessage({ text: err instanceof Error ? err.message : 'Failed to generate fixtures', type: 'error' });
    } finally {
      setGenerating(false);
    }
  };

  const pendingList = participants.filter((p) => p.status === 'PENDING_APPROVAL');
  const approvedList = participants.filter(
    (p) => p.status === 'APPROVED' || p.status === 'CONFIRMED' || p.status === 'WINNER'
  );
  const rejectedList = participants.filter((p) => p.status === 'REJECTED');

  const filteredParticipants = participants.filter((p) => {
    if (filter === 'PENDING') return p.status === 'PENDING_APPROVAL';
    if (filter === 'APPROVED')
      return p.status === 'APPROVED' || p.status === 'CONFIRMED' || p.status === 'WINNER';
    if (filter === 'REJECTED') return p.status === 'REJECTED';
    return true;
  });

  const teamUsageMap = new Map<string, number>();
  participants.forEach((p) => {
    if (
      p.teamName &&
      p.teamName !== 'Unassigned' &&
      (p.status === 'APPROVED' || p.status === 'PENDING_APPROVAL')
    ) {
      const key = p.teamName.toLowerCase().trim();
      teamUsageMap.set(key, (teamUsageMap.get(key) || 0) + 1);
    }
  });

  const parsedRules = parseCompetitionRules(selectedTournament?.rules);
  const isLeague = selectedTournament
    ? isLeagueFormat(selectedTournament.format, selectedTournament.rules)
    : false;
  const minRequired = Math.max(2, selectedTournament?.minParticipants || 2);
  const maxCapacity = selectedTournament?.maxParticipants || 16;
  const slotsLeft = Math.max(0, maxCapacity - approvedList.length);
  const isRosterFull = slotsLeft === 0;
  const canGenerate = approvedList.length >= minRequired;

  // Existing players not yet in this competition
  const participantUserIds = new Set(participants.map((p) => p.userId));
  const availableExistingPlayers = allPlayers.filter((u) => !participantUserIds.has(u.id));

  return (
    <div className="space-y-6">
      {/* Top Banner & Competition Selector */}
      <div className="p-5 rounded-xl border border-border bg-card shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-primary/10 border border-primary/30 flex items-center justify-center text-primary">
              <UserPlus className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-primary">
                Player &amp; Roster Desk
              </div>
              <h2 className="font-display text-2xl tracking-wide">
                Add Players &amp; Manage Roster
              </h2>
              <p className="text-xs text-muted-foreground">
                Add players directly by name (no account required), assign their club, and launch fixtures.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground">Competition:</span>
            <select
              value={selectedTournament?.id || ''}
              onChange={(e) => onSelectTournament(Number(e.target.value))}
              className="text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none font-bold max-w-[260px]"
            >
              {tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  [{isLeagueFormat(t.format, t.rules) ? 'LEAGUE' : 'CUP'}] {t.title}
                </option>
              ))}
            </select>
            <button
              onClick={fetchParticipants}
              className="p-2 rounded-lg border border-border hover:bg-secondary text-muted-foreground hover:text-foreground transition"
              title="Refresh roster"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {selectedTournament && (
          <div className="pt-3 border-t border-border flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded bg-primary/15 text-primary font-bold">
              {isLeague ? 'LEAGUE' : 'TOURNAMENT'}
            </span>
            <span className="px-2.5 py-1 rounded bg-secondary font-semibold text-foreground">
              Format: {selectedTournament.format}
            </span>
            <span className="px-2.5 py-1 rounded bg-secondary font-semibold text-foreground">
              Club Rule: {selectedTournament.teamSelectionRule}
            </span>
            <span className="px-2.5 py-1 rounded bg-secondary font-semibold text-foreground">
              Legs: {parsedRules.legs === 2 ? 'Home & Away (2 Legs)' : 'Single Match (1 Leg)'}
            </span>
            <span className="px-2.5 py-1 rounded bg-secondary font-semibold text-foreground">
              Status: <span className="text-primary font-bold">{selectedTournament.status}</span>
            </span>
          </div>
        )}
      </div>

      {/* ADMIN DIRECT ADD PLAYER PANEL */}
      {selectedTournament && (
        <div className="p-5 rounded-xl border border-primary/30 bg-card shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-primary" />
                <h3 className="font-display text-lg tracking-wide">
                  Add Players to {selectedTournament.title}
                </h3>
              </div>
              <span
                className={`text-[11px] font-bold px-2.5 py-1 rounded-md border ${
                  isRosterFull
                    ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                    : 'bg-secondary text-muted-foreground border-border'
                }`}
              >
                {isRosterFull
                  ? `Roster Full (${approvedList.length}/${maxCapacity})`
                  : `${slotsLeft} spot${slotsLeft === 1 ? '' : 's'} remaining (${approvedList.length}/${maxCapacity})`}
              </span>
            </div>

            <div className="flex rounded-lg bg-secondary p-1 border border-border text-xs font-bold">
              <button
                type="button"
                onClick={() => setAddMode('new')}
                className={`px-3 py-1 rounded-md transition ${
                  addMode === 'new'
                    ? 'bg-primary text-primary-foreground shadow'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                New Player
              </button>
              <button
                type="button"
                onClick={() => setAddMode('existing')}
                className={`px-3 py-1 rounded-md transition ${
                  addMode === 'existing'
                    ? 'bg-primary text-primary-foreground shadow'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Existing ({availableExistingPlayers.length})
              </button>
              <button
                type="button"
                onClick={() => setAddMode('bulk')}
                className={`px-3 py-1 rounded-md transition flex items-center gap-1 ${
                  addMode === 'bulk'
                    ? 'bg-primary text-primary-foreground shadow'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <ListPlus className="w-3.5 h-3.5" /> Bulk Add
              </button>
            </div>
          </div>

          <form onSubmit={handleDirectAddPlayer} className="space-y-3">
            {addMode === 'new' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase text-muted-foreground">
                    Player Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Jordan"
                    value={newPlayerName}
                    onChange={(e) => setNewPlayerName(e.target.value)}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase text-muted-foreground">
                    Gamer Tag (optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Optional handle"
                    value={newPlayerTag}
                    onChange={(e) => setNewPlayerTag(e.target.value)}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase text-muted-foreground">
                    Club / National Team
                  </label>
                  <select
                    value={newPlayerClub}
                    onChange={(e) => setNewPlayerClub(e.target.value)}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                  >
                    <option value="Unassigned">Unassigned / Decide Later</option>
                    <option value="__CUSTOM__">Custom Club Name...</option>
                    <optgroup label="── Club Teams ──">
                      {FC_TEAMS.clubs.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="── National Teams ──">
                      {FC_TEAMS.nationalTeams.map((n) => (
                        <option key={n.name} value={n.name}>
                          {n.name}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase text-muted-foreground">
                    Seed (optional)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="64"
                    placeholder="Auto"
                    value={newPlayerSeed}
                    onChange={(e) => setNewPlayerSeed(e.target.value)}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                  />
                </div>
              </div>
            )}

            {addMode === 'existing' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase text-muted-foreground">
                    Select Existing Player *
                  </label>
                  <select
                    required
                    value={selectedExistingId}
                    onChange={(e) => setSelectedExistingId(e.target.value)}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                  >
                    <option value="">-- Choose a player --</option>
                    {availableExistingPlayers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} (@{u.username} · {u.eloRating} ELO)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase text-muted-foreground">
                    Club / National Team
                  </label>
                  <select
                    value={newPlayerClub}
                    onChange={(e) => setNewPlayerClub(e.target.value)}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                  >
                    <option value="Unassigned">Unassigned / Decide Later</option>
                    <option value="__CUSTOM__">Custom Club Name...</option>
                    <optgroup label="── Club Teams ──">
                      {FC_TEAMS.clubs.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="── National Teams ──">
                      {FC_TEAMS.nationalTeams.map((n) => (
                        <option key={n.name} value={n.name}>
                          {n.name}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase text-muted-foreground">
                    Seed (optional)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="64"
                    placeholder="Auto"
                    value={newPlayerSeed}
                    onChange={(e) => setNewPlayerSeed(e.target.value)}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                  />
                </div>
              </div>
            )}

            {addMode !== 'bulk' && newPlayerClub === '__CUSTOM__' && (
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-muted-foreground">
                  Custom Club Name
                </label>
                <input
                  type="text"
                  placeholder="Enter any club or custom team name"
                  value={newCustomClub}
                  onChange={(e) => setNewCustomClub(e.target.value)}
                  className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                />
              </div>
            )}

            {addMode === 'bulk' && (
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-muted-foreground">
                  Enter Player Names (comma or line separated — clubs will be auto-assigned or editable after)
                </label>
                <textarea
                  rows={3}
                  placeholder="Alex, Marcus, David, Tariq, Leo, Kai"
                  value={bulkNamesText}
                  onChange={(e) => setBulkNamesText(e.target.value)}
                  className="w-full text-xs rounded-lg bg-secondary border border-border p-3 text-foreground focus:border-primary focus:outline-none"
                />
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={addingPlayer || isRosterFull}
                className={`px-4 py-2 rounded-lg text-xs font-bold shadow transition flex items-center gap-1.5 ${
                  isRosterFull
                    ? 'bg-secondary text-muted-foreground cursor-not-allowed border border-border'
                    : 'bg-primary text-primary-foreground hover:bg-primary/90'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                {isRosterFull
                  ? `Capacity Reached (${maxCapacity}/${maxCapacity})`
                  : addingPlayer
                  ? 'Adding...'
                  : addMode === 'bulk'
                  ? `Bulk Add Players (Max ${slotsLeft})`
                  : 'Add Player to Roster'}
              </button>
            </div>
          </form>
        </div>
      )}

      {message && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
            message.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-destructive/10 border-destructive/30 text-destructive'
          }`}
        >
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)} className="text-xs font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Roster Readiness & Fixture Launchpad */}
      <div className="p-5 rounded-xl border border-border bg-gradient-to-r from-card via-card to-secondary/30 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
            <Shield className="w-4 h-4" /> Roster Readiness
          </div>
          <div className="font-display text-xl">
            Active Roster: <span className="text-primary">{approvedList.length}</span> / {maxCapacity} Players
            <span className="text-xs font-normal text-muted-foreground ml-2">
              (Min {minRequired} to generate fixtures)
            </span>
          </div>
          <div className="w-full md:w-80 h-2 bg-secondary rounded-full overflow-hidden border border-border/80">
            <div
              className={`h-full transition-all duration-500 ${
                canGenerate ? 'bg-emerald-400' : 'bg-primary'
              }`}
              style={{ width: `${Math.min(100, (approvedList.length / maxCapacity) * 100)}%` }}
            />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleGenerateFixtures}
            disabled={!canGenerate || generating}
            className={`px-5 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider shadow flex items-center gap-2 transition ${
              canGenerate
                ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                : 'bg-secondary text-muted-foreground cursor-not-allowed border border-border'
            }`}
          >
            {generating ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" /> Generating Fixtures...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />{' '}
                {selectedTournament?.status === 'IN_PROGRESS'
                  ? 'Regenerate Fixtures'
                  : `Generate ${isLeague ? 'League' : 'Tournament'} Fixtures`}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center justify-between border-b border-border pb-3">
        <div className="flex flex-wrap rounded-lg bg-secondary p-1 border border-border text-xs font-bold">
          <button
            onClick={() => setFilter('ALL')}
            className={`px-3 py-1.5 rounded-md transition ${
              filter === 'ALL'
                ? 'bg-primary text-primary-foreground shadow'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            All ({participants.length})
          </button>
          <button
            onClick={() => setFilter('APPROVED')}
            className={`px-3 py-1.5 rounded-md transition ${
              filter === 'APPROVED'
                ? 'bg-primary text-primary-foreground shadow'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            In Roster ({approvedList.length})
          </button>
          <button
            onClick={() => setFilter('PENDING')}
            className={`px-3 py-1.5 rounded-md transition flex items-center gap-1.5 ${
              filter === 'PENDING'
                ? 'bg-primary text-primary-foreground shadow'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Pending Requests
            {pendingList.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-400 text-black font-extrabold">
                {pendingList.length}
              </span>
            )}
          </button>
          {rejectedList.length > 0 && (
            <button
              onClick={() => setFilter('REJECTED')}
              className={`px-3 py-1.5 rounded-md transition ${
                filter === 'REJECTED'
                  ? 'bg-primary text-primary-foreground shadow'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Rejected ({rejectedList.length})
            </button>
          )}
        </div>
      </div>

      {/* Roster List */}
      {filteredParticipants.length > 0 ? (
        <div className="grid gap-3">
          {filteredParticipants.map((p) => {
            const isExclusiveConflict =
              selectedTournament?.teamSelectionRule === 'EXCLUSIVE' &&
              p.teamName &&
              p.teamName !== 'Unassigned' &&
              (teamUsageMap.get(p.teamName.toLowerCase().trim()) || 0) > 1;

            return (
              <div
                key={p.id}
                className={`p-4 rounded-xl border bg-card transition flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  p.status === 'PENDING_APPROVAL'
                    ? 'border-amber-500/40 bg-amber-500/5'
                    : p.status === 'APPROVED' || p.status === 'CONFIRMED'
                    ? 'border-emerald-500/30'
                    : 'border-border opacity-70'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-secondary border border-border flex items-center justify-center font-bold text-sm shrink-0">
                    {p.user?.name ? p.user.name.charAt(0).toUpperCase() : 'P'}
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-foreground truncate">
                        {p.user?.name || `Player #${p.userId}`}
                      </span>
                      {p.user?.username && (
                        <span className="text-xs text-muted-foreground">(@{p.user.username})</span>
                      )}
                      {p.seed && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/20 text-primary font-bold">
                          Seed #{p.seed}
                        </span>
                      )}
                      {p.status === 'PENDING_APPROVAL' && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-400 text-black font-extrabold uppercase tracking-wider">
                          Pending Approval
                        </span>
                      )}
                      {(p.status === 'APPROVED' || p.status === 'CONFIRMED') && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold uppercase tracking-wider">
                          Confirmed
                        </span>
                      )}
                      {p.status === 'REJECTED' && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-destructive/20 text-destructive font-bold uppercase tracking-wider">
                          Rejected
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        ELO Rating: <strong className="text-primary">{p.user?.eloRating || 1200}</strong>
                      </span>
                      <span>·</span>
                      <span>
                        Club: <strong className="text-foreground font-semibold">{p.teamName || 'Unassigned'}</strong>
                      </span>
                      {p.groupName && (
                        <>
                          <span>·</span>
                          <span>
                            Group: <strong className="text-foreground">{p.groupName}</strong>
                          </span>
                        </>
                      )}
                    </div>

                    {isExclusiveConflict && (
                      <div className="pt-1 flex items-center gap-1.5 text-xs text-amber-400 font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Club Conflict: Multiple players selected &quot;{p.teamName}&quot;.
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                  <button
                    onClick={() => {
                      setEditingParticipant(p);
                      setEditTeamName(p.teamName || '');
                      setEditSeed(p.seed ?? '');
                    }}
                    className="p-2 rounded-lg border border-border hover:bg-secondary text-muted-foreground hover:text-foreground text-xs font-semibold flex items-center gap-1"
                    title="Edit club or seed"
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Edit
                  </button>

                  {p.status === 'PENDING_APPROVAL' && (
                    <>
                      <button
                        onClick={() => handleReject(p.id)}
                        className="px-3 py-1.5 rounded-lg border border-destructive/30 text-destructive hover:bg-destructive/10 text-xs font-bold transition flex items-center gap-1"
                      >
                        <UserX className="w-3.5 h-3.5" /> Reject
                      </button>
                      <button
                        onClick={() => handleApprove(p.id)}
                        className="px-4 py-1.5 rounded-lg bg-emerald-500 text-black font-bold text-xs shadow hover:bg-emerald-400 transition flex items-center gap-1"
                      >
                        <UserCheck className="w-3.5 h-3.5" /> Approve
                      </button>
                    </>
                  )}

                  {p.status === 'REJECTED' && (
                    <button
                      onClick={() => handleApprove(p.id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 text-xs font-bold"
                    >
                      Restore
                    </button>
                  )}

                  <button
                    onClick={() => handleRemove(p.id)}
                    className="p-2 rounded-lg text-destructive hover:bg-destructive/10 border border-transparent hover:border-destructive/20 text-xs transition"
                    title="Remove player"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-12 text-center rounded-xl border border-dashed border-border bg-card/40 space-y-2">
          <Users className="w-10 h-10 text-muted-foreground/60 mx-auto" />
          <div className="font-semibold text-foreground">No players in this competition yet</div>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            Use the &quot;Add Players&quot; panel above to enter player names directly or bulk-add a roster, then generate fixtures!
          </p>
        </div>
      )}

      {/* Edit Participant Modal */}
      {editingParticipant && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-xl w-full max-w-md p-5 shadow-2xl space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <h3 className="font-display text-lg">Edit Player Assignment</h3>
              <button
                onClick={() => setEditingParticipant(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-muted-foreground">Player: </span>
                <strong className="text-foreground">{editingParticipant.user?.name}</strong>
              </div>

              <div className="space-y-1">
                <label className="font-bold uppercase text-muted-foreground">Assigned Club / Team</label>
                <input
                  type="text"
                  value={editTeamName}
                  onChange={(e) => setEditTeamName(e.target.value)}
                  placeholder="e.g. Real Madrid, Arsenal, Barcelona"
                  className="w-full rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold uppercase text-muted-foreground">Seed Number</label>
                <input
                  type="number"
                  min="1"
                  max="64"
                  value={editSeed}
                  onChange={(e) =>
                    setEditSeed(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  placeholder="e.g. 1"
                  className="w-full rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2 border-t border-border">
              <button
                type="button"
                onClick={() => setEditingParticipant(null)}
                className="px-4 py-2 rounded-lg border border-border hover:bg-secondary text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="px-5 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold shadow hover:bg-primary/90"
              >
                Save Assignment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
