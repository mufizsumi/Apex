import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server, matchMaker } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { RaceRoom } from './src/rooms/RaceRoom.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  getFullPlayerState,
  getLeaderboard,
  getOrCreateProfile,
  purchaseCustomizationItem,
  purchaseVehicle,
  recordVerifiedRaceResults,
  saveVehicleCustomization,
  updatePlayerProfile,
} from './src/db/queries.ts';
import { CUSTOMIZATION_CATALOG, TRACK_CATALOG, VEHICLE_CATALOG, getTrackById, getVehicleById } from './src/shared/catalog.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isProduction = process.env['NODE_ENV'] === 'production';
const PORT = Number(process.env['PORT'] || 3000);

// Lightweight per-IP sliding-window API rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxPerMinute: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    let bucket = rateBuckets.get(ip);
    if (!bucket || now > bucket.resetAt) {
      bucket = { count: 0, resetAt: now + 60_000 };
      rateBuckets.set(ip, bucket);
    }
    bucket.count++;
    if (bucket.count > maxPerMinute) {
      res.status(429).json({ error: 'Too many requests. Please slow down.' });
      return;
    }
    next();
  };
}

let viteInstance: Awaited<ReturnType<typeof import('vite')['createServer']>> | null = null;

const transport = new WebSocketTransport({
  pingInterval: 3000,
  pingMaxRetries: 3,
});

const gameServer = new Server({
  transport,
  greet: false,
  express: async (app) => {
    app.set('trust proxy', 1);
    app.use(express.json({ limit: '64kb' }));
    app.use('/api', rateLimit(180));

    app.get('/api/health', (_req, res) => {
      res.json({ ok: true, service: 'apex-velocity' });
    });

    app.get('/api/catalog', (_req, res) => {
      res.json({
        vehicles: VEHICLE_CATALOG,
        tracks: TRACK_CATALOG,
        customizations: CUSTOMIZATION_CATALOG,
      });
    });

    app.get('/api/leaderboard', async (req, res) => {
      try {
        const sortParam = String(req.query['sort'] || 'wins');
        const sort = sortParam === 'xp' || sortParam === 'best_lap' ? sortParam : 'wins';
        const rows = await getLeaderboard(sort);
        res.json({ leaderboard: rows, sort });
      } catch (err) {
        console.error('Leaderboard error:', err);
        res.status(500).json({ error: 'Failed to load leaderboard.' });
      }
    });

    app.get('/api/rooms', async (_req, res) => {
      try {
        const rooms = await matchMaker.query({ name: 'race_room' });
        const publicRooms = rooms
          .filter((r) => !r.metadata?.isPrivate && r.metadata?.phase === 'lobby' && !r.locked)
          .map((r) => ({
            roomId: r.roomId,
            roomCode: r.metadata?.roomCode || '',
            roomName: r.metadata?.roomName || 'Public Race',
            trackId: r.metadata?.trackId || 'city-circuit',
            totalLaps: r.metadata?.totalLaps || 3,
            clients: r.clients,
            maxClients: r.maxClients,
          }));
        res.json({ rooms: publicRooms });
      } catch (err) {
        console.error('Rooms query error:', err);
        res.status(500).json({ error: 'Failed to fetch active rooms.' });
      }
    });

    app.get('/api/rooms/by-code/:code', async (req, res) => {
      try {
        const code = String(req.params['code'] || '').trim().toUpperCase();
        if (!code || code.length < 4) {
          res.status(400).json({ error: 'Invalid room code.' });
          return;
        }
        const rooms = await matchMaker.query({ name: 'race_room' });
        const found = rooms.find(
          (r) => String(r.metadata?.roomCode || '').toUpperCase() === code,
        );
        if (!found) {
          res.status(404).json({ error: 'No active room found with that code.' });
          return;
        }
        if (found.locked || found.clients >= found.maxClients) {
          res.status(409).json({ error: 'Room is full or race already started.' });
          return;
        }
        res.json({
          roomId: found.roomId,
          roomCode: found.metadata?.roomCode,
          roomName: found.metadata?.roomName,
          trackId: found.metadata?.trackId,
        });
      } catch (err) {
        console.error('Room lookup error:', err);
        res.status(500).json({ error: 'Failed to find room.' });
      }
    });

    app.post('/api/profile/sync', requireAuth, async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const email = req.user!.email || '';
        const nameFromBody = typeof req.body?.username === 'string' ? req.body.username : undefined;
        await getOrCreateProfile(
          uid,
          email,
          nameFromBody || req.user!.name,
          req.user!.picture,
        );
        const state = await getFullPlayerState(uid);
        res.json(state);
      } catch (err) {
        console.error('Profile sync error:', err);
        res.status(500).json({ error: 'Failed to sync player profile.' });
      }
    });

    app.patch('/api/profile', requireAuth, async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const username = String(req.body?.username || '');
        const avatarUrl =
          typeof req.body?.avatarUrl === 'string' ? req.body.avatarUrl : undefined;
        const updated = await updatePlayerProfile(uid, username, avatarUrl);
        res.json({ profile: updated });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Failed to update profile.';
        res.status(400).json({ error: message });
      }
    });

    app.post('/api/shop/vehicle', requireAuth, async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const vehicleId = String(req.body?.vehicleId || '');
        const result = await purchaseVehicle(uid, vehicleId);
        const state = await getFullPlayerState(uid);
        res.json({ purchase: result, playerState: state });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Purchase failed.';
        res.status(400).json({ error: message });
      }
    });

    app.post('/api/shop/customization', requireAuth, async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const itemId = String(req.body?.itemId || '');
        const result = await purchaseCustomizationItem(uid, itemId);
        const state = await getFullPlayerState(uid);
        res.json({ purchase: result, playerState: state });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Unlock failed.';
        res.status(400).json({ error: message });
      }
    });

    app.put('/api/garage/customize', requireAuth, async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const vehicleId = String(req.body?.vehicleId || '');
        const config = {
          paintColor: String(req.body?.paintColor || '#EF4444'),
          wheelColor: String(req.body?.wheelColor || '#1E293B'),
          wheelStyle: String(req.body?.wheelStyle || 'sport-5'),
          spoiler: String(req.body?.spoiler || 'gt-wing'),
          accessories: String(req.body?.accessories || 'none'),
          decal: String(req.body?.decal || 'racing-stripe'),
        };
        const saved = await saveVehicleCustomization(uid, vehicleId, config);
        const state = await getFullPlayerState(uid);
        res.json({ customization: saved, playerState: state });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Failed to save customization.';
        res.status(400).json({ error: message });
      }
    });

    app.post('/api/races/solo-complete', requireAuth, async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const track = getTrackById(String(req.body?.trackId || 'city-circuit'));
        const vehicle = getVehicleById(String(req.body?.vehicleId || 'apex-gt'));
        const lapsCompleted = Math.min(5, Math.max(1, Number(req.body?.lapsCompleted || 3)));
        const finishingPosition = Math.min(8, Math.max(1, Number(req.body?.finishingPosition || 1)));
        const finishTimeMs = Number(req.body?.finishTimeMs || 0);
        const bestLapTimeMs = Number(req.body?.bestLapTimeMs || 0);
        const distanceMeters = Number(req.body?.distanceMeters || track.lengthMeters * lapsCompleted);

        // Server sanity check against physical minimum possible time
        const minPossibleLapMs = (track.lengthMeters / (vehicle.topSpeedKmh / 3.6)) * 650;
        const minPossibleTotalMs = minPossibleLapMs * lapsCompleted;
        if (!Number.isFinite(finishTimeMs) || finishTimeMs < minPossibleTotalMs) {
          res.status(400).json({ error: 'Race telemetry failed server validation.' });
          return;
        }

        const playerState = await getFullPlayerState(uid);
        if (!playerState || !playerState.ownedVehicles.includes(vehicle.id)) {
          res.status(403).json({ error: 'Vehicle ownership check failed.' });
          return;
        }

        const result = await recordVerifiedRaceResults({
          trackId: track.id,
          roomId: `solo-${Date.now()}`,
          isMultiplayer: false,
          participants: [
            {
              uid,
              vehicleId: vehicle.id,
              finishingPosition,
              finishTimeMs,
              bestLapTimeMs: Math.max(minPossibleLapMs, bestLapTimeMs || finishTimeMs / lapsCompleted),
              lapsCompleted,
              distanceMeters,
            },
          ],
        });
        const updatedState = await getFullPlayerState(uid);
        res.json({
          reward: result.rewards[uid] || { coins: 0, xp: 0, isPersonalBest: false },
          playerState: updatedState,
        });
      } catch (err) {
        console.error('Solo race completion error:', err);
        res.status(500).json({ error: 'Failed to record race result.' });
      }
    });

    if (!isProduction) {
      const { createServer: createViteServer } = await import('vite');
      viteInstance = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use((req, res, next) => {
        if (req.path.startsWith('/matchmake') || req.path.startsWith('/api')) {
          return next();
        }
        return viteInstance!.middlewares(req, res, next);
      });
    } else {
      const distDir = path.resolve(__dirname, 'dist');
      app.use(express.static(distDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/matchmake') || req.path.startsWith('/api')) {
          return next();
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  },
});

gameServer.define('race_room', RaceRoom);

await gameServer.listen(PORT, '0.0.0.0');
console.log(`Apex Velocity server listening on http://0.0.0.0:${PORT}`);
