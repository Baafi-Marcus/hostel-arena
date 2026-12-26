'use client';

import React, { useState, useMemo } from 'react';
import { X, Trophy, Save, Trash2, AlertCircle, Layers, Users } from 'lucide-react';
import {
  clampCapacity,
  deriveCapacityBlueprint,
  getDefaultGroupCount,
  isLeagueFormat,
  parseCompetitionRules,
} from '@/lib/tournament-engine';
import { Tournament } from '@/types';

interface TournamentEditModalProps {
  tournament: Tournament;
  isOpen: boolean;
  onClose: () => void;
  onUpdated: (updatedTournament: Tournament) => void;
  onDeleted: (tournamentId: number) => void;
}

export function TournamentEditModal({
  tournament,
  isOpen,
  onClose,
  onUpdated,
  onDeleted,
}: TournamentEditModalProps) {
  const initialRules = parseCompetitionRules(tournament?.rules);
  const [title, setTitle] = useState(tournament?.title || '');
  const [description, setDescription] = useState(tournament?.description || '');
  const [competitionType, setCompetitionType] = useState<'TOURNAMENT' | 'LEAGUE'>(
    tournament && isLeagueFormat(tournament.format, tournament.rules) ? 'LEAGUE' : 'TOURNAMENT'
  );
  const [format, setFormat] = useState(tournament?.format || 'SINGLE_ELIMINATION');
  const [status, setStatus] = useState<string>(tournament?.status || 'DRAFT');
  const [teamSelectionRule, setTeamSelectionRule] = useState(tournament?.teamSelectionRule || 'EXCLUSIVE');
  const [entryFee, setEntryFee] = useState(tournament?.entryFee || 'Free');
  const [prizePool, setPrizePool] = useState(tournament?.prizePool || 'Champion Trophy');
  const [maxParticipants, setMaxParticipants] = useState(tournament?.maxParticipants || 8);
  const [minParticipants, setMinParticipants] = useState(tournament?.minParticipants || 2);
  const [groupCount, setGroupCount] = useState(initialRules.groupCount || 2);
  const [advancePerGroup, setAdvancePerGroup] = useState(initialRules.advancePerGroup || 2);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const blueprint = useMemo(
    () =>
      deriveCapacityBlueprint({
        competitionType,
        format,
        maxParticipants,
        minParticipants,
        groupCount,
        advancePerGroup,
        legs: initialRules.legs,
      }),
    [competitionType, format, maxParticipants, minParticipants, groupCount, advancePerGroup, initialRules.legs]
  );

  if (!isOpen || !tournament) return null;

  const syncAfterCapacity = (
    nextCapRaw: number,
    nextType = competitionType,
    nextFmt = format,
    nextGroups = groupCount
  ) => {
    const cap = clampCapacity(nextCapRaw, 8);
    setMaxParticipants(cap);
    const derived = deriveCapacityBlueprint({
      competitionType: nextType,
      format: nextFmt,
      maxParticipants: cap,
      groupCount: nextGroups === groupCount ? getDefaultGroupCount(cap) : nextGroups,
      advancePerGroup,
      minParticipants,
      legs: initialRules.legs,
    });
    setFormat(derived.format);
    setGroupCount(derived.groupCount);
    setAdvancePerGroup(derived.advancePerGroup);
    setMinParticipants(derived.minParticipants);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setErrorMessage(null);

    try {
      const updatedRules = {
        ...initialRules,
        competitionType,
        groupCount: blueprint.format === 'GROUP_TO_KNOCKOUT' ? blueprint.groupCount : undefined,
        advancePerGroup: blueprint.format === 'GROUP_TO_KNOCKOUT' ? blueprint.advancePerGroup : undefined,
      };

      const res = await fetch(`/api/tournaments/${tournament.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description,
          competitionType,
          format: blueprint.format,
          status,
          teamSelectionRule,
          entryFee,
          prizePool,
          maxParticipants: blueprint.maxParticipants,
          minParticipants: blueprint.minParticipants,
          rules: updatedRules,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update competition');

      onUpdated(data.tournament);
      onClose();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update competition');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (
      !confirm(
        `Are you sure you want to permanently delete "${tournament.title}"? All participants, standings, and fixtures will be erased.`
      )
    ) {
      return;
    }

    setIsDeleting(true);
    setErrorMessage(null);

    try {
      const res = await fetch(`/api/tournaments/${tournament.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete competition');

      onDeleted(tournament.id);
      onClose();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to delete competition');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-card border border-border rounded-xl w-full max-w-xl shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95">
        <div className="p-5 border-b border-border flex items-center justify-between bg-secondary/30">
          <div className="flex items-center gap-2.5">
            {competitionType === 'LEAGUE' ? (
              <Layers className="w-5 h-5 text-primary" />
            ) : (
              <Trophy className="w-5 h-5 text-primary" />
            )}
            <div>
              <h2 className="font-display text-lg tracking-wide">
                Edit {competitionType === 'LEAGUE' ? 'League' : 'Tournament'} Settings
              </h2>
              <p className="text-xs text-muted-foreground">
                Capacity controls available formats, groups, and minimum fixture threshold.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMessage && (
          <div className="m-4 p-3 rounded-lg bg-destructive/15 border border-destructive/30 text-destructive text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Competition Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full text-sm rounded-lg bg-secondary border border-border px-3.5 py-2 text-foreground focus:border-primary focus:outline-none"
            />
          </div>

          <div className="p-3 rounded-lg border border-primary/30 bg-primary/5 space-y-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-primary flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" /> Max Capacity (2–64)
                </label>
                <input
                  type="number"
                  min={2}
                  max={64}
                  value={maxParticipants}
                  onChange={(e) => syncAfterCapacity(Number(e.target.value) || 2)}
                  className="w-full text-xs rounded-lg bg-card border border-primary/40 px-3 py-2 font-bold text-foreground focus:border-primary focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Min Players to Launch
                </label>
                <select
                  value={blueprint.minParticipants}
                  onChange={(e) => setMinParticipants(Number(e.target.value))}
                  className="w-full text-xs rounded-lg bg-card border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                >
                  {blueprint.minPlayersOptions.map((n) => (
                    <option key={n} value={n}>
                      {n} Players {n === blueprint.maxParticipants ? '(Full)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="text-[11px] text-primary font-medium">{blueprint.summaryText}</div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Competition Type
              </label>
              <select
                value={competitionType}
                onChange={(e) => {
                  const val = e.target.value as 'TOURNAMENT' | 'LEAGUE';
                  setCompetitionType(val);
                  const nextFmt =
                    val === 'LEAGUE'
                      ? 'LEAGUE'
                      : format === 'LEAGUE' || format === 'HOME_AWAY'
                      ? 'SINGLE_ELIMINATION'
                      : format;
                  syncAfterCapacity(maxParticipants, val, nextFmt);
                }}
                className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none font-semibold"
              >
                <option value="TOURNAMENT">Tournament / Cup</option>
                <option value="LEAGUE">League / Season</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Format
              </label>
              <select
                value={blueprint.format}
                onChange={(e) => syncAfterCapacity(maxParticipants, competitionType, e.target.value)}
                className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none font-semibold"
              >
                {competitionType === 'LEAGUE' ? (
                  <>
                    <option value="LEAGUE">Single Round-Robin League</option>
                    <option value="HOME_AWAY">Home &amp; Away League</option>
                  </>
                ) : (
                  <>
                    <option value="SINGLE_ELIMINATION">Single Elimination (Knockout)</option>
                    <option value="GROUP_TO_KNOCKOUT" disabled={!blueprint.canUseGroups}>
                      Groups + Knockout {!blueprint.canUseGroups ? '(Requires capacity ≥ 4)' : ''}
                    </option>
                    <option value="DOUBLE_ELIMINATION">Double Elimination</option>
                  </>
                )}
              </select>
            </div>
          </div>

          {competitionType === 'TOURNAMENT' && blueprint.format === 'GROUP_TO_KNOCKOUT' && (
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Groups
                </label>
                <select
                  value={blueprint.groupCount}
                  onChange={(e) => syncAfterCapacity(maxParticipants, competitionType, blueprint.format, Number(e.target.value))}
                  className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                >
                  {blueprint.allowedGroupCounts.map((g) => (
                    <option key={g} value={g}>
                      {g} Groups
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Advance per Group
                </label>
                <select
                  value={blueprint.advancePerGroup}
                  onChange={(e) => setAdvancePerGroup(Number(e.target.value))}
                  className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                >
                  {blueprint.allowedAdvanceCounts.map((a) => (
                    <option key={a} value={a}>
                      Top {a}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Lifecycle Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none font-semibold"
              >
                <option value="DRAFT">DRAFT (Admin Setup)</option>
                <option value="REGISTRATION_OPEN">REGISTRATION_OPEN (Open)</option>
                <option value="REGISTRATION_CLOSED">REGISTRATION_CLOSED (Roster Locked)</option>
                <option value="IN_PROGRESS">IN_PROGRESS (Live Fixtures)</option>
                <option value="COMPLETED">COMPLETED (Finished)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Club Selection
              </label>
              <select
                value={teamSelectionRule}
                onChange={(e) => setTeamSelectionRule(e.target.value)}
                className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
              >
                <option value="EXCLUSIVE">EXCLUSIVE (1 player per club)</option>
                <option value="OPEN">OPEN (Clubs can repeat)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Entry Fee
              </label>
              <input
                type="text"
                value={entryFee}
                onChange={(e) => setEntryFee(e.target.value)}
                className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Prize / Reward
              </label>
              <input
                type="text"
                value={prizePool}
                onChange={(e) => setPrizePool(e.target.value)}
                className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full text-xs rounded-lg bg-secondary border border-border p-3 text-foreground focus:border-primary focus:outline-none"
            />
          </div>

          <div className="pt-4 border-t border-border flex items-center justify-between">
            <button
              type="button"
              onClick={handleDelete}
              disabled={isDeleting}
              className="px-3.5 py-2 rounded-lg text-xs font-bold text-destructive hover:bg-destructive/10 border border-destructive/20 flex items-center gap-1.5 transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {isDeleting ? 'Deleting...' : 'Delete'}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-bold border border-border hover:bg-secondary text-muted-foreground transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 rounded-lg text-xs font-bold bg-primary text-primary-foreground shadow hover:bg-primary/90 transition flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                {isSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
