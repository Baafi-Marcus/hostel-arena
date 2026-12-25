'use client';

import React, { useState } from 'react';
import { Users, UserPlus, Trash2, Edit2, Check, X, Shield } from 'lucide-react';
import { User } from '@/types';
import { FC_TEAMS } from '@/lib/teams';

interface PlayersManagerTabProps {
  users: User[];
  onRefresh: () => Promise<void> | void;
}

export function PlayersManagerTab({ users, onRefresh }: PlayersManagerTabProps) {
  const [newName, setNewName] = useState('');
  const [newTeam, setNewTeam] = useState('');
  const [adding, setAdding] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editElo, setEditElo] = useState<number>(1200);
  const [editTeam, setEditTeam] = useState('');
  const [savingId, setSavingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const handleAddPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setAdding(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          favoriteTeam: newTeam || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add player');
      setNewName('');
      setNewTeam('');
      setFeedback({ text: `Player "${data.user.name}" added.`, type: 'success' });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({
        text: err instanceof Error ? err.message : 'Failed to add player',
        type: 'error',
      });
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (u: User) => {
    setEditingId(u.id);
    setEditName(u.name);
    setEditElo(u.eloRating || 1200);
    setEditTeam(u.favoriteTeam || '');
  };

  const saveEdit = async (userId: number) => {
    setSavingId(userId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName.trim(),
          eloRating: Number(editElo) || 1200,
          favoriteTeam: editTeam,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update player');
      setEditingId(null);
      setFeedback({ text: 'Player profile updated.', type: 'success' });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({
        text: err instanceof Error ? err.message : 'Update failed',
        type: 'error',
      });
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (u: User) => {
    if (!confirm(`Delete player "${u.name}" globally? This also removes their competition entries and matches.`)) {
      return;
    }
    setDeletingId(u.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/users/${u.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete player');
      setFeedback({ text: `Player "${u.name}" removed.`, type: 'success' });
      await onRefresh();
    } catch (err: unknown) {
      setFeedback({
        text: err instanceof Error ? err.message : 'Delete failed',
        type: 'error',
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl tracking-wide flex items-center gap-2">
          <Users className="h-6 w-6 text-primary" />
          Global Players Directory
        </h2>
        <p className="text-xs text-muted-foreground">
          Create, rename, adjust ELO, or remove players across all leagues and tournaments.
        </p>
      </div>

      {/* Add Player Form */}
      <form
        onSubmit={handleAddPlayer}
        className="p-4 rounded-xl border border-primary/30 bg-card grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end"
      >
        <div className="space-y-1">
          <label className="text-[11px] font-bold uppercase text-muted-foreground">
            Player Name *
          </label>
          <input
            type="text"
            required
            placeholder="e.g. Marcus"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-bold uppercase text-muted-foreground">
            Default Club / Team (optional)
          </label>
          <select
            value={newTeam}
            onChange={(e) => setNewTeam(e.target.value)}
            className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
          >
            <option value="">None</option>
            {FC_TEAMS.clubs.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
            {FC_TEAMS.nationalTeams.map((n) => (
              <option key={n.name} value={n.name}>
                {n.name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={adding}
          className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold shadow hover:bg-primary/90 transition flex items-center gap-1.5"
        >
          <UserPlus className="w-3.5 h-3.5" /> {adding ? 'Adding...' : 'Add Player'}
        </button>
      </form>

      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-destructive/10 border-destructive/30 text-destructive'
          }`}
        >
          <span>{feedback.text}</span>
          <button onClick={() => setFeedback(null)} className="font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {users.length === 0 ? (
        <div className="p-10 text-center rounded-xl border border-dashed border-border bg-card/40 text-xs text-muted-foreground">
          No players registered yet. Add players here or directly inside any competition roster.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="bg-secondary/60 border-b border-border uppercase font-bold text-muted-foreground tracking-wider">
              <tr>
                <th className="py-3 px-4">Player</th>
                <th className="py-3 px-4">Tag</th>
                <th className="py-3 px-4">Club</th>
                <th className="py-3 px-3 text-center">Matches</th>
                <th className="py-3 px-3 text-center">ELO</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {users.map((u) => {
                const isEditing = editingId === u.id;
                return (
                  <tr key={u.id} className="hover:bg-secondary/30 transition">
                    <td className="py-3 px-4 font-semibold text-foreground">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="rounded bg-secondary border border-border px-2 py-1 text-xs text-foreground w-full max-w-[160px]"
                        />
                      ) : (
                        u.name
                      )}
                    </td>
                    <td className="py-3 px-4 text-muted-foreground">@{u.username}</td>
                    <td className="py-3 px-4 text-muted-foreground">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editTeam}
                          onChange={(e) => setEditTeam(e.target.value)}
                          placeholder="Favorite club"
                          className="rounded bg-secondary border border-border px-2 py-1 text-xs text-foreground w-full max-w-[140px]"
                        />
                      ) : (
                        u.favoriteTeam || '—'
                      )}
                    </td>
                    <td className="py-3 px-3 text-center text-muted-foreground">
                      {u.stats?.matchesPlayed ?? 0}
                    </td>
                    <td className="py-3 px-3 text-center font-display text-base text-primary">
                      {isEditing ? (
                        <input
                          type="number"
                          value={editElo}
                          onChange={(e) => setEditElo(Number(e.target.value))}
                          className="rounded bg-secondary border border-border px-2 py-1 text-xs text-center text-foreground w-20"
                        />
                      ) : (
                        u.eloRating
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {isEditing ? (
                          <>
                            <button
                              onClick={() => saveEdit(u.id)}
                              disabled={savingId === u.id}
                              className="p-1.5 rounded bg-primary text-primary-foreground hover:bg-primary/90"
                              title="Save"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setEditingId(null)}
                              className="p-1.5 rounded border border-border hover:bg-secondary"
                              title="Cancel"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              onClick={() => startEdit(u)}
                              className="p-1.5 rounded border border-border hover:bg-secondary text-muted-foreground hover:text-foreground"
                              title="Edit Player"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDelete(u)}
                              disabled={deletingId === u.id}
                              className="p-1.5 rounded border border-destructive/20 text-destructive hover:bg-destructive/10"
                              title="Delete Player"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="p-3 rounded-lg bg-secondary/40 border border-border text-[11px] text-muted-foreground flex items-center gap-2">
        <Shield className="w-4 h-4 text-primary shrink-0" />
        <span>
          Removing a player recalculates affected league tables automatically.
        </span>
      </div>
    </div>
  );
}
