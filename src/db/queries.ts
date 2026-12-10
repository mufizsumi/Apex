import { and, asc, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  playerCustomizations,
  playerStatistics,
  playerUnlocks,
  playerVehicles,
  playerWallets,
  profiles,
  raceResults,
  races,
  tracks,
  vehicles,
  walletTransactions,
} from './schema.ts';
import {
  CUSTOMIZATION_CATALOG,
  TRACK_CATALOG,
  VEHICLE_CATALOG,
  computeLevelFromXp,
} from '../shared/catalog.ts';

let catalogSeedPromise: Promise<void> | null = null;

export async function ensureCatalogSeeded(): Promise<void> {
  if (!catalogSeedPromise) {
    catalogSeedPromise = (async () => {
      try {
        for (const v of VEHICLE_CATALOG) {
          await db
            .insert(vehicles)
            .values({
              id: v.id,
              name: v.name,
              description: v.description,
              maxSpeed: v.maxSpeed,
              acceleration: v.acceleration,
              handling: v.handling,
              braking: v.braking,
              grip: v.grip,
              price: v.price,
              assetPath: `/procedural/vehicles/${v.id}`,
              isAvailable: true,
            })
            .onConflictDoUpdate({
              target: vehicles.id,
              set: {
                name: v.name,
                description: v.description,
                maxSpeed: v.maxSpeed,
                acceleration: v.acceleration,
                handling: v.handling,
                braking: v.braking,
                grip: v.grip,
                price: v.price,
              },
            });
        }

        for (const t of TRACK_CATALOG) {
          await db
            .insert(tracks)
            .values({
              id: t.id,
              name: t.name,
              description: t.description,
              environmentType: t.environmentType,
              assetPath: `/procedural/tracks/${t.id}`,
            })
            .onConflictDoUpdate({
              target: tracks.id,
              set: {
                name: t.name,
                description: t.description,
                environmentType: t.environmentType,
              },
            });
        }
      } catch (err) {
        catalogSeedPromise = null;
        throw err;
      }
    })();
  }
  return catalogSeedPromise;
}

function sanitizeUsername(raw: string, uid: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 18);
  if (cleaned.length >= 3) return cleaned;
  return `Racer_${uid.slice(0, 6)}`;
}

export async function getOrCreateProfile(
  uid: string,
  email: string,
  displayName?: string,
  avatarUrl?: string,
) {
  await ensureCatalogSeeded();

  try {
    const existing = await db
      .select()
      .from(profiles)
      .where(eq(profiles.uid, uid))
      .limit(1);

    if (existing.length > 0) {
      return existing[0];
    }

    return await db.transaction(async (tx) => {
      const baseUsername = sanitizeUsername(
        displayName || email.split('@')[0] || 'Racer',
        uid,
      );
      let candidate = baseUsername;
      const conflict = await tx
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.username, candidate))
        .limit(1);
      if (conflict.length > 0) {
        candidate = `${baseUsername.slice(0, 12)}_${uid.slice(0, 4)}`;
      }

      const [profile] = await tx
        .insert(profiles)
        .values({
          uid,
          email: email || `${uid}@apexvelocity.local`,
          username: candidate,
          avatarUrl: avatarUrl || '',
          level: 1,
          xp: 0,
        })
        .onConflictDoUpdate({
          target: profiles.uid,
          set: { email: email || `${uid}@apexvelocity.local` },
        })
        .returning();

      await tx
        .insert(playerWallets)
        .values({ playerId: profile.id, balance: 1500 })
        .onConflictDoNothing();

      await tx
        .insert(walletTransactions)
        .values({
          playerId: profile.id,
          amount: 1500,
          transactionType: 'bonus',
          description: 'Welcome Rookie Signing Bonus',
        });

      await tx
        .insert(playerStatistics)
        .values({
          playerId: profile.id,
          racesPlayed: 0,
          racesWon: 0,
          racesLost: 0,
          totalDistance: 0,
          totalRewards: 0,
        })
        .onConflictDoNothing();

      // Grant starter vehicle
      await tx
        .insert(playerVehicles)
        .values({ playerId: profile.id, vehicleId: 'apex-gt' })
        .onConflictDoNothing();

      // Grant default customization
      await tx
        .insert(playerCustomizations)
        .values({
          playerId: profile.id,
          vehicleId: 'apex-gt',
          paintColor: '#EF4444',
          wheelColor: '#1E293B',
          wheelStyle: 'sport-5',
          spoiler: 'gt-wing',
          accessories: 'none',
          decal: 'racing-stripe',
        })
        .onConflictDoNothing();

      // Grant all free customization items
      const freeItems = CUSTOMIZATION_CATALOG.filter((item) => item.price === 0);
      for (const item of freeItems) {
        await tx
          .insert(playerUnlocks)
          .values({
            playerId: profile.id,
            itemType: item.itemType,
            itemId: item.id,
          })
          .onConflictDoNothing();
      }

      return profile;
    });
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Failed to load or create player profile.', { cause: error });
  }
}

export async function getFullPlayerState(uid: string) {
  try {
    const [profile] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.uid, uid))
      .limit(1);

    if (!profile) return null;

    const [walletRows, statsRows, ownedRows, customRows, unlockRows, txRows, historyRows] =
      await Promise.all([
        db.select().from(playerWallets).where(eq(playerWallets.playerId, profile.id)).limit(1),
        db.select().from(playerStatistics).where(eq(playerStatistics.playerId, profile.id)).limit(1),
        db.select().from(playerVehicles).where(eq(playerVehicles.playerId, profile.id)),
        db.select().from(playerCustomizations).where(eq(playerCustomizations.playerId, profile.id)),
        db.select().from(playerUnlocks).where(eq(playerUnlocks.playerId, profile.id)),
        db
          .select()
          .from(walletTransactions)
          .where(eq(walletTransactions.playerId, profile.id))
          .orderBy(desc(walletTransactions.createdAt))
          .limit(20),
        db
          .select({
            id: raceResults.id,
            raceId: raceResults.raceId,
            vehicleId: raceResults.vehicleId,
            finishingPosition: raceResults.finishingPosition,
            finishTime: raceResults.finishTime,
            bestLapTime: raceResults.bestLapTime,
            lapsCompleted: raceResults.lapsCompleted,
            reward: raceResults.reward,
            createdAt: raceResults.createdAt,
            trackId: races.trackId,
          })
          .from(raceResults)
          .innerJoin(races, eq(raceResults.raceId, races.id))
          .where(eq(raceResults.playerId, profile.id))
          .orderBy(desc(raceResults.createdAt))
          .limit(15),
      ]);

    return {
      profile,
      balance: walletRows[0]?.balance ?? 0,
      statistics: statsRows[0] ?? {
        playerId: profile.id,
        racesPlayed: 0,
        racesWon: 0,
        racesLost: 0,
        totalDistance: 0,
        bestLapTime: null,
        totalRewards: 0,
      },
      ownedVehicles: ownedRows.map((r) => r.vehicleId),
      customizations: customRows,
      unlockedItems: unlockRows.map((u) => `${u.itemType}:${u.itemId}`),
      transactions: txRows,
      raceHistory: historyRows,
    };
  } catch (error) {
    console.error('Failed to fetch player state:', error);
    throw new Error('Failed to fetch player profile data.', { cause: error });
  }
}

export async function updatePlayerProfile(
  uid: string,
  username: string,
  avatarUrl?: string,
) {
  const cleanName = username.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
  if (cleanName.length < 3) {
    throw new Error('Username must be at least 3 alphanumeric characters.');
  }

  try {
    const [updated] = await db
      .update(profiles)
      .set({
        username: cleanName,
        ...(avatarUrl !== undefined ? { avatarUrl: avatarUrl.slice(0, 300) } : {}),
      })
      .where(eq(profiles.uid, uid))
      .returning();
    return updated;
  } catch (error) {
    console.error('Failed to update profile:', error);
    throw new Error('Username may already be taken or invalid.', { cause: error });
  }
}

export async function purchaseVehicle(uid: string, vehicleId: string) {
  await ensureCatalogSeeded();
  const spec = VEHICLE_CATALOG.find((v) => v.id === vehicleId);
  if (!spec) {
    throw new Error('Vehicle not found in catalog.');
  }

  return await db.transaction(async (tx) => {
    const [profile] = await tx
      .select()
      .from(profiles)
      .where(eq(profiles.uid, uid))
      .limit(1);
    if (!profile) throw new Error('Profile not found.');

    const existing = await tx
      .select()
      .from(playerVehicles)
      .where(and(eq(playerVehicles.playerId, profile.id), eq(playerVehicles.vehicleId, vehicleId)))
      .limit(1);
    if (existing.length > 0) {
      throw new Error('You already own this vehicle.');
    }

    const [wallet] = await tx
      .select()
      .from(playerWallets)
      .where(eq(playerWallets.playerId, profile.id))
      .limit(1);
    const currentBalance = wallet?.balance ?? 0;
    if (currentBalance < spec.price) {
      throw new Error(`Insufficient credits. Need ${spec.price} CR, have ${currentBalance} CR.`);
    }

    // Atomic conditional balance update preventing negative balances
    const [updatedWallet] = await tx
      .update(playerWallets)
      .set({
        balance: sql`${playerWallets.balance} - ${spec.price}`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(playerWallets.playerId, profile.id),
          sql`${playerWallets.balance} >= ${spec.price}`,
        ),
      )
      .returning();

    if (!updatedWallet) {
      throw new Error('Insufficient credits for purchase.');
    }

    await tx.insert(walletTransactions).values({
      playerId: profile.id,
      amount: -spec.price,
      transactionType: 'purchase_vehicle',
      description: `Purchased ${spec.name}`,
    });

    await tx.insert(playerVehicles).values({
      playerId: profile.id,
      vehicleId: spec.id,
    });

    await tx
      .insert(playerCustomizations)
      .values({
        playerId: profile.id,
        vehicleId: spec.id,
        paintColor: spec.defaultColor,
        wheelColor: '#1E293B',
        wheelStyle: 'sport-5',
        spoiler: 'gt-wing',
        accessories: 'none',
        decal: 'racing-stripe',
      })
      .onConflictDoNothing();

    return {
      balance: updatedWallet.balance,
      vehicleId: spec.id,
    };
  });
}

export async function purchaseCustomizationItem(uid: string, itemId: string) {
  const item = CUSTOMIZATION_CATALOG.find((c) => c.id === itemId);
  if (!item) {
    throw new Error('Customization item not found.');
  }

  return await db.transaction(async (tx) => {
    const [profile] = await tx
      .select()
      .from(profiles)
      .where(eq(profiles.uid, uid))
      .limit(1);
    if (!profile) throw new Error('Profile not found.');

    const existing = await tx
      .select()
      .from(playerUnlocks)
      .where(
        and(
          eq(playerUnlocks.playerId, profile.id),
          eq(playerUnlocks.itemType, item.itemType),
          eq(playerUnlocks.itemId, item.id),
        ),
      )
      .limit(1);
    if (existing.length > 0) {
      throw new Error('Item already unlocked.');
    }

    if (item.price > 0) {
      const [updatedWallet] = await tx
        .update(playerWallets)
        .set({
          balance: sql`${playerWallets.balance} - ${item.price}`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(playerWallets.playerId, profile.id),
            sql`${playerWallets.balance} >= ${item.price}`,
          ),
        )
        .returning();

      if (!updatedWallet) {
        throw new Error('Insufficient credits to unlock this part.');
      }

      await tx.insert(walletTransactions).values({
        playerId: profile.id,
        amount: -item.price,
        transactionType: 'purchase_part',
        description: `Unlocked ${item.name}`,
      });
    }

    await tx.insert(playerUnlocks).values({
      playerId: profile.id,
      itemType: item.itemType,
      itemId: item.id,
    });

    const [walletAfter] = await tx
      .select()
      .from(playerWallets)
      .where(eq(playerWallets.playerId, profile.id))
      .limit(1);

    return {
      balance: walletAfter?.balance ?? 0,
      unlockedKey: `${item.itemType}:${item.id}`,
    };
  });
}

export async function saveVehicleCustomization(
  uid: string,
  vehicleId: string,
  config: {
    paintColor: string;
    wheelColor: string;
    wheelStyle: string;
    spoiler: string;
    accessories: string;
    decal: string;
  },
) {
  return await db.transaction(async (tx) => {
    const [profile] = await tx
      .select()
      .from(profiles)
      .where(eq(profiles.uid, uid))
      .limit(1);
    if (!profile) throw new Error('Profile not found.');

    const ownedVehicle = await tx
      .select()
      .from(playerVehicles)
      .where(and(eq(playerVehicles.playerId, profile.id), eq(playerVehicles.vehicleId, vehicleId)))
      .limit(1);
    if (ownedVehicle.length === 0) {
      throw new Error('You must own this vehicle to customize it.');
    }

    // Verify player owns every paid customization option selected
    const unlocks = await tx
      .select()
      .from(playerUnlocks)
      .where(eq(playerUnlocks.playerId, profile.id));
    const unlockedSet = new Set(unlocks.map((u) => `${u.itemType}:${u.itemId}`));

    const checks: Array<{ type: string; value: string }> = [
      { type: 'paint', value: config.paintColor },
      { type: 'wheel_color', value: config.wheelColor },
      { type: 'wheel_style', value: config.wheelStyle },
      { type: 'spoiler', value: config.spoiler },
      { type: 'accessory', value: config.accessories },
      { type: 'decal', value: config.decal },
    ];

    for (const check of checks) {
      const matchingItem = CUSTOMIZATION_CATALOG.find(
        (c) => c.itemType === check.type && c.value === check.value,
      );
      if (!matchingItem) {
        throw new Error(`Invalid customization value for ${check.type}`);
      }
      if (matchingItem.price > 0 && !unlockedSet.has(`${matchingItem.itemType}:${matchingItem.id}`)) {
        throw new Error(`Item "${matchingItem.name}" is locked. Purchase it first.`);
      }
    }

    const [saved] = await tx
      .insert(playerCustomizations)
      .values({
        playerId: profile.id,
        vehicleId,
        paintColor: config.paintColor,
        wheelColor: config.wheelColor,
        wheelStyle: config.wheelStyle,
        spoiler: config.spoiler,
        accessories: config.accessories,
        decal: config.decal,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [playerCustomizations.playerId, playerCustomizations.vehicleId],
        set: {
          paintColor: config.paintColor,
          wheelColor: config.wheelColor,
          wheelStyle: config.wheelStyle,
          spoiler: config.spoiler,
          accessories: config.accessories,
          decal: config.decal,
          updatedAt: new Date(),
        },
      })
      .returning();

    return saved;
  });
}

export interface RaceParticipantOutcome {
  uid: string;
  vehicleId: string;
  finishingPosition: number;
  finishTimeMs: number;
  bestLapTimeMs: number;
  lapsCompleted: number;
  distanceMeters: number;
}

export async function recordVerifiedRaceResults(params: {
  trackId: string;
  roomId: string;
  isMultiplayer: boolean;
  participants: RaceParticipantOutcome[];
}) {
  await ensureCatalogSeeded();

  return await db.transaction(async (tx) => {
    const [raceRow] = await tx
      .insert(races)
      .values({
        trackId: params.trackId,
        roomId: params.roomId,
        status: 'completed',
        startedAt: new Date(),
        completedAt: new Date(),
      })
      .returning();

    const rewardsMap: Record<string, { coins: number; xp: number; isPersonalBest: boolean }> = {};

    for (const p of params.participants) {
      const [profile] = await tx
        .select()
        .from(profiles)
        .where(eq(profiles.uid, p.uid))
        .limit(1);
      if (!profile) continue;

      const [prevStats] = await tx
        .select()
        .from(playerStatistics)
        .where(eq(playerStatistics.playerId, profile.id))
        .limit(1);

      const isWin = p.finishingPosition === 1;
      const baseCoins = Math.max(150, 750 - (p.finishingPosition - 1) * 110);
      const mpMultiplier = params.isMultiplayer ? 1.5 : 1.0;
      const isPersonalBest =
        p.bestLapTimeMs > 0 &&
        (!prevStats?.bestLapTime || p.bestLapTimeMs < prevStats.bestLapTime);
      const pbBonus = isPersonalBest ? 200 : 0;
      const rewardCoins = Math.round(baseCoins * mpMultiplier) + pbBonus;
      const rewardXp = Math.round((isWin ? 350 : 180) * mpMultiplier) + (isPersonalBest ? 100 : 0);

      await tx.insert(raceResults).values({
        raceId: raceRow.id,
        playerId: profile.id,
        vehicleId: p.vehicleId,
        finishingPosition: p.finishingPosition,
        finishTime: Math.max(1000, Math.round(p.finishTimeMs)),
        bestLapTime: Math.max(1000, Math.round(p.bestLapTimeMs)),
        lapsCompleted: p.lapsCompleted,
        reward: rewardCoins,
      });

      const newXp = profile.xp + rewardXp;
      const { level: newLevel } = computeLevelFromXp(newXp);
      await tx
        .update(profiles)
        .set({ xp: newXp, level: newLevel })
        .where(eq(profiles.id, profile.id));

      await tx
        .update(playerWallets)
        .set({
          balance: sql`${playerWallets.balance} + ${rewardCoins}`,
          updatedAt: new Date(),
        })
        .where(eq(playerWallets.playerId, profile.id));

      await tx.insert(walletTransactions).values({
        playerId: profile.id,
        amount: rewardCoins,
        transactionType: 'race_reward',
        description: `P${p.finishingPosition} finish on ${params.trackId}${isPersonalBest ? ' + Personal Best' : ''}`,
      });

      const nextBestLap =
        p.bestLapTimeMs > 0 && (!prevStats?.bestLapTime || p.bestLapTimeMs < prevStats.bestLapTime)
          ? Math.round(p.bestLapTimeMs)
          : prevStats?.bestLapTime ?? null;

      await tx
        .update(playerStatistics)
        .set({
          racesPlayed: sql`${playerStatistics.racesPlayed} + 1`,
          racesWon: sql`${playerStatistics.racesWon} + ${isWin ? 1 : 0}`,
          racesLost: sql`${playerStatistics.racesLost} + ${isWin ? 0 : 1}`,
          totalDistance: sql`${playerStatistics.totalDistance} + ${Math.max(0, Math.round(p.distanceMeters))}`,
          bestLapTime: nextBestLap,
          totalRewards: sql`${playerStatistics.totalRewards} + ${rewardCoins}`,
        })
        .where(eq(playerStatistics.playerId, profile.id));

      rewardsMap[p.uid] = { coins: rewardCoins, xp: rewardXp, isPersonalBest };
    }

    return { raceId: raceRow.id, rewards: rewardsMap };
  });
}

export async function getLeaderboard(sortBy: 'wins' | 'xp' | 'best_lap') {
  try {
    const baseQuery = db
      .select({
        playerId: profiles.id,
        username: profiles.username,
        avatarUrl: profiles.avatarUrl,
        level: profiles.level,
        xp: profiles.xp,
        racesPlayed: playerStatistics.racesPlayed,
        racesWon: playerStatistics.racesWon,
        bestLapTime: playerStatistics.bestLapTime,
        totalDistance: playerStatistics.totalDistance,
      })
      .from(profiles)
      .innerJoin(playerStatistics, eq(profiles.id, playerStatistics.playerId));

    if (sortBy === 'best_lap') {
      return await baseQuery
        .where(isNotNull(playerStatistics.bestLapTime))
        .orderBy(asc(playerStatistics.bestLapTime))
        .limit(50);
    }

    if (sortBy === 'xp') {
      return await baseQuery.orderBy(desc(profiles.xp), desc(playerStatistics.racesWon)).limit(50);
    }

    return await baseQuery.orderBy(desc(playerStatistics.racesWon), desc(profiles.xp)).limit(50);
  } catch (error) {
    console.error('Failed to fetch leaderboard:', error);
    throw new Error('Failed to load leaderboard.', { cause: error });
  }
}
