import { Client, type Room } from '@colyseus/sdk';
import type { RaceRoomStateType, RacerStateType } from '../rooms/RaceState.ts';

function getColyseusEndpoint(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}`;
}

export interface JoinRoomParams {
  token?: string;
  username: string;
  vehicleId: string;
  paintColor: string;
  wheelColor: string;
  wheelStyle: string;
  spoiler: string;
  accessories: string;
  decal: string;
  trackId?: string;
  roomName?: string;
  isPrivate?: boolean;
  totalLaps?: number;
}

class MultiplayerSessionManager {
  private client: Client | null = null;
  public room: Room<any, RaceRoomStateType> | null = null;

  private getClient(): Client {
    if (!this.client) {
      this.client = new Client(getColyseusEndpoint());
    }
    return this.client;
  }

  async quickMatch(params: JoinRoomParams): Promise<Room<any, RaceRoomStateType>> {
    await this.leave();
    const client = this.getClient();
    const room = await client.joinOrCreate<RaceRoomStateType>('race_room', {
      ...params,
      isPrivate: false,
    });
    this.room = room;
    return room;
  }

  async createRoom(params: JoinRoomParams): Promise<Room<any, RaceRoomStateType>> {
    await this.leave();
    const client = this.getClient();
    const room = await client.create<RaceRoomStateType>('race_room', params);
    this.room = room;
    return room;
  }

  async joinById(roomId: string, params: JoinRoomParams): Promise<Room<any, RaceRoomStateType>> {
    await this.leave();
    const client = this.getClient();
    const room = await client.joinById<RaceRoomStateType>(roomId, params);
    this.room = room;
    return room;
  }

  async leave() {
    if (this.room) {
      try {
        await this.room.leave(true);
      } catch {
        // ignore if already left
      }
      this.room = null;
    }
  }

  extractRacers(state: RaceRoomStateType): RacerStateType[] {
    const list: RacerStateType[] = [];
    state.racers?.forEach((r) => list.push(r));
    return list;
  }
}

export const multiplayerManager = new MultiplayerSessionManager();
