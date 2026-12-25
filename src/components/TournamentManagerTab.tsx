'use client';

import React, { useState } from 'react';
import { Trophy, PlusCircle, Edit, Trash2, UserPlus, Layers } from 'lucide-react';
import { isLeagueFormat, parseCompetitionRules } from '@/lib/tournament-engine';
import { Tournament } from '@/types';

interface TournamentManagerTabProps {
  tournaments: Tournament[];
  onOpenCreate: (type?: 'TOURNAMENT' | 'LEAGUE') => void;
  onOpenEdit: (tournament: Tournament) => void;
  onOpenReview: (tournamentId: number) => void;
  onSelectTournament: (tournament: Tournament) => void;
  onDeleteTournament: (tournamentId: number) => void;
}

export function TournamentManagerTab({
  tournaments,
  onOpenCreate,
  onOpenEdit,
  onOpenReview,
  onSelectTournament,
  onDeleteTournament,
}: TournamentManagerTabProps) {
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'TOURNAMENT' | 'LEAGUE'>('ALL');

  const filtered = tournaments.filter((t) => {
    const league = isLeagueFormat(t.format, t.rules);
    if (typeFilter === 'LEAGUE') return league;
    if (typeFilter === 'TOURNAMENT') return !league;
    return true;
  });

  const handleDeleteClick = async (t: Tournament) => {
    if (!confirm(`Delete "${t.title}" and all its players/fixtures?`)) return;
    const res = await fetch(`/api/tournaments/${t.id}`, { method: 'DELETE' });
    if (res.ok) {
      onDeleteTournament(t.id);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'IN_PROGRESS':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-primary/20 text-primary uppercase tracking-wider border border-primary/30">
            Live
          </span>
        );
      case 'REGISTRATION_OPEN':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-400 uppercase tracking-wider border border-emerald-500/30">
            Open
          </span>
        );
      case 'DRAFT':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-secondary text-muted-foreground uppercase tracking-wider border border-border">
            Draft
          </span>
        );
      case 'COMPLETED':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-400 uppercase tracking-wider border border-amber-500/30">
            Completed
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-secondary text-foreground uppercase tracking-wider">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl tracking-wide flex items-center gap-2">
            <Trophy className="h-6 w-6 text-primary" />
            Tournaments &amp; Leagues Center
          </h2>
          <p className="text-xs text-muted-foreground">
            Create tournaments or leagues, add players directly, and launch fixtures.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onOpenCreate('TOURNAMENT')}
            className="inline-flex items-center gap-1.5 text-xs font-bold bg-primary text-primary-foreground px-4 py-2.5 rounded-lg shadow hover:bg-primary/90 transition"
          >
            <PlusCircle className="w-4 h-4" /> New Tournament
          </button>
          <button
            onClick={() => onOpenCreate('LEAGUE')}
            className="inline-flex items-center gap-1.5 text-xs font-bold bg-accent text-accent-foreground px-4 py-2.5 rounded-lg shadow hover:bg-accent/90 transition"
          >
            <Layers className="w-4 h-4" /> New League
          </button>
        </div>
      </div>

      {/* Type Filter */}
      <div className="flex rounded-lg bg-secondary p-1 border border-border text-xs font-bold w-fit">
        <button
          onClick={() => setTypeFilter('ALL')}
          className={`px-3 py-1.5 rounded-md transition ${
            typeFilter === 'ALL' ? 'bg-primary text-primary-foreground shadow' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          All ({tournaments.length})
        </button>
        <button
          onClick={() => setTypeFilter('TOURNAMENT')}
          className={`px-3 py-1.5 rounded-md transition ${
            typeFilter === 'TOURNAMENT' ? 'bg-primary text-primary-foreground shadow' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          Tournaments ({tournaments.filter((t) => !isLeagueFormat(t.format, t.rules)).length})
        </button>
        <button
          onClick={() => setTypeFilter('LEAGUE')}
          className={`px-3 py-1.5 rounded-md transition ${
            typeFilter === 'LEAGUE' ? 'bg-primary text-primary-foreground shadow' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          Leagues ({tournaments.filter((t) => isLeagueFormat(t.format, t.rules)).length})
        </button>
      </div>

      {/* Competitions Grid */}
      {filtered.length === 0 ? (
        <div className="p-10 text-center rounded-xl border border-dashed border-border bg-card/40 space-y-2">
          <Trophy className="w-9 h-9 text-muted-foreground/50 mx-auto" />
          <div className="font-semibold text-sm">No competitions yet</div>
          <p className="text-xs text-muted-foreground">
            Click &quot;New Tournament&quot; or &quot;New League&quot; above to create one and add players.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((t) => {
            const parsedRules = parseCompetitionRules(t.rules);
            const isLeague = isLeagueFormat(t.format, t.rules);

            return (
              <div
                key={t.id}
                onClick={() => onSelectTournament(t)}
                className="rounded-xl border border-border bg-card p-5 space-y-4 hover:border-primary/50 transition shadow-sm flex flex-col justify-between cursor-pointer"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {t.bannerUrl ? (
                        <img src={t.bannerUrl} alt="Trophy" className="w-10 h-10 object-contain shrink-0" />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-secondary flex items-center justify-center text-primary font-bold shrink-0">
                          {isLeague ? <Layers className="w-5 h-5" /> : <Trophy className="w-5 h-5" />}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="font-display text-lg tracking-wide leading-tight line-clamp-1">
                          {t.title}
                        </h3>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-primary mt-0.5">
                          {isLeague ? 'LEAGUE' : 'TOURNAMENT'} · #{t.id}
                        </div>
                      </div>
                    </div>
                    <div>{getStatusBadge(t.status)}</div>
                  </div>

                  <p className="text-xs text-muted-foreground line-clamp-2">
                    {t.description || 'No description provided.'}
                  </p>

                  <div className="text-xs space-y-1.5 p-3 rounded-lg bg-secondary/40 border border-border/70">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Format:</span>
                      <strong className="text-foreground">{t.format}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Roster:</span>
                      <strong className="text-primary">
                        {t.approvedParticipantsCount || t.currentParticipantsCount || 0} / {t.maxParticipants} Players
                      </strong>
                    </div>
                    {(t.pendingParticipantsCount ?? 0) > 0 && (
                      <div className="flex justify-between text-amber-400 font-bold">
                        <span>Pending Review:</span>
                        <span>{t.pendingParticipantsCount} request(s)</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Legs:</span>
                      <span className="text-foreground font-semibold">
                        {parsedRules.legs === 2 ? 'Home & Away (2 Legs)' : 'Single Match (1 Leg)'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Prize:</span>
                      <span className="text-emerald-400 font-bold">{t.prizePool || 'Trophy'}</span>
                    </div>
                  </div>
                </div>

                <div
                  className="pt-3 border-t border-border flex items-center justify-between gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    onClick={() => onOpenReview(t.id)}
                    className="px-3 py-1.5 rounded-lg border border-primary/30 bg-primary/10 text-primary text-xs font-bold hover:bg-primary/20 transition flex items-center gap-1"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Add / Manage Players
                    {(t.pendingParticipantsCount ?? 0) > 0 && (
                      <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-amber-400 text-black font-extrabold">
                        {t.pendingParticipantsCount}
                      </span>
                    )}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => onOpenEdit(t)}
                      className="p-1.5 rounded-lg border border-border hover:bg-secondary text-muted-foreground hover:text-foreground text-xs font-semibold"
                      title="Edit Competition"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteClick(t)}
                      className="p-1.5 rounded-lg border border-destructive/20 hover:bg-destructive/10 text-destructive text-xs font-semibold"
                      title="Delete Competition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
