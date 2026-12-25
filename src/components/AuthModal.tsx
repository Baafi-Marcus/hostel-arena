'use client';

import React, { useState } from 'react';
import {
  X,
  Trophy,
  CheckCircle2,
  AlertCircle,
  UserCheck,
  Gamepad2,
  Lock,
  User,
  Flag,
  Eye,
  EyeOff,
  KeyRound,
  FileText,
  Sparkles,
} from 'lucide-react';
import { FC_TEAMS } from '@/lib/teams';
import { TermsModal } from '@/components/TermsModal';

interface AuthModalProps {
  isOpen: boolean;
  initialMode?: 'login' | 'register';
  onClose: () => void;
  onSuccess: (user: Record<string, unknown>) => void;
}

export function AuthModal({
  isOpen,
  initialMode = 'login',
  onClose,
  onSuccess,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);

  // Registration state (all fields optional except Display Name)
  const [regName, setRegName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [regFavoriteTeam, setRegFavoriteTeam] = useState('');
  const [isFullTermsModalOpen, setIsFullTermsModalOpen] = useState(false);

  // Login state
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // UI state
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!regName.trim()) {
      setErrorMsg('Please enter your player name.');
      return;
    }

    if (regPassword.trim().length > 0 && regPassword.trim().length < 4) {
      setErrorMsg('If setting a password, it must be at least 4 characters.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: regName.trim(),
          username: regUsername.trim() || undefined,
          password: regPassword.trim() || undefined,
          favoriteTeam: regFavoriteTeam || undefined,
          termsAccepted: true,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create player profile');
      }

      setSuccessMsg(data.message || 'Player profile created!');
      setTimeout(() => {
        onSuccess(data.user);
        onClose();
      }, 700);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create player profile');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!loginIdentifier.trim()) {
      setErrorMsg('Please enter your Player Name or Gamer Tag.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: loginIdentifier,
          password: loginPassword,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Sign in failed');
      }

      setSuccessMsg(`Welcome back, ${data.user.name}!`);
      setTimeout(() => {
        onSuccess(data.user);
        onClose();
      }, 600);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-sm p-3 sm:p-4 flex min-h-full items-start sm:items-center justify-center">
      <div className="relative w-full max-w-lg rounded-2xl bg-card border border-border shadow-2xl my-auto max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 pb-3 border-b border-border shrink-0 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-xl tracking-wide uppercase">
                {mode === 'register' ? 'Optional Player Profile' : 'Player Sign In (Optional)'}
              </h2>
              <p className="text-xs text-muted-foreground">
                No account required — you can browse everything as a guest or sign in optionally.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Guest Continue Banner */}
        <div className="px-4 sm:px-5 pt-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 px-3 rounded-lg border border-primary/30 bg-primary/10 text-primary text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-primary/15 transition"
          >
            <Sparkles className="w-3.5 h-3.5" /> Continue as Guest (View All Leagues, Tournaments &amp; Rankings)
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="px-4 sm:px-5 pt-3 shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 bg-secondary/60 rounded-lg border border-border/60">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`py-2 text-xs font-bold rounded-md transition ${
                mode === 'login'
                  ? 'bg-primary text-primary-foreground shadow'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className={`py-2 text-xs font-bold rounded-md transition ${
                mode === 'register'
                  ? 'bg-primary text-primary-foreground shadow'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Create Profile (Optional)
            </button>
          </div>
        </div>

        {/* Scrollable Form Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 pt-3 space-y-3.5">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-destructive/15 border border-destructive/30 text-xs text-destructive flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-400 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {mode === 'register' ? (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                    <User className="w-3.5 h-3.5 text-primary" /> Player Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Alex striker"
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                    <Gamepad2 className="w-3.5 h-3.5 text-primary" /> Gamer Tag <span className="text-[10px] opacity-70">(optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Optional handle or EA ID"
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <KeyRound className="w-3.5 h-3.5 text-primary" /> Password <span className="text-[10px] opacity-70">(optional)</span>
                  </span>
                  <span className="text-[10px] text-muted-foreground">Leave blank for quick sign-in</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Optional password (min 4 chars)"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 pr-9 text-foreground focus:border-primary focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                  <Flag className="w-3.5 h-3.5 text-primary" /> Favorite Team <span className="text-[10px] opacity-70">(optional)</span>
                </label>
                <select
                  value={regFavoriteTeam}
                  onChange={(e) => setRegFavoriteTeam(e.target.value)}
                  className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                >
                  <option value="">No preference / Decide later</option>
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

              <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
                <span>Fair play rules apply in all arena matches.</span>
                <button
                  type="button"
                  onClick={() => setIsFullTermsModalOpen(true)}
                  className="text-primary hover:underline font-semibold flex items-center gap-1"
                >
                  <FileText className="w-3 h-3" /> Arena Guidelines
                </button>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider bg-primary text-primary-foreground hover:bg-primary/90 transition shadow flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading ? (
                  <span>Creating Profile...</span>
                ) : (
                  <>
                    <UserCheck className="w-4 h-4" /> Create Optional Profile
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                  <Gamepad2 className="w-3.5 h-3.5 text-primary" /> Player Name or Gamer Tag
                </label>
                <input
                  type="text"
                  required
                  placeholder="Enter your name or gamer tag"
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 text-foreground focus:border-primary focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5 text-primary" /> Password <span className="text-[10px] opacity-70">(if set)</span>
                </label>
                <div className="relative">
                  <input
                    type={showLoginPassword ? 'text' : 'password'}
                    placeholder="Leave blank if your profile has no password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="w-full text-xs rounded-lg bg-secondary border border-border px-3 py-2 pr-9 text-foreground focus:border-primary focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword(!showLoginPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider bg-primary text-primary-foreground hover:bg-primary/90 transition shadow flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading ? (
                  <span>Signing in...</span>
                ) : (
                  <>
                    <Lock className="w-4 h-4" /> Sign In
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>

      <TermsModal
        isOpen={isFullTermsModalOpen}
        onClose={() => setIsFullTermsModalOpen(false)}
      />
    </div>
  );
}
