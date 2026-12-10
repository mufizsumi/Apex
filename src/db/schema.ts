import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const profiles = pgTable('profiles', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  username: text('username').notNull().unique(),
  avatarUrl: text('avatar_url').notNull().default(''),
  level: integer('level').notNull().default(1),
  xp: integer('xp').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const vehicles = pgTable('vehicles', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  maxSpeed: integer('max_speed').notNull(),
  acceleration: integer('acceleration').notNull(),
  handling: integer('handling').notNull(),
  braking: integer('braking').notNull(),
  grip: integer('grip').notNull(),
  price: integer('price').notNull(),
  assetPath: text('asset_path').notNull(),
  isAvailable: boolean('is_available').notNull().default(true),
});

export const playerVehicles = pgTable(
  'player_vehicles',
  {
    id: serial('id').primaryKey(),
    playerId: integer('player_id')
      .references(() => profiles.id)
      .notNull(),
    vehicleId: text('vehicle_id')
      .references(() => vehicles.id)
      .notNull(),
    unlockedAt: timestamp('unlocked_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('player_vehicles_unique_idx').on(table.playerId, table.vehicleId)],
);

export const playerCustomizations = pgTable(
  'player_customizations',
  {
    id: serial('id').primaryKey(),
    playerId: integer('player_id')
      .references(() => profiles.id)
      .notNull(),
    vehicleId: text('vehicle_id')
      .references(() => vehicles.id)
      .notNull(),
    paintColor: text('paint_color').notNull().default('#EF4444'),
    wheelColor: text('wheel_color').notNull().default('#1E293B'),
    wheelStyle: text('wheel_style').notNull().default('sport-5'),
    spoiler: text('spoiler').notNull().default('gt-wing'),
    accessories: text('accessories').notNull().default('none'),
    decal: text('decal').notNull().default('racing-stripe'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('player_customizations_unique_idx').on(table.playerId, table.vehicleId)],
);

export const playerUnlocks = pgTable(
  'player_unlocks',
  {
    id: serial('id').primaryKey(),
    playerId: integer('player_id')
      .references(() => profiles.id)
      .notNull(),
    itemType: text('item_type').notNull(),
    itemId: text('item_id').notNull(),
    unlockedAt: timestamp('unlocked_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('player_unlocks_unique_idx').on(table.playerId, table.itemType, table.itemId),
  ],
);

export const playerWallets = pgTable('player_wallets', {
  playerId: integer('player_id')
    .primaryKey()
    .references(() => profiles.id),
  balance: integer('balance').notNull().default(1500),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const walletTransactions = pgTable('wallet_transactions', {
  id: serial('id').primaryKey(),
  playerId: integer('player_id')
    .references(() => profiles.id)
    .notNull(),
  amount: integer('amount').notNull(),
  transactionType: text('transaction_type').notNull(),
  description: text('description').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tracks = pgTable('tracks', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  environmentType: text('environment_type').notNull(),
  assetPath: text('asset_path').notNull(),
});

export const races = pgTable('races', {
  id: serial('id').primaryKey(),
  trackId: text('track_id')
    .references(() => tracks.id)
    .notNull(),
  roomId: text('room_id').notNull(),
  status: text('status').notNull().default('racing'),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

export const raceResults = pgTable('race_results', {
  id: serial('id').primaryKey(),
  raceId: integer('race_id')
    .references(() => races.id)
    .notNull(),
  playerId: integer('player_id')
    .references(() => profiles.id)
    .notNull(),
  vehicleId: text('vehicle_id')
    .references(() => vehicles.id)
    .notNull(),
  finishingPosition: integer('finishing_position').notNull(),
  finishTime: integer('finish_time').notNull(),
  bestLapTime: integer('best_lap_time').notNull(),
  lapsCompleted: integer('laps_completed').notNull(),
  reward: integer('reward').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const playerStatistics = pgTable('player_statistics', {
  playerId: integer('player_id')
    .primaryKey()
    .references(() => profiles.id),
  racesPlayed: integer('races_played').notNull().default(0),
  racesWon: integer('races_won').notNull().default(0),
  racesLost: integer('races_lost').notNull().default(0),
  totalDistance: integer('total_distance').notNull().default(0),
  bestLapTime: integer('best_lap_time'),
  totalRewards: integer('total_rewards').notNull().default(0),
});

export const profilesRelations = relations(profiles, ({ one, many }) => ({
  wallet: one(playerWallets, {
    fields: [profiles.id],
    references: [playerWallets.playerId],
  }),
  statistics: one(playerStatistics, {
    fields: [profiles.id],
    references: [playerStatistics.playerId],
  }),
  ownedVehicles: many(playerVehicles),
  customizations: many(playerCustomizations),
  transactions: many(walletTransactions),
  raceResults: many(raceResults),
}));
