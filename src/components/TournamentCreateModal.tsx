'use client';

import React, { useState, useEffect } from 'react';
import { X, Trophy, Shield, Award, Clock, AlertCircle, Layers } from 'lucide-react';
import { CompetitionType } from '@/types';

interface TournamentCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (newTournament: any) => void;
  currentUserId: number;
  initialType?: CompetitionType;
}

const AVAILABLE_TROPHIES = [
  { label: 'Champions Cup', url: '/UEFA-Champions-League-Trophy-Cup-44187.png' },
  { label: "Ballon d'Or", url: '/Ballon-dOr-Trophy-78415.png' },
  { label: 'Golden Crown', url: '/Kings-League-Golden-Crown-7845498.png' },
  { label: 'Gold Cup', url: '/CONCACAF-Gold-Cup-Trophy-77.png' },
  { label: 'Asian Cup', url: '/AFC-Asian-Cup-Trophy-61.png' },
];

export function TournamentCreateModal({
  isOpen,
  onClose,
  onCreated,
  currentUserId,
  initialType = 'TOURNAMENT',
}: TournamentCreateModalProps) {
  const [competitionType, setCompetitionType] = useState<CompetitionType>(initialType);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [selectedTrophy, setSelectedTrophy] = useState(AVAILABLE_TROPHIES[0].url);
  const [format, setFormat] = useState(
    initialType === 'LEAGUE' ? 'LEAGUE' : 'SINGLE_ELIMINATION'
  );
  const [maxParticipants, setMaxParticipants] = useState(initialType === 'LEAGUE' ? 10 : 8);
  const [minParticipants, setMinParticipants] = useState(2);
  const [teamSelectionRule, setTeamSelectionRule] = useState('EXCLUSIVE');
  const [entryFee, setEntryFee] = useState('Free');
  const [prizePool, setPrizePool] = useState('Champion Trophy');
  const [initialStatus, setInitialStatus] = useState<'DRAFT' | 'REGISTRATION_OPEN'>('DRAFT');

  // Rules Engine
  const [legs, setLegs] = useState<1 | 2>(1);
  const [groupCount, setGroupCount] = useState(2);
  const [advancePerGroup, setAdvancePerGroup] = useState(2);
  const [halfDuration, setHalfDuration] = useState(6);
  const [extraTime, setExtraTime] = useState<'NONE' | 'CLASSIC' | 'GOLDEN_GOAL'>('CLASSIC');
  const [penaltiesEnabled, setPenaltiesEnabled] = useState(true);
  const [pointsWin, setPointsWin] = useState(3);
  const [pointsDraw, setPointsDraw] = useState(1);
  const [pointsLoss, setPointsLoss] = useState(0);
  const [tiebreaker, setTiebreaker] = useState<'GD_THEN_GF' | 'H2H_THEN_GD'>('GD_THEN_GF');
  const [seasonLabel, setSeasonLabel] = useState('Season 1');
  const [difficulty, setDifficulty] = useState('LEGENDARY');
  const [customNotes, setCustomNotes] = useState('Standard competitive rules apply.');

  const [activeTab, setActiveTab] = useState<'basics' | 'rules' | 'prizes'>('basics');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCompetitionType(initialType);
      setFormat(initialType === 'LEAGUE' ? 'LEAGUE' : 'SINGLE_ELIMINATION');
      setLegs(initialType === 'LEAGUE' ? 1 : 1);
      setMaxParticipants(initialType === 'LEAGUE' ? 10 : 8);
      setErrorMessage(null);
      setActiveTab('basics');
    }
  }, [isOpen, initialType]);

  if (!isOpen) return null;

  const handleTypeSwitch = (nextType: CompetitionType) => {
    setCompetitionType(nextType);
    if (nextType === 'LEAGUE') {
      setFormat('LEAGUE');
      setMaxParticipants(10);
      setLegs(1);
    } else {
      setFormat('SINGLE_ELIMINATION');
      setMaxParticipants(8);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMessage('Competition title is required');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    const effectiveFormat =
      competitionType === 'LEAGUE'
        ? legs === 2
          ? 'HOME_AWAY'
          : 'LEAGUE'
        : format;

    const rulesObject = {
      competitionType,
      legs,
      groupCount: effectiveFormat === 'GROUP_TO_KNOCKOUT' ? groupCount : undefined,
      advancePerGroup: effectiveFormat === 'GROUP_TO_KNOCKOUT' ? advancePerGroup : undefined,
      halfDurationMinutes: halfDuration,
      extraTime: competitionType === 'LEAGUE' ? 'NONE' : extraTime,
      penaltiesEnabled: competitionType === 'LEAGUE' ? false : penaltiesEnabled,
      pointsWin: competitionType === 'LEAGUE' || effectiveFormat === 'GROUP_TO_KNOCKOUT' ? pointsWin : undefined,
      pointsDraw: competitionType === 'LEAGUE' || effectiveFormat === 'GROUP_TO_KNOCKOUT' ? pointsDraw : undefined,
      pointsLoss: competitionType === 'LEAGUE' || effectiveFormat === 'GROUP_TO_KNOCKOUT' ? pointsLoss : undefined,
      tiebreaker,
      seasonLabel: competitionType === 'LEAGUE' ? seasonLabel : undefined,
      difficulty,
      customNotes,
    };

    try {
      const res = await fetch('/api/tournaments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description,
          competitionType,
          bannerUrl: selectedTrophy,
          format: effectiveFormat,
          status: initialStatus,
          maxParticipants,
          minParticipants,
          teamSelectionRule,
          entryFee,
          prizePool,
          adminId: currentUserId,
          rules: rulesObject,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create competition');
      }

      setTitle('');
      setDescription('');
      onCreated(data.tournament);
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95">
        {/* Header */}
        <div className="p-5 border-b border-border flex items-center justify-between bg-secondary/30">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-primary/20 border border-primary/40 flex items-center justify-center text-primary shadow-sm">
              {competitionType === 'LEAGUE' ? <Layers className="w-5 h-5" /> : <Trophy className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="font-display text-xl tracking-wide">
                {competitionType === 'LEAGUE' ? 'Create League Studio' : 'Create Tournament Studio'}
              </h2>
              <p className="text-xs text-muted-foreground">
                Create a tournament or league first, then add players directly — no player accounts needed.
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

        {/* Competition Type Switcher */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-secondary/70 border border-border">
            <button
              type="button"
              onClick={() => handleTypeSwitch('TOURNAMENT')}
              className={`py-2 px-3 rounded-md text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition ${
                competitionType === 'TOURNAMENT'
                  ? 'bg-primary text-primary-foreground shadow'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" /> Tournament / Cup
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('LEAGUE')}
              className={`py-2 px-3 rounded-md text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition ${
                competitionType === 'LEAGUE'
                  ? 'bg-primary text-primary-foreground shadow'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Layers className="w-3.5 h-3.5" /> League / Season
            </button>
          </div>
        </div>

        {/* Tab navigation */}
        <div className="flex border-b border-border px-5 pt-2 bg-card/60 gap-4 text-xs font-bold uppercase tracking-wider">
          <button
            type="button"
            onClick={() => setActiveTab('basics')}
            className={`py-3 border-b-2 transition ${
              activeTab === 'basics'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            1. Competition Setup
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rules')}
            className={`py-3 border-b-2 transition ${
              activeTab === 'rules'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            2. Match &amp; Rules Engine
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('prizes')}
            className={`py-3 border-b-2 transition ${
              activeTab === 'prizes'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            3. Launch &amp; Prizes
          </button>
        </div>

        {errorMessage && (
          <div className="m-4 p-3 rounded-lg bg-destructive/15 border border-destructive/30 text-destructive text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {/* TAB 1: BASICS */}
          {activeTab === 'basics' && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {competitionType === 'LEAGUE' ? 'League Title *' : 'Tournament Title *'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    competitionType === 'LEAGUE'
                      ? 'e.g. Footy Arena Premier League Season 1'
                      : 'e.g. Footy Arena Champions Cup'
                  }
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full text-sm rounded-lg bg-secondary border border-border px-3.5 py-2.5 text-foreground focus:border-primary focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Description
                </label>
                <textarea
                  rows={2}
                  placeholder="Football gaming competition overview, matchday schedule, or rules summary..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full text-xs rounded-lg bg-secondary border border-border p-3 text-foreground focus:border-primary focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {competitionType === 'TOURNAMENT' ? (
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Tournament Format
                    </label>
                    <select
                      value={format}
                      onChange={(e) => setFormat(e.target.value)}
                      className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2.5 text-foreground focus:border-primary focus:outline-none font-medium"
                    >
                      <option value="SINGLE_ELIMINATION">Single Elimination (Knockout Cup)</option>
                      <option value="GROUP_TO_KNOCKOUT">Group Stage + Knockout Bracket</option>
                      <option value="DOUBLE_ELIMINATION">Double Elimination</option>
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      League Schedule Format
                    </label>
                    <select
                      value={legs}
                      onChange={(e) => {
                        const val = Number(e.target.value) as 1 | 2;
                        setLegs(val);
                        setFormat(val === 2 ? 'HOME_AWAY' : 'LEAGUE');
                      }}
                      className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2.5 text-foreground focus:border-primary focus:outline-none font-medium"
                    >
                      <option value={1}>Single Round-Robin (Play everyone once)</option>
                      <option value={2}>Home &amp; Away League (Play everyone twice)</option>
                    </select>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Club Selection Rule
                  </label>
                  <select
                    value={teamSelectionRule}
                    onChange={(e) => setTeamSelectionRule(e.target.value)}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2.5 text-foreground focus:border-primary focus:outline-none font-medium"
                  >
                    <option value="EXCLUSIVE">Exclusive (1 player per club)</option>
                    <option value="OPEN">Open (Multiple players can pick same club)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Max Player Capacity
                  </label>
                  <input
                    type="number"
                    min="2"
                    max="64"
                    value={maxParticipants}
                    onChange={(e) => setMaxParticipants(Number(e.target.value) || 8)}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2.5 text-foreground focus:border-primary focus:outline-none font-medium"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Min Players to Generate Fixtures
                  </label>
                  <select
                    value={minParticipants}
                    onChange={(e) => setMinParticipants(Number(e.target.value))}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2.5 text-foreground focus:border-primary focus:outline-none font-medium"
                  >
                    <option value={2}>2 Players</option>
                    <option value={4}>4 Players</option>
                    <option value={6}>6 Players</option>
                    <option value={8}>8 Players</option>
                    <option value={16}>16 Players</option>
                  </select>
                </div>
              </div>

              {/* Trophy Artwork Picker */}
              <div className="space-y-2 pt-1">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Select Official Trophy Icon
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {AVAILABLE_TROPHIES.map((trophy) => (
                    <button
                      key={trophy.url}
                      type="button"
                      onClick={() => setSelectedTrophy(trophy.url)}
                      className={`p-2 rounded-lg border flex flex-col items-center gap-1.5 transition ${
                        selectedTrophy === trophy.url
                          ? 'border-primary bg-primary/10 shadow-sm'
                          : 'border-border bg-secondary/50 hover:bg-secondary'
                      }`}
                    >
                      <img src={trophy.url} alt={trophy.label} className="w-8 h-8 object-contain" />
                      <span className="text-[10px] font-semibold text-center truncate w-full">{trophy.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: RULES */}
          {activeTab === 'rules' && (
            <div className="space-y-4">
              <div className="p-3 rounded-lg bg-primary/10 border border-primary/20 text-xs text-primary flex items-start gap-2">
                <Shield className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {competitionType === 'LEAGUE'
                    ? 'League standings, matchdays, goal difference, and points are calculated automatically as results are recorded.'
                    : 'Fixtures, group tables, and knockout brackets adapt automatically to your chosen competition rules.'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Match Legs
                  </label>
                  <select
                    value={legs}
                    onChange={(e) => setLegs(Number(e.target.value) as 1 | 2)}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2.5 text-foreground focus:border-primary focus:outline-none"
                  >
                    <option value={1}>Single Leg (1 Match)</option>
                    <option value={2}>Two-Legged (Home &amp; Away)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Half Duration
                  </label>
                  <select
                    value={halfDuration}
                    onChange={(e) => setHalfDuration(Number(e.target.value))}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2.5 text-foreground focus:border-primary focus:outline-none"
                  >
                    <option value={4}>4 Minutes</option>
                    <option value={5}>5 Minutes</option>
                    <option value={6}>6 Minutes (Standard)</option>
                    <option value={8}>8 Minutes</option>
                    <option value={10}>10 Minutes</option>
                  </select>
                </div>
              </div>

              {(competitionType === 'LEAGUE' || format === 'GROUP_TO_KNOCKOUT') && (
                <div className="grid grid-cols-3 gap-3 p-3 rounded-lg bg-secondary/50 border border-border">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase text-muted-foreground">Win Pts</label>
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={pointsWin}
                      onChange={(e) => setPointsWin(Number(e.target.value) || 3)}
                      className="w-full text-xs rounded bg-card border border-border px-3 py-2 text-foreground"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase text-muted-foreground">Draw Pts</label>
                    <input
                      type="number"
                      min="0"
                      max="5"
                      value={pointsDraw}
                      onChange={(e) => setPointsDraw(Number(e.target.value) || 0)}
                      className="w-full text-xs rounded bg-card border border-border px-3 py-2 text-foreground"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase text-muted-foreground">
                      {competitionType === 'LEAGUE' ? 'Season Label' : 'Tiebreaker'}
                    </label>
                    {competitionType === 'LEAGUE' ? (
                      <input
                        type="text"
                        value={seasonLabel}
                        onChange={(e) => setSeasonLabel(e.target.value)}
                        className="w-full text-xs rounded bg-card border border-border px-3 py-2 text-foreground"
                      />
                    ) : (
                      <select
                        value={tiebreaker}
                        onChange={(e) => setTiebreaker(e.target.value as any)}
                        className="w-full text-xs rounded bg-card border border-border px-2 py-2 text-foreground"
                      >
                        <option value="GD_THEN_GF">Goal Diff → GF</option>
                        <option value="H2H_THEN_GD">Head-to-Head → GD</option>
                      </select>
                    )}
                  </div>
                </div>
              )}

              {competitionType === 'TOURNAMENT' && format === 'GROUP_TO_KNOCKOUT' && (
                <div className="grid grid-cols-2 gap-4 p-3 rounded-lg bg-secondary/50 border border-border">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Number of Groups
                    </label>
                    <select
                      value={groupCount}
                      onChange={(e) => setGroupCount(Number(e.target.value))}
                      className="w-full text-xs rounded bg-card border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                    >
                      <option value={2}>2 Groups (A &amp; B)</option>
                      <option value={4}>4 Groups (A, B, C, D)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Advancing per Group
                    </label>
                    <select
                      value={advancePerGroup}
                      onChange={(e) => setAdvancePerGroup(Number(e.target.value))}
                      className="w-full text-xs rounded bg-card border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                    >
                      <option value={1}>Top 1 Advances</option>
                      <option value={2}>Top 2 Advance</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {competitionType === 'TOURNAMENT' && (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Extra Time
                      </label>
                      <select
                        value={extraTime}
                        onChange={(e) => setExtraTime(e.target.value as any)}
                        className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2.5 text-foreground focus:border-primary focus:outline-none"
                      >
                        <option value="CLASSIC">Classic Extra Time</option>
                        <option value="GOLDEN_GOAL">Golden Goal</option>
                        <option value="NONE">Direct to Penalties</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Penalties
                      </label>
                      <select
                        value={penaltiesEnabled ? 'yes' : 'no'}
                        onChange={(e) => setPenaltiesEnabled(e.target.value === 'yes')}
                        className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2.5 text-foreground focus:border-primary focus:outline-none"
                      >
                        <option value="yes">Enabled</option>
                        <option value="no">Disabled</option>
                      </select>
                    </div>
                  </>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Difficulty
                  </label>
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value)}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2.5 text-foreground focus:border-primary focus:outline-none"
                  >
                    <option value="LEGENDARY">Legendary</option>
                    <option value="WORLD_CLASS">World Class</option>
                    <option value="ULTIMATE">Ultimate</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Special Rules / Notes
                </label>
                <textarea
                  rows={2}
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                  className="w-full text-xs rounded-lg bg-secondary border border-border p-3 text-foreground focus:border-primary focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* TAB 3: PRIZES & LAUNCH */}
          {activeTab === 'prizes' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Entry Fee (optional)
                  </label>
                  <input
                    type="text"
                    value={entryFee}
                    onChange={(e) => setEntryFee(e.target.value)}
                    placeholder="e.g. Free"
                    className="w-full text-sm rounded-lg bg-secondary border border-border px-3.5 py-2.5 text-foreground focus:border-primary focus:outline-none"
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
                    placeholder="e.g. Champion Trophy"
                    className="w-full text-sm rounded-lg bg-secondary border border-border px-3.5 py-2.5 text-foreground focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Initial Visibility
                </label>
                <select
                  value={initialStatus}
                  onChange={(e) => setInitialStatus(e.target.value as any)}
                  className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2.5 text-foreground focus:border-primary focus:outline-none font-semibold"
                >
                  <option value="DRAFT">DRAFT — Admin adds players directly before opening</option>
                  <option value="REGISTRATION_OPEN">REGISTRATION_OPEN — Admin adds players &amp; signed-in players can apply</option>
                </select>
              </div>

              <div className="p-4 rounded-lg bg-secondary/40 border border-border space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
                  <Award className="w-4 h-4" /> Next Step After Creation
                </div>
                <p className="text-xs text-muted-foreground">
                  Right after saving, you&apos;ll go straight to the <strong>Player Roster Manager</strong> where you can add players by name (no account required) and generate fixtures!
                </p>
              </div>
            </div>
          )}

          {/* Footer Controls */}
          <div className="flex items-center justify-between pt-4 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-bold border border-border hover:bg-secondary text-muted-foreground transition"
            >
              Cancel
            </button>

            <div className="flex items-center gap-2">
              {activeTab !== 'basics' && (
                <button
                  type="button"
                  onClick={() => setActiveTab(activeTab === 'prizes' ? 'rules' : 'basics')}
                  className="px-4 py-2 rounded-lg text-xs font-bold border border-border hover:bg-secondary transition"
                >
                  Previous
                </button>
              )}

              {activeTab !== 'prizes' ? (
                <button
                  type="button"
                  onClick={() => setActiveTab(activeTab === 'basics' ? 'rules' : 'prizes')}
                  className="px-5 py-2 rounded-lg text-xs font-bold bg-primary text-primary-foreground shadow hover:bg-primary/90 transition"
                >
                  Next Step →
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-2 rounded-lg text-xs font-bold bg-primary text-primary-foreground shadow hover:bg-primary/90 transition flex items-center gap-2"
                >
                  {isSubmitting
                    ? 'Creating...'
                    : competitionType === 'LEAGUE'
                    ? 'Create League & Add Players'
                    : 'Create Tournament & Add Players'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
