<div align="center">
  <img src="public/footy-arena-logo.jpeg" alt="FOOTY ARENA Logo" width="110" />
  <h1>FOOTY ARENA</h1>
  <p><strong>Football Gaming Leagues, Knockout Tournaments, Live Standings &amp; ELO Rankings</strong></p>
</div>

---

## Overview

**FOOTY ARENA** is a full-stack web platform built with Next.js and PostgreSQL for organizing competitive football gaming **leagues** and **knockout tournaments**.

Guests can browse live standings, matchday fixtures, knockout brackets, all-time ELO rankings, Hall of Fame honors, and head-to-head rivalries without signing in. Administrators manage competitions end-to-end from a dedicated control room—creating tournaments or leagues, adding players directly without requiring player accounts, generating randomized fixtures, and recording official scores with automatic stage progression.

---

## Key Features

### Competitions: Leagues & Tournaments
- **Leagues (`LEAGUE` / `HOME_AWAY`)**: Full single round-robin or double round-robin (Home & Away) matchday schedules with live standings (`P`, `W`, `D`, `L`, `GF`, `GA`, `GD`, `Form`, `PTS`) and automatic champion crowning on final matchday completion.
- **Knockout Cups (`SINGLE_ELIMINATION`, `DOUBLE_ELIMINATION`)**: Supports 1-leg or 2-leg aggregate ties for any participant count (powers of 2 or automatic preliminary play-in ties + byes).
- **Groups + Knockout (`GROUP_TO_KNOCKOUT`)**: Balanced snake-pot group draws, group tables, and automatic cross-seeded qualification into knockout brackets once all group matches finish.

### Randomized Draws & Automatic Progression
- **Fisher-Yates Randomized Draws**: Every fixture draw shuffles unseeded participants and matchday ordering so schedules never repeat the same static pattern.
- **Automatic Advancement**: Recording official match results automatically updates standings, calculates ELO rating changes, eliminates losing knockout sides, advances ties to the next round (`Preliminary Round` → `Quarter-Finals` → `Semi-Finals` → `Final`), and crowns champions.

### Guest-First Experience & Accountless Players
- **Open Public Access**: Visitors land directly as guests with full visibility into matchday results, league tables, brackets, rankings, and head-to-head records.
- **Admin-Managed Rosters**: Admins can add new players by name (no account required), select from existing players, or bulk-add rosters before generating fixtures.
- **Optional Player Profiles**: Players may optionally create a profile or sign in to view a personal dashboard.

### Admin Control Room (`/admin`)
- Passcode-protected setup and login for competition directors.
- Create, edit, and delete tournaments and leagues with customizable rules (legs, half duration, extra time, penalties, points, club exclusivity).
- Quick inline score entry and match notes with automatic standings, ELO, and bracket updates.

---

## Tech Stack

- **Framework**: Next.js 16 (`App Router`), React 19, TypeScript
- **Styling**: Tailwind CSS v4, `lucide-react`
- **Database & ORM**: PostgreSQL (Neon-ready) with Prisma ORM (`@prisma/orm-postgres`, `src/prisma/contract.prisma`)

---

## Project Structure

```text
src/
├── app/
│   ├── page.tsx                              # Public arena (Home, Leagues & Cups, Rankings, Hall of Fame, H2H)
│   ├── admin/page.tsx                        # Protected Admin Control Room
│   ├── layout.tsx                            # Root layout, metadata, and site icons
│   └── api/
│       ├── admin/auth/route.ts               # Admin passcode setup & login
│       ├── auth/login & register/            # Optional player sign-in & profile creation
│       ├── tournaments/                      # Competition CRUD, roster management, & draw generation
│       ├── matches/                          # Match listing, creation, & score finalization
│       ├── standings/route.ts                # Live computed league & group tables
│       ├── announcements/route.ts            # Competition announcements
│       └── users/route.ts                    # Player directory & career stats
├── components/
│   ├── TournamentCreateModal.tsx             # Tournament & League creation studio
│   ├── TournamentEditModal.tsx               # Competition settings editor
│   ├── TournamentManagerTab.tsx              # Admin competitions overview & filter
│   ├── ApplicantReviewQueue.tsx              # Direct player addition, bulk add, & fixture launcher
│   ├── MatchesManagerTab.tsx                 # Quick score entry & match management
│   ├── AuthModal.tsx                         # Optional player sign-in / guest continue modal
│   └── TermsModal.tsx                        # Competition rules & fair play guidelines
└── lib/
    ├── tournament-engine.ts                  # Randomized draws, Berger matchdays, & bracket pairing
    ├── progression-engine.ts                 # Automatic stage advancement & champion crowning
    ├── standings-helper.ts                   # Deterministic standings recalculation
    └── teams.ts                              # Club & national team presets
```

---

## Getting Started

### Prerequisites
- Node.js 20+
- PostgreSQL 15+ (local instance or Neon PostgreSQL)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and set your PostgreSQL connection string:
```env
DATABASE_URL="postgresql://user:password@localhost:5432/mydb"
```

### 3. Initialize Database & Prisma Contract
```bash
npx prisma contract emit
npx prisma db init
```

### 4. Run Locally
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) for the public arena, or [http://localhost:3000/admin](http://localhost:3000/admin) to initialize the admin security passcode and create your first competition.

### 5. Production Build
```bash
npm run build
npm run start
```
