import { NextResponse } from 'next/server';
import { db } from '@/prisma/db';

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

    const allParticipants = await db.orm.public.TournamentParticipant.all();
    const participants = allParticipants.filter((p) => p.tournamentId === tournamentId);

    const allUsers = await db.orm.public.User.all();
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
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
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

    const tournament = await db.orm.public.Tournament.where({ id: tournamentId }).first();
    if (!tournament) {
      return NextResponse.json({ error: 'Competition not found' }, { status: 404 });
    }

    const body = await request.json();
    const addedByAdmin = Boolean(body.addedByAdmin);
    const allUsers = await db.orm.public.User.all();
    const allParticipants = await db.orm.public.TournamentParticipant.all();

    const existingUsernames = new Set(allUsers.map((u) => u.username.toLowerCase()));
    const existingEmails = new Set(allUsers.map((u) => u.email.toLowerCase()));

    // Normalize single or bulk additions into an array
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

    const tourneyParticipants = allParticipants.filter((p) => p.tournamentId === tournamentId);
    const createdParticipants = [];
    const skipped: string[] = [];

    for (const item of incomingList) {
      let targetUserId = item.userId;
      const cleanName = item.playerName?.trim();
      const teamName = item.teamName?.trim() || 'Unassigned';

      // Create an accountless player record if no userId was provided
      if (!targetUserId) {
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

        const newPlayer = await db.orm.public.User.create({
          name: cleanName,
          username: uniqueUsername,
          email: generatedEmail,
          role: 'PLAYER',
          bio: JSON.stringify({
            accountless: true,
            team: teamName !== 'Unassigned' ? teamName : null,
          }),
          eloRating: 1200,
        });
        targetUserId = newPlayer.id;
      }

      // Check duplicate registration in this competition
      const alreadyIn = tourneyParticipants.some((p) => p.userId === targetUserId);
      if (alreadyIn) {
        if (incomingList.length === 1) {
          return NextResponse.json(
            { error: 'This player is already registered in this competition' },
            { status: 400 }
          );
        }
        skipped.push(cleanName || `Player #${targetUserId}`);
        continue;
      }

      // Check Exclusive team selection rule (ignore Unassigned/TBD)
      if (
        tournament.teamSelectionRule === 'EXCLUSIVE' &&
        teamName &&
        teamName !== 'Unassigned' &&
        teamName !== 'TBD'
      ) {
        const teamTaken = [...tourneyParticipants, ...createdParticipants].some(
          (p) =>
            (p.status === 'APPROVED' || p.status === 'CONFIRMED') &&
            p.teamName?.toLowerCase() === teamName.toLowerCase()
        );
        if (teamTaken) {
          return NextResponse.json(
            {
              error: `Club "${teamName}" is already assigned to another player in this competition.`,
            },
            { status: 400 }
          );
        }
      }

      const status = addedByAdmin ? 'APPROVED' : 'PENDING_APPROVAL';
      const participant = await db.orm.public.TournamentParticipant.create({
        tournamentId,
        userId: targetUserId,
        teamName,
        teamBadgeUrl: item.teamBadgeUrl || null,
        status,
        seed: item.seed ?? null,
        groupName: null,
      });

      createdParticipants.push(participant);
      tourneyParticipants.push(participant);

      if (!addedByAdmin) {
        await db.orm.public.Notification.create({
          userId: tournament.adminId,
          title: 'New Player Application',
          message: `A player applied for ${tournament.title} with ${teamName}. Review in Admin Center.`,
          linkUrl: `/tournaments/${tournament.id}`,
          isRead: false,
        });
      }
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
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
