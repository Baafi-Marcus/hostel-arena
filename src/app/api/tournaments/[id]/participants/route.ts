import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';
import { requireAdminSession } from '@/lib/admin-session';

function makeUniqueSlugUsername(name: string, existingSet: Set<string>, preferred?: string): string {
  const baseRaw = (preferred || name || 'player')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const base = baseRaw || 'player';
  if (!existingSet.has(base)) {
    existingSet.add(base);
    return base;
  }
  let counter = 2;
  while (existingSet.has(`${base}_${counter}`)) {
    counter++;
  }
  const unique = `${base}_${counter}`;
  existingSet.add(unique);
  return unique;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const tournamentId = parseInt(id, 10);
    if (isNaN(tournamentId)) {
      return NextResponse.json({ error: 'Invalid competition ID' }, { status: 400 });
    }

    const [participants, allUsers] = await Promise.all([
      db.orm.public.TournamentParticipant.where({ tournamentId }).all(),
      db.orm.public.User.all(),
    ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u]));

    const enriched = participants.map((p) => {
      const u = userMap.get(p.userId);
      return {
        ...p,
        userName: u?.name || `Player #${p.userId}`,
        username: u?.username || '',
        user: u
          ? {
              id: u.id,
              name: u.name,
              username: u.username,
              eloRating: u.eloRating,
              role: u.role,
            }
          : null,
      };
    });

    return NextResponse.json({ participants: enriched });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch participants';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const tournamentId = parseInt(id, 10);
    if (isNaN(tournamentId)) {
      return NextResponse.json({ error: 'Invalid competition ID' }, { status: 400 });
    }

    const body = await request.json();
    const addedByAdmin = Boolean(body.addedByAdmin);

    if (addedByAdmin) {
      const { errorResponse } = requireAdminSession(request);
      if (errorResponse) return errorResponse;
    }

    const [tournament, allUsers, tourneyParticipants] = await Promise.all([
      db.orm.public.Tournament.where({ id: tournamentId }).first(),
      db.orm.public.User.all(),
      db.orm.public.TournamentParticipant.where({ tournamentId }).all(),
    ]);

    if (!tournament) {
      return NextResponse.json({ error: 'Competition not found' }, { status: 404 });
    }

    const activeRosterCount = tourneyParticipants.filter(
      (p) => p.status !== 'PENDING_APPROVAL' && p.status !== 'REJECTED'
    ).length;
    const maxCap = Math.max(2, tournament.maxParticipants || 16);
    const remainingSlots = Math.max(0, maxCap - activeRosterCount);

    if (remainingSlots <= 0) {
      return NextResponse.json(
        {
          error: `Capacity full: "${tournament.title}" has reached its limit of ${maxCap} players.`,
        },
        { status: 400 }
      );
    }

    const existingUsernames = new Set(allUsers.map((u) => u.username.toLowerCase()));
    const existingEmails = new Set(allUsers.map((u) => u.email.toLowerCase()));

    const incomingList: Array<{
      userId?: number;
      playerName?: string;
      username?: string;
      teamName?: string;
      teamBadgeUrl?: string | null;
      seed?: number | null;
    }> = Array.isArray(body.players)
      ? body.players
      : [
          {
            userId: body.userId ? Number(body.userId) : undefined,
            playerName: body.playerName,
            username: body.username,
            teamName: body.teamName,
            teamBadgeUrl: body.teamBadgeUrl,
            seed: body.seed !== undefined && body.seed !== null ? Number(body.seed) : null,
          },
        ];

    if (incomingList.length === 0) {
      return NextResponse.json({ error: 'No player details provided' }, { status: 400 });
    }

    // Create any missing accountless User rows in parallel first
    const resolvedItems: Array<{
      userId: number;
      teamName: string;
      teamBadgeUrl: string | null;
      seed: number | null;
      cleanName?: string;
    }> = [];

    const newUserTasks: Array<Promise<{ idx: number; userId: number }>> = [];

    for (let idx = 0; idx < incomingList.length; idx++) {
      const item = incomingList[idx];
      const cleanName = item.playerName?.trim();
      const teamName = item.teamName?.trim() || 'Unassigned';

      if (item.userId) {
        resolvedItems[idx] = {
          userId: item.userId,
          teamName,
          teamBadgeUrl: item.teamBadgeUrl || null,
          seed: item.seed ?? null,
          cleanName,
        };
      } else {
        if (!cleanName) {
          return NextResponse.json(
            { error: 'Player name or existing player ID is required' },
            { status: 400 }
          );
        }

        const uniqueUsername = makeUniqueSlugUsername(cleanName, existingUsernames, item.username);
        let generatedEmail = `${uniqueUsername}@footyarena.local`;
        let emailIdx = 2;
        while (existingEmails.has(generatedEmail)) {
          generatedEmail = `${uniqueUsername}_${emailIdx}@footyarena.local`;
          emailIdx++;
        }
        existingEmails.add(generatedEmail);

        resolvedItems[idx] = {
          userId: 0,
          teamName,
          teamBadgeUrl: item.teamBadgeUrl || null,
          seed: item.seed ?? null,
          cleanName,
        };

        newUserTasks.push(
          db.orm.public.User.create({
            name: cleanName,
            username: uniqueUsername,
            email: generatedEmail,
            role: 'PLAYER',
            bio: JSON.stringify({
              accountless: true,
              team: teamName !== 'Unassigned' ? teamName : null,
            }),
            eloRating: 1200,
          }).then((u) => ({ idx, userId: u.id }))
        );
      }
    }

    if (newUserTasks.length > 0) {
      const createdUsers = await Promise.all(newUserTasks);
      for (const cu of createdUsers) {
        resolvedItems[cu.idx].userId = cu.userId;
      }
    }

    const existingUserIdsInTourney = new Set(tourneyParticipants.map((p) => p.userId));
    const takenClubs = new Set(
      tourneyParticipants
        .filter((p) => p.status === 'APPROVED' || p.status === 'CONFIRMED')
        .map((p) => (p.teamName || '').toLowerCase())
    );

    const toCreate: typeof resolvedItems = [];
    const skipped: string[] = [];

    for (const item of resolvedItems) {
      if (existingUserIdsInTourney.has(item.userId)) {
        if (incomingList.length === 1) {
          return NextResponse.json(
            { error: 'This player is already registered in this competition' },
            { status: 400 }
          );
        }
        skipped.push(item.cleanName || `Player #${item.userId}`);
        continue;
      }

      if (
        tournament.teamSelectionRule === 'EXCLUSIVE' &&
        item.teamName &&
        item.teamName !== 'Unassigned' &&
        item.teamName !== 'TBD'
      ) {
        const clubKey = item.teamName.toLowerCase();
        if (takenClubs.has(clubKey)) {
          return NextResponse.json(
            { error: `Club "${item.teamName}" is already assigned to another player in this competition.` },
            { status: 400 }
          );
        }
        takenClubs.add(clubKey);
      }

      existingUserIdsInTourney.add(item.userId);
      toCreate.push(item);
    }

    if (toCreate.length > remainingSlots) {
      return NextResponse.json(
        {
          error: `Cannot add ${toCreate.length} players: only ${remainingSlots} of ${maxCap} capacity slots remaining.`,
        },
        { status: 400 }
      );
    }

    const status = addedByAdmin ? 'APPROVED' : 'PENDING_APPROVAL';
    const createdParticipants = await Promise.all(
      toCreate.map((item) =>
        db.orm.public.TournamentParticipant.create({
          tournamentId,
          userId: item.userId,
          teamName: item.teamName,
          teamBadgeUrl: item.teamBadgeUrl,
          status,
          seed: item.seed,
          groupName: null,
        })
      )
    );

    if (!addedByAdmin && createdParticipants.length > 0) {
      await db.orm.public.Notification.create({
        userId: tournament.adminId,
        title: 'New Player Application',
        message: `A player applied for ${tournament.title} with ${toCreate[0].teamName}. Review in Admin Center.`,
        linkUrl: `/tournaments/${tournament.id}`,
        isRead: false,
      });
    }

    return NextResponse.json(
      {
        participant: createdParticipants[0] || null,
        participants: createdParticipants,
        skipped,
        message: addedByAdmin
          ? `${createdParticipants.length} player(s) added directly to ${tournament.title}!`
          : 'Application submitted! An admin can approve your registration.',
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to add participant';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
