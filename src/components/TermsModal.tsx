'use client';

import React from 'react';
import { X, Shield, CheckCircle2, Scale } from 'lucide-react';

interface TermsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAccept?: () => void;
}

export function TermsModal({ isOpen, onClose, onAccept }: TermsModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-4 overflow-y-auto">
      <div className="relative w-full max-w-2xl rounded-2xl bg-card border border-border shadow-2xl my-auto max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-border flex items-center justify-between shrink-0 bg-secondary/30">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-xl tracking-wide uppercase">
                Competition Rules &amp; Fair Play Guidelines
              </h2>
              <p className="text-xs text-muted-foreground">
                FOOTY ARENA · Official Football Gaming Guidelines
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 text-xs text-muted-foreground leading-relaxed">
          <div className="p-3.5 rounded-xl bg-primary/10 border border-primary/25 text-foreground space-y-1">
            <div className="font-bold flex items-center gap-1.5 text-primary text-xs uppercase tracking-wider">
              <Shield className="w-4 h-4" /> Fair Play Commitment
            </div>
            <p className="text-[11px] text-muted-foreground">
              FOOTY ARENA hosts competitive football gaming leagues and knockout tournaments. Creating an account is optional—admins can enter players directly into any competition.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="font-display text-sm uppercase tracking-wide text-foreground flex items-center gap-2">
              <span className="w-6 h-6 rounded-md bg-secondary text-primary font-bold flex items-center justify-center text-xs">
                1
              </span>
              Match Settings &amp; Competitive Integrity
            </h3>
            <ul className="list-disc pl-5 space-y-1">
              <li>All matches follow the half length, extra time, penalty, and leg settings chosen by the Competition Admin.</li>
              <li>Pausing during active open play or opponent attacks is not allowed. Pause only when the ball is out of play.</li>
              <li>Using unapproved custom sliders, exploits, or intentional disconnects results in a forfeit or rematch at Admin discretion.</li>
            </ul>
          </div>

          <div className="space-y-2">
            <h3 className="font-display text-sm uppercase tracking-wide text-foreground flex items-center gap-2">
              <span className="w-6 h-6 rounded-md bg-secondary text-primary font-bold flex items-center justify-center text-xs">
                2
              </span>
              Leagues, Tiebreakers &amp; Bracket Progression
            </h3>
            <ul className="list-disc pl-5 space-y-1">
              <li>League standings are ordered by Points, Goal Difference (GD), and Goals For (GF) unless otherwise specified by the Admin.</li>
              <li>Knockout ties advance winners automatically to the next stage once the Admin records the official score.</li>
            </ul>
          </div>

          <div className="space-y-2">
            <h3 className="font-display text-sm uppercase tracking-wide text-foreground flex items-center gap-2">
              <span className="w-6 h-6 rounded-md bg-secondary text-primary font-bold flex items-center justify-center text-xs">
                3
              </span>
              Official Scoring &amp; Sportsmanship
            </h3>
            <ul className="list-disc pl-5 space-y-1">
              <li>Competition Admins record official scores and resolve any match disputes.</li>
              <li>Respect fellow competitors, equipment, and match schedules at all times.</li>
            </ul>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 sm:p-5 border-t border-border flex items-center justify-between gap-3 bg-secondary/30 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold border border-border hover:bg-secondary transition"
          >
            Close
          </button>

          {onAccept && (
            <button
              type="button"
              onClick={() => {
                onAccept();
                onClose();
              }}
              className="px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider bg-primary text-primary-foreground hover:bg-primary/90 transition shadow flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" /> Got It
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
