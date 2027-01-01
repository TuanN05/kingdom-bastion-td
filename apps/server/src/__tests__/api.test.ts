import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  ALL_MAP_IDS,
  createDefaultSavePayload,
  type AuthResponseDTO,
  type LeaderboardResponseDTO,
  type SavePayload,
  type SubmitRunRequestDTO,
} from '@kingdom-bastion/shared';
import { buildApp } from '../app.js';

function makeValidCampaignRun(overrides: Partial<SubmitRunRequestDTO> = {}): SubmitRunRequestDTO {
  return {
    mapId: 'map_01',
    heroId: 'sir_roland',
    victory: true,
    wavesCleared: 10,
    livesRemaining: 19,
    score: 9200,
    enemiesDefeated: 150,
    goldEarned: 1800,
    towersBuilt: 9,
    durationSeconds: 310,
    clientVersion: '1.0.0',
    ...overrides,
  };
}

function makeValidEndlessRun(overrides: Partial<SubmitRunRequestDTO> = {}): SubmitRunRequestDTO {
  return {
    mapId: 'endless',
    heroId: 'lyra',
    victory: false,
    wavesCleared: 22,
    livesRemaining: 0,
    score: 26500,
    enemiesDefeated: 420,
    goldEarned: 5800,
    towersBuilt: 12,
    durationSeconds: 740,
    clientVersion: '1.0.0',
    ...overrides,
  };
}

describe('Kingdom Bastion TD Backend API', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = await buildApp({
      dbPath: ':memory:',
      logger: false,
      bcryptRounds: 4,
      rateLimitMax: 500,
    });
  });

  afterEach(async () => {
    await app.close();
  });

  describe('Health & Error Handling', () => {
    it('GET /api/health returns ok and connected SQLite status', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/health' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.status).toBe('ok');
      expect(body.db).toBe('connected');
      expect(typeof body.timestamp).toBe('string');
      expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
    });

    it('returns structured ApiErrorDTO for unknown routes', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/nonexistent' });
      expect(res.statusCode).toBe(404);
      const body = res.json();
      expect(body).toMatchObject({
        error: 'NOT_FOUND',
        statusCode: 404,
      });
    });
  });

  describe('Authentication & Guest-to-Account Upgrade', () => {
    it('creates and resumes a guest account by deviceId', async () => {
      const first = await app.inject({
        method: 'POST',
        url: '/api/auth/guest',
        payload: { deviceId: 'android-device-001', preferredUsername: 'KnightGuest' },
      });
      expect(first.statusCode).toBe(200);
      const firstBody = first.json<AuthResponseDTO>();
      expect(firstBody.token).toBeTruthy();
      expect(firstBody.user.isGuest).toBe(true);
      expect(firstBody.user.username).toBe('KnightGuest');

      // Re-authenticating with same deviceId resumes the same user
      const second = await app.inject({
        method: 'POST',
        url: '/api/auth/guest',
        payload: { deviceId: 'android-device-001' },
      });
      expect(second.statusCode).toBe(200);
      const secondBody = second.json<AuthResponseDTO>();
      expect(secondBody.user.id).toBe(firstBody.user.id);
      expect(secondBody.user.username).toBe('KnightGuest');

      // Protected /api/auth/me works with Bearer token
      const me = await app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { authorization: `Bearer ${secondBody.token}` },
      });
      expect(me.statusCode).toBe(200);
      expect(me.json().user).toEqual(firstBody.user);
    });

    it('rejects unauthenticated access to protected routes', async () => {
      const noToken = await app.inject({ method: 'GET', url: '/api/auth/me' });
      expect(noToken.statusCode).toBe(401);
      expect(noToken.json().error).toBe('UNAUTHORIZED');

      const badToken = await app.inject({
        method: 'GET',
        url: '/api/save',
        headers: { authorization: 'Bearer invalid.jwt.token' },
      });
      expect(badToken.statusCode).toBe(401);
    });

    it('registers a user with bcrypt password hash, rejects duplicates, and logs in', async () => {
      const reg = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username: 'SirRoland99', password: 'StrongPassword123!' },
      });
      expect(reg.statusCode).toBe(201);
      const regBody = reg.json<AuthResponseDTO>();
      expect(regBody.user.username).toBe('SirRoland99');
      expect(regBody.user.isGuest).toBe(false);
      expect(regBody.token).toBeTruthy();

      // Verify password is stored hashed, never plaintext
      const row = app.db
        .prepare('SELECT password_hash FROM users WHERE id = ?')
        .get(regBody.user.id) as { password_hash: string };
      expect(row.password_hash).toBeTruthy();
      expect(row.password_hash).not.toBe('StrongPassword123!');
      expect(row.password_hash.startsWith('$2')).toBe(true);

      // Duplicate username (case-insensitive) rejected with 409
      const dup = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username: 'sirroland99', password: 'AnotherPassword123!' },
      });
      expect(dup.statusCode).toBe(409);
      expect(dup.json().error).toBe('USERNAME_TAKEN');

      // Wrong password rejected
      const badLogin = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'SirRoland99', password: 'WrongPassword!' },
      });
      expect(badLogin.statusCode).toBe(401);
      expect(badLogin.json().error).toBe('INVALID_CREDENTIALS');

      // Valid login succeeds
      const goodLogin = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'SirRoland99', password: 'StrongPassword123!' },
      });
      expect(goodLogin.statusCode).toBe(200);
      const loginBody = goodLogin.json<AuthResponseDTO>();
      expect(loginBody.user.id).toBe(regBody.user.id);
      expect(loginBody.token).toBeTruthy();
    });

    it('upgrades an existing guest account while preserving cloud save and leaderboard scores', async () => {
      // 1. Create guest session
      const guestRes = await app.inject({
        method: 'POST',
        url: '/api/auth/guest',
        payload: { deviceId: 'pixel-8-pro-xyz' },
      });
      const guestAuth = guestRes.json<AuthResponseDTO>();

      // 2. Guest saves campaign progress
      const guestSave = createDefaultSavePayload({
        playerId: guestAuth.user.id,
        username: guestAuth.user.username,
        isGuest: true,
        deviceId: 'pixel-8-pro-xyz',
      });
      guestSave.profile.mapProgress.map_01.completed = true;
      guestSave.profile.mapProgress.map_01.bestStars = 3;
      guestSave.profile.mapProgress.map_01.bestScore = 9500;
      guestSave.profile.mapProgress.map_02.unlocked = true;
      guestSave.profile.totalStarsEarned = 3;

      const putSaveRes = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${guestAuth.token}` },
        payload: { save: guestSave },
      });
      expect(putSaveRes.statusCode).toBe(200);

      // 3. Guest submits a valid leaderboard run
      const submitRes = await app.inject({
        method: 'POST',
        url: '/api/leaderboard/submit',
        headers: { authorization: `Bearer ${guestAuth.token}` },
        payload: makeValidCampaignRun({ score: 9500 }),
      });
      expect(submitRes.statusCode).toBe(200);
      expect(submitRes.json().accepted).toBe(true);

      // 4. Guest registers a permanent account (using deviceId)
      const upgradeRes = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          username: 'BastionCommander',
          password: 'SecurePassword456!',
          deviceId: 'pixel-8-pro-xyz',
        },
      });
      expect(upgradeRes.statusCode).toBe(201);
      const upgraded = upgradeRes.json<AuthResponseDTO>();
      expect(upgraded.user.id).toBe(guestAuth.user.id);
      expect(upgraded.user.username).toBe('BastionCommander');
      expect(upgraded.user.isGuest).toBe(false);

      // 5. Cloud save is preserved and updated with the registered identity
      const saveAfter = await app.inject({
        method: 'GET',
        url: '/api/save',
        headers: { authorization: `Bearer ${upgraded.token}` },
      });
      expect(saveAfter.statusCode).toBe(200);
      const loadedSave: SavePayload = saveAfter.json().save;
      expect(loadedSave.profile.mapProgress.map_01.bestStars).toBe(3);
      expect(loadedSave.profile.mapProgress.map_02.unlocked).toBe(true);
      expect(loadedSave.profile.username).toBe('BastionCommander');
      expect(loadedSave.profile.isGuest).toBe(false);

      // 6. Leaderboard entry is preserved and shows the new registered username
      const lbAfter = await app.inject({
        method: 'GET',
        url: '/api/leaderboard/map_01',
        headers: { authorization: `Bearer ${upgraded.token}` },
      });
      expect(lbAfter.statusCode).toBe(200);
      const lbBody = lbAfter.json<LeaderboardResponseDTO>();
      expect(lbBody.entries).toHaveLength(1);
      expect(lbBody.entries[0].username).toBe('BastionCommander');
      expect(lbBody.entries[0].score).toBe(9500);
      expect(lbBody.playerEntry?.userId).toBe(upgraded.user.id);
    });
  });

  describe('Cloud Save & Optimistic Locking Conflict Merge', () => {
    it('returns default save initially, persists PUT saves, and rejects invalid payloads', async () => {
      const reg = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username: 'SaveTester', password: 'Password123!' },
      });
      const { token, user } = reg.json<AuthResponseDTO>();

      // Initial GET returns default save
      const initialGet = await app.inject({
        method: 'GET',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(initialGet.statusCode).toBe(200);
      expect(initialGet.json().isDefault).toBe(true);
      const save: SavePayload = initialGet.json().save;
      expect(save.version).toBe(1);
      expect(save.profile.mapProgress.map_01.unlocked).toBe(true);

      // Invalid payload rejected by Zod with 400
      const badPut = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: { version: 'not-a-number' } },
      });
      expect(badPut.statusCode).toBe(400);
      expect(badPut.json().error).toBe('VALIDATION_ERROR');

      // Valid PUT persists and increments version
      save.profile.mapProgress.map_01.completed = true;
      save.profile.mapProgress.map_01.bestStars = 2;
      save.profile.mapProgress.map_01.bestWave = 10;
      save.profile.totalStarsEarned = 2;

      const firstPut = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save },
      });
      expect(firstPut.statusCode).toBe(200);
      const putBody = firstPut.json();
      expect(putBody.status).toBe('accepted');
      expect(putBody.conflict).toBe(false);
      expect(putBody.save.version).toBe(2);
      expect(putBody.save.profile.playerId).toBe(user.id);

      // Subsequent GET returns persisted save
      const reload = await app.inject({
        method: 'GET',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(reload.statusCode).toBe(200);
      expect(reload.json().isDefault).toBe(false);
      expect(reload.json().save.version).toBe(2);
      expect(reload.json().save.profile.mapProgress.map_01.bestStars).toBe(2);
    });

    it('resolves optimistic version conflicts safely without losing higher stars or waves', async () => {
      const reg = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username: 'SyncHero', password: 'Password123!' },
      });
      const { token, user } = reg.json<AuthResponseDTO>();

      // Device A saves initial progress (map_01 = 2★) -> server version becomes 2
      const baseSave = createDefaultSavePayload({
        playerId: user.id,
        username: user.username,
        isGuest: false,
        deviceId: 'device-a',
        nowIso: '2026-12-01T10:00:00.000Z',
      });
      baseSave.profile.mapProgress.map_01.completed = true;
      baseSave.profile.mapProgress.map_01.bestStars = 2;
      baseSave.profile.mapProgress.map_01.bestWave = 10;
      baseSave.profile.mapProgress.map_02.unlocked = true;
      baseSave.profile.totalStarsEarned = 2;

      const put1 = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: baseSave },
      });
      const v2Save: SavePayload = put1.json().save;
      expect(v2Save.version).toBe(2);

      // Device A plays map_02 (3★, wave 11) and pushes -> server version becomes 3
      const deviceASave: SavePayload = structuredClone(v2Save);
      deviceASave.updatedAt = '2026-12-01T11:00:00.000Z';
      deviceASave.profile.mapProgress.map_02.completed = true;
      deviceASave.profile.mapProgress.map_02.bestStars = 3;
      deviceASave.profile.mapProgress.map_02.bestWave = 11;
      deviceASave.profile.mapProgress.map_03.unlocked = true;
      deviceASave.profile.totalStarsEarned = 5;
      deviceASave.profile.heroProgress.sir_roland.level = 4;
      deviceASave.profile.heroProgress.sir_roland.xp = 250;

      const put2 = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: deviceASave },
      });
      expect(put2.json().conflict).toBe(false);
      expect(put2.json().save.version).toBe(3);

      // Offline Device B (still on stale version 2!) beats map_01 with 3★ and reaches endless wave 19
      const deviceBSave: SavePayload = structuredClone(v2Save);
      deviceBSave.deviceId = 'device-b';
      deviceBSave.updatedAt = '2026-12-01T12:00:00.000Z';
      deviceBSave.profile.mapProgress.map_01.bestStars = 3;
      deviceBSave.profile.mapProgress.map_01.bestScore = 10400;
      deviceBSave.profile.mapProgress.endless.unlocked = true;
      deviceBSave.profile.mapProgress.endless.bestWave = 19;
      deviceBSave.profile.mapProgress.endless.bestScore = 21000;
      deviceBSave.profile.heroProgress.lyra.level = 3;
      deviceBSave.profile.heroProgress.lyra.xp = 120;

      const conflictPut = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: deviceBSave },
      });
      expect(conflictPut.statusCode).toBe(200);
      const mergedResp = conflictPut.json();
      expect(mergedResp.conflict).toBe(true);
      expect(mergedResp.status).toBe('merged');
      expect(mergedResp.save.version).toBe(4);

      // Verify neither device's progress was lost
      const merged: SavePayload = mergedResp.save;
      expect(merged.profile.mapProgress.map_01.bestStars).toBe(3);
      expect(merged.profile.mapProgress.map_01.bestScore).toBe(10400);
      expect(merged.profile.mapProgress.map_02.bestStars).toBe(3);
      expect(merged.profile.mapProgress.map_02.bestWave).toBe(11);
      expect(merged.profile.mapProgress.map_03.unlocked).toBe(true);
      expect(merged.profile.mapProgress.endless.bestWave).toBe(19);
      expect(merged.profile.totalStarsEarned).toBe(6);
      expect(merged.profile.heroProgress.sir_roland.level).toBe(4);
      expect(merged.profile.heroProgress.lyra.level).toBe(3);

      // Stale client with strictly inferior progress gets server_newer + conflict: true
      const staleInferior = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: v2Save },
      });
      expect(staleInferior.statusCode).toBe(200);
      expect(staleInferior.json().conflict).toBe(true);
      expect(staleInferior.json().status).toBe('server_newer');
      expect(staleInferior.json().save.version).toBe(4);
    });
  });

  describe('Leaderboard & Anti-Cheat Validation', () => {
    async function createUser(username: string): Promise<AuthResponseDTO> {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username, password: 'Password123!' },
      });
      expect(res.statusCode).toBe(201);
      return res.json<AuthResponseDTO>();
    }

    it('accepts valid campaign & endless runs, ranks players accurately, and supports difficulty filtering', async () => {
      const alice = await createUser('AliceArcher');
      const bob = await createUser('BobBastion');
      const cara = await createUser('CaraCannon');

      // Submit campaign runs on map_01 (normal)
      const rAlice = await app.inject({
        method: 'POST',
        url: '/api/leaderboard/submit',
        headers: { authorization: `Bearer ${alice.token}` },
        payload: { ...makeValidCampaignRun({ score: 8500, livesRemaining: 16 }), difficulty: 'normal' },
      });
      expect(rAlice.statusCode).toBe(200);
      expect(rAlice.json()).toMatchObject({
        accepted: true,
        rank: 1,
        personalBest: true,
        starsAwarded: 2,
      });

      const rBob = await app.inject({
        method: 'POST',
        url: '/api/leaderboard/submit',
        headers: { authorization: `Bearer ${bob.token}` },
        payload: { ...makeValidCampaignRun({ score: 9800, livesRemaining: 20 }), difficulty: 'normal' },
      });
      expect(rBob.statusCode).toBe(200);
      expect(rBob.json()).toMatchObject({
        accepted: true,
        rank: 1,
        personalBest: true,
        starsAwarded: 3,
      });

      const rCara = await app.inject({
        method: 'POST',
        url: '/api/leaderboard/submit',
        headers: { authorization: `Bearer ${cara.token}` },
        payload: { ...makeValidCampaignRun({ score: 9100, livesRemaining: 18 }), difficulty: 'normal' },
      });
      expect(rCara.statusCode).toBe(200);
      expect(rCara.json()).toMatchObject({
        accepted: true,
        rank: 2,
        personalBest: true,
        starsAwarded: 3,
      });

      // Lower score by Bob does not downgrade personal best
      const rBobLower = await app.inject({
        method: 'POST',
        url: '/api/leaderboard/submit',
        headers: { authorization: `Bearer ${bob.token}` },
        payload: { ...makeValidCampaignRun({ score: 7000, livesRemaining: 12 }), difficulty: 'normal' },
      });
      expect(rBobLower.statusCode).toBe(200);
      expect(rBobLower.json().personalBest).toBe(false);
      expect(rBobLower.json().entry.score).toBe(9800);

      // Bob also submits a hard difficulty run
      const rBobHard = await app.inject({
        method: 'POST',
        url: '/api/leaderboard/submit',
        headers: { authorization: `Bearer ${bob.token}` },
        payload: { ...makeValidCampaignRun({ score: 9600, livesRemaining: 19 }), difficulty: 'hard' },
      });
      expect(rBobHard.statusCode).toBe(200);

      // Query map_01 leaderboard (normal) as Alice
      const lbNormal = await app.inject({
        method: 'GET',
        url: '/api/leaderboard/map_01?difficulty=normal',
        headers: { authorization: `Bearer ${alice.token}` },
      });
      expect(lbNormal.statusCode).toBe(200);
      const lbBody = lbNormal.json<LeaderboardResponseDTO>();
      expect(lbBody.totalEntries).toBe(3);
      expect(lbBody.entries.map((e) => [e.rank, e.username, e.score])).toEqual([
        [1, 'BobBastion', 9800],
        [2, 'CaraCannon', 9100],
        [3, 'AliceArcher', 8500],
      ]);
      expect(lbBody.playerEntry).toMatchObject({
        rank: 3,
        username: 'AliceArcher',
        score: 8500,
      });

      // Query map_01 leaderboard (hard)
      const lbHard = await app.inject({
        method: 'GET',
        url: '/api/leaderboard/map_01?difficulty=hard',
      });
      expect(lbHard.statusCode).toBe(200);
      expect(lbHard.json().entries).toHaveLength(1);
      expect(lbHard.json().entries[0].username).toBe('BobBastion');
      expect(lbHard.json().playerEntry).toBeNull();

      // Valid endless run accepted & awarded 3 stars for >= 20 waves
      const endlessRes = await app.inject({
        method: 'POST',
        url: '/api/leaderboard/submit',
        headers: { authorization: `Bearer ${alice.token}` },
        payload: makeValidEndlessRun(),
      });
      expect(endlessRes.statusCode).toBe(200);
      expect(endlessRes.json()).toMatchObject({
        accepted: true,
        rank: 1,
        starsAwarded: 3,
      });
      expect(endlessRes.json().entry.mapId).toBe('endless');
      expect(endlessRes.json().entry.wavesCleared).toBe(22);
    });

    it('rejects cheated/impossible runs with HTTP 422 and never persists them', async () => {
      const cheater = await createUser('CheaterMcGee');

      const tamperedCases: Array<{ name: string; payload: SubmitRunRequestDTO }> = [
        {
          name: 'impossible score',
          payload: makeValidCampaignRun({ score: 9_999_999 }),
        },
        {
          name: 'impossible gold earned',
          payload: makeValidCampaignRun({ goldEarned: 500_000 }),
        },
        {
          name: 'impossibly short duration',
          payload: makeValidCampaignRun({ durationSeconds: 4 }),
        },
        {
          name: 'impossible enemies defeated',
          payload: makeValidCampaignRun({ enemiesDefeated: 50_000 }),
        },
        {
          name: 'fake campaign victory before final wave',
          payload: makeValidCampaignRun({ victory: true, wavesCleared: 3 }),
        },
        {
          name: 'lives exceeding map startingLives',
          payload: makeValidCampaignRun({ livesRemaining: 99 }),
        },
        {
          name: 'negative score',
          payload: makeValidCampaignRun({ score: -500 }),
        },
      ];

      for (const tc of tamperedCases) {
        const res = await app.inject({
          method: 'POST',
          url: '/api/leaderboard/submit',
          headers: { authorization: `Bearer ${cheater.token}` },
          payload: tc.payload,
        });

        expect(res.statusCode, `Case "${tc.name}" should be 422`).toBe(422);
        const body = res.json();
        expect(body.accepted).toBe(false);
        expect(body.error).toBe('RUN_VALIDATION_FAILED');
        expect(typeof body.reason).toBe('string');
        expect(body.reason.length).toBeGreaterThan(5);
      }

      // Confirm none of the rejected runs entered the leaderboard
      const lb = await app.inject({ method: 'GET', url: '/api/leaderboard/map_01' });
      expect(lb.statusCode).toBe(200);
      expect(lb.json().entries).toHaveLength(0);
    });
  });

  describe('Remote Balance Config', () => {
    it('GET /api/config/remote returns live balance multipliers and reflects DB overrides', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/config/remote' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.configVersion).toBe('1.0.0');
      expect(body.maintenanceMode).toBe(false);
      expect(body.featureFlags).toEqual({
        endlessModeEnabled: true,
        cloudSyncEnabled: true,
        leaderboardEnabled: true,
      });
      expect(body.balanceOverrides).toEqual({
        goldMultiplier: 1.0,
        enemyHpMultiplier: 1.0,
      });
      expect(body.config).toEqual({
        configVersion: '1.0.0',
        maintenanceMode: false,
        minClientVersion: '1.0.0',
        dailyChallengeMapId: 'map_01',
        featureFlags: {
          endlessModeEnabled: true,
          cloudSyncEnabled: true,
          leaderboardEnabled: true,
        },
        balanceOverrides: {
          goldMultiplier: 1.0,
          enemyHpMultiplier: 1.0,
        },
      });

      // Simulate a live balance patch in SQLite without restarting the server
      const updatedConfig = {
        ...body.config,
        configVersion: '1.0.1-hotfix',
        dailyChallengeMapId: 'map_03',
        balanceOverrides: {
          goldMultiplier: 1.15,
          enemyHpMultiplier: 0.9,
        },
      };
      app.db
        .prepare('UPDATE remote_config SET version = 2, config_json = ?, updated_at = ? WHERE id = 1')
        .run(JSON.stringify(updatedConfig), new Date().toISOString());

      const hotfixRes = await app.inject({ method: 'GET', url: '/api/config/remote' });
      expect(hotfixRes.statusCode).toBe(200);
      expect(hotfixRes.json().version).toBe(2);
      expect(hotfixRes.json().configVersion).toBe('1.0.1-hotfix');
      expect(hotfixRes.json().balanceOverrides).toEqual({
        goldMultiplier: 1.15,
        enemyHpMultiplier: 0.9,
      });
    });
  });

  describe('Security, Rate Limiting & SQLite WAL Persistence', () => {
    it('supports upgrading a guest account via Bearer JWT without passing deviceId', async () => {
      const guestRes = await app.inject({
        method: 'POST',
        url: '/api/auth/guest',
        payload: { deviceId: 'bearer-upgrade-device' },
      });
      const guest = guestRes.json<AuthResponseDTO>();

      const upgradeRes = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        headers: { authorization: `Bearer ${guest.token}` },
        payload: { username: 'JwtUpgradedHero', password: 'Password789!' },
      });
      expect(upgradeRes.statusCode).toBe(201);
      const upgraded = upgradeRes.json<AuthResponseDTO>();
      expect(upgraded.user.id).toBe(guest.user.id);
      expect(upgraded.user.isGuest).toBe(false);
      expect(upgraded.user.username).toBe('JwtUpgradedHero');
    });

    it('enforces @fastify/rate-limit with structured 429 ApiErrorDTO', async () => {
      const limitedApp = await buildApp({
        dbPath: ':memory:',
        logger: false,
        rateLimitMax: 2,
      });

      try {
        expect((await limitedApp.inject({ method: 'GET', url: '/api/health' })).statusCode).toBe(200);
        expect((await limitedApp.inject({ method: 'GET', url: '/api/health' })).statusCode).toBe(200);
        const third = await limitedApp.inject({ method: 'GET', url: '/api/health' });
        expect(third.statusCode).toBe(429);
        expect(third.json()).toMatchObject({
          error: 'TOO_MANY_REQUESTS',
          statusCode: 429,
        });
      } finally {
        await limitedApp.close();
      }
    });

    it('persists SQLite data in WAL mode across server restarts', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-td-server-'));
      const dbPath = path.join(tmpDir, 'test.sqlite');

      try {
        const app1 = await buildApp({ dbPath, logger: false, bcryptRounds: 4 });
        const journalMode = app1.db.pragma('journal_mode', { simple: true });
        expect(String(journalMode).toLowerCase()).toBe('wal');

        const reg = await app1.inject({
          method: 'POST',
          url: '/api/auth/register',
          payload: { username: 'PersistentKnight', password: 'Password123!' },
        });
        expect(reg.statusCode).toBe(201);
        await app1.close();

        const app2 = await buildApp({ dbPath, logger: false, bcryptRounds: 4 });
        const login = await app2.inject({
          method: 'POST',
          url: '/api/auth/login',
          payload: { username: 'PersistentKnight', password: 'Password123!' },
        });
        expect(login.statusCode).toBe(200);
        expect(login.json<AuthResponseDTO>().user.username).toBe('PersistentKnight');
        await app2.close();
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });

  describe('Packages B + C: Ignis Hero, Heroic/Iron Modes & Extended Cloud Save Merge', () => {
    async function createUser(username: string): Promise<AuthResponseDTO> {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username, password: 'Password123!' },
      });
      expect(res.statusCode).toBe(201);
      return res.json<AuthResponseDTO>();
    }

    it('accepts Ignis hero runs and validates Heroic & Iron challenge modes accurately', async () => {
      const pyromancer = await createUser('IgnisMaster');

      // Valid Ignis Campaign victory on map_02
      const ignisCampaign = await app.inject({
        method: 'POST',
        url: '/api/leaderboard/submit',
        headers: { authorization: `Bearer ${pyromancer.token}` },
        payload: makeValidCampaignRun({
          mapId: 'map_02',
          heroId: 'ignis',
          mode: 'campaign',
          wavesCleared: 11,
          livesRemaining: 20,
          score: 11200,
          enemiesDefeated: 170,
          goldEarned: 2100,
          durationSeconds: 340,
        }),
      });
      expect(ignisCampaign.statusCode).toBe(200);
      expect(ignisCampaign.json()).toMatchObject({
        accepted: true,
        starsAwarded: 3,
        entry: {
          heroId: 'ignis',
          mapId: 'map_02',
          score: 11200,
        },
      });

      // Valid Heroic Challenge run on map_01 (6 waves, 1 life -> 1★)
      const heroicValid = await app.inject({
        method: 'POST',
        url: '/api/leaderboard/submit',
        headers: { authorization: `Bearer ${pyromancer.token}` },
        payload: makeValidCampaignRun({
          mapId: 'map_01',
          heroId: 'ignis',
          mode: 'heroic',
          victory: true,
          wavesCleared: 6,
          livesRemaining: 1,
          score: 7800,
          enemiesDefeated: 110,
          goldEarned: 1900,
          durationSeconds: 180,
        }),
      });
      expect(heroicValid.statusCode).toBe(200);
      expect(heroicValid.json()).toMatchObject({
        accepted: true,
        starsAwarded: 1,
        entry: {
          heroId: 'ignis',
          mapId: 'map_01',
          wavesCleared: 6,
        },
      });

      // Valid Iron Challenge run on map_03 (1 mega-wave, 1 life -> 1★)
      const ironValid = await app.inject({
        method: 'POST',
        url: '/api/leaderboard/submit',
        headers: { authorization: `Bearer ${pyromancer.token}` },
        payload: makeValidCampaignRun({
          mapId: 'map_03',
          heroId: 'ignis',
          mode: 'iron',
          victory: true,
          wavesCleared: 1,
          livesRemaining: 1,
          score: 5200,
          enemiesDefeated: 85,
          goldEarned: 1650,
          durationSeconds: 95,
        }),
      });
      expect(ironValid.statusCode).toBe(200);
      expect(ironValid.json()).toMatchObject({
        accepted: true,
        starsAwarded: 1,
        entry: {
          heroId: 'ignis',
          mapId: 'map_03',
          wavesCleared: 1,
        },
      });

      // Invalid Heroic run: 2 lives remaining exceeds Heroic 1-life cap -> 422
      const heroicBadLives = await app.inject({
        method: 'POST',
        url: '/api/leaderboard/submit',
        headers: { authorization: `Bearer ${pyromancer.token}` },
        payload: makeValidCampaignRun({
          mapId: 'map_01',
          heroId: 'ignis',
          mode: 'heroic',
          victory: true,
          wavesCleared: 6,
          livesRemaining: 2,
          score: 6500,
          durationSeconds: 150,
        }),
      });
      expect(heroicBadLives.statusCode).toBe(422);
      expect(heroicBadLives.json().accepted).toBe(false);

      // Invalid Heroic run: 10 waves exceeds Heroic 6-wave cap -> 422
      const heroicBadWaves = await app.inject({
        method: 'POST',
        url: '/api/leaderboard/submit',
        headers: { authorization: `Bearer ${pyromancer.token}` },
        payload: makeValidCampaignRun({
          mapId: 'map_01',
          heroId: 'ignis',
          mode: 'heroic',
          victory: true,
          wavesCleared: 10,
          livesRemaining: 1,
          score: 6500,
          durationSeconds: 180,
        }),
      });
      expect(heroicBadWaves.statusCode).toBe(422);
      expect(heroicBadWaves.json().accepted).toBe(false);

      // Invalid Iron run: 2 waves exceeds Iron 1-mega-wave cap -> 422
      const ironBadWaves = await app.inject({
        method: 'POST',
        url: '/api/leaderboard/submit',
        headers: { authorization: `Bearer ${pyromancer.token}` },
        payload: makeValidCampaignRun({
          mapId: 'map_03',
          heroId: 'sir_roland',
          mode: 'iron',
          victory: true,
          wavesCleared: 2,
          livesRemaining: 1,
          score: 4000,
          durationSeconds: 90,
        }),
      });
      expect(ironBadWaves.statusCode).toBe(422);
      expect(ironBadWaves.json().accepted).toBe(false);
    });

    it('preserves achievements, bestiary, Heroic/Iron clears, tutorial, Ignis XP, and stars on OCC merge', async () => {
      const { token, user } = await createUser('OccMergerBC');

      // Initial save -> version 2
      const baseSave = createDefaultSavePayload({
        playerId: user.id,
        username: user.username,
        isGuest: false,
        deviceId: 'pc-desktop',
        nowIso: '2026-12-20T10:00:00.000Z',
      });
      baseSave.profile.mapProgress.map_01.completed = true;
      baseSave.profile.mapProgress.map_01.bestStars = 3;
      baseSave.profile.mapProgress.map_02.unlocked = true;
      baseSave.profile.discoveredEnemies = ['goblin', 'wolf'];
      baseSave.profile.unlockedAchievements = ['first_victory'];

      const put1 = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: baseSave },
      });
      expect(put1.statusCode).toBe(200);
      const v2: SavePayload = put1.json().save;
      expect(v2.version).toBe(2);

      // Device A clears map_01 Heroic, discovers orc_knight & harpy, unlocks heroic_champion, finishes tutorial -> version 3
      const deviceA: SavePayload = structuredClone(v2);
      deviceA.updatedAt = '2026-12-20T11:00:00.000Z';
      deviceA.profile.mapProgress.map_01.heroicCleared = true;
      deviceA.profile.mapProgress.map_02.completed = true;
      deviceA.profile.mapProgress.map_02.bestStars = 3;
      deviceA.profile.discoveredEnemies = ['goblin', 'wolf', 'orc_knight', 'harpy'];
      deviceA.profile.unlockedAchievements = ['first_victory', 'heroic_champion'];
      deviceA.profile.tutorialCompleted = true;
      deviceA.profile.heroProgress.ignis = { heroId: 'ignis', unlocked: true, level: 2, xp: 80 };

      const put2 = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: deviceA },
      });
      expect(put2.statusCode).toBe(200);
      expect(put2.json().save.version).toBe(3);

      // Stale Device B (version 2!) clears map_01 Iron, discovers golem & wyvern, unlocks iron_will & shatter_master, levels Ignis to 4
      const deviceB: SavePayload = structuredClone(v2);
      deviceB.deviceId = 'android-phone';
      deviceB.updatedAt = '2026-12-20T12:00:00.000Z';
      deviceB.profile.mapProgress.map_01.ironCleared = true;
      deviceB.profile.discoveredEnemies = ['goblin', 'golem', 'wyvern'];
      deviceB.profile.unlockedAchievements = ['first_victory', 'iron_will', 'shatter_master'];
      deviceB.profile.tutorialCompleted = false;
      deviceB.profile.heroProgress.ignis = { heroId: 'ignis', unlocked: true, level: 4, xp: 340 };

      const conflictRes = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: deviceB },
      });
      expect(conflictRes.statusCode).toBe(200);
      const body = conflictRes.json();
      expect(body.conflict).toBe(true);
      expect(body.status).toBe('merged');
      expect(body.save.version).toBe(4);

      const merged: SavePayload = body.save;
      expect(merged.profile.mapProgress.map_01.heroicCleared).toBe(true);
      expect(merged.profile.mapProgress.map_01.ironCleared).toBe(true);
      expect(merged.profile.tutorialCompleted).toBe(true);
      expect(merged.profile.discoveredEnemies).toEqual(
        expect.arrayContaining(['goblin', 'wolf', 'orc_knight', 'harpy', 'golem', 'wyvern']),
      );
      expect(merged.profile.discoveredEnemies).toHaveLength(6);
      expect(merged.profile.unlockedAchievements).toEqual(
        expect.arrayContaining(['first_victory', 'heroic_champion', 'iron_will', 'shatter_master']),
      );
      expect(merged.profile.unlockedAchievements).toHaveLength(4);
      expect(merged.profile.heroProgress.ignis).toEqual({
        heroId: 'ignis',
        unlocked: true,
        level: 4,
        xp: 340,
      });
      // Stars: map_01 (3★ + Heroic 1★ + Iron 1★ = 5) + map_02 (3★) + 4 achievements (4★) = 12★
      expect(merged.profile.totalStarsEarned).toBe(12);
    });

    it('remains 100% backward-compatible with legacy 2-hero saves stored in SQLite or sent by older clients', async () => {
      const { token, user } = await createUser('LegacyPlayer');

      // Insert a pre-Package-B save row directly into SQLite (no ignis, no heroicCleared/ironCleared, no bestiary/achievements)
      const legacySave = createDefaultSavePayload({
        playerId: user.id,
        username: user.username,
        isGuest: false,
        deviceId: 'old-client',
      });
      const legacyJson = JSON.parse(JSON.stringify(legacySave));
      delete legacyJson.profile.heroProgress.ignis;
      delete legacyJson.profile.discoveredEnemies;
      delete legacyJson.profile.unlockedAchievements;
      delete legacyJson.profile.tutorialCompleted;
      for (const mp of Object.values(legacyJson.profile.mapProgress) as Array<Record<string, unknown>>) {
        delete mp.heroicCleared;
        delete mp.ironCleared;
      }
      legacyJson.profile.mapProgress.map_01.completed = true;
      legacyJson.profile.mapProgress.map_01.bestStars = 3;
      legacyJson.profile.totalStarsEarned = 3;

      app.db
        .prepare('INSERT INTO saves (user_id, version, payload_json, updated_at) VALUES (?, ?, ?, ?)')
        .run(user.id, 2, JSON.stringify(legacyJson), new Date().toISOString());

      // GET /api/save backfills all Package B+C fields seamlessly
      const loaded = await app.inject({
        method: 'GET',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(loaded.statusCode).toBe(200);
      const loadedSave: SavePayload = loaded.json().save;
      expect(loadedSave.profile.heroProgress.ignis).toEqual({
        heroId: 'ignis',
        unlocked: false,
        level: 1,
        xp: 0,
      });
      expect(loadedSave.profile.discoveredEnemies).toEqual([]);
      expect(loadedSave.profile.unlockedAchievements).toEqual([]);
      expect(loadedSave.profile.tutorialCompleted).toBe(false);
      expect(loadedSave.profile.mapProgress.map_01.heroicCleared).toBe(false);
      expect(loadedSave.profile.mapProgress.map_01.ironCleared).toBe(false);

      // PUT /api/save from an older 2-hero client payload also validates and persists cleanly
      legacyJson.version = 2;
      const putLegacy = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: legacyJson },
      });
      expect(putLegacy.statusCode).toBe(200);
      expect(putLegacy.json().save.version).toBe(3);
      expect(putLegacy.json().save.profile.heroProgress.ignis.heroId).toBe('ignis');
    });

    it('validates and preserves optional gameplay.language ("en" | "vi") across save and OCC merge', async () => {
      const { token, user } = await createUser('BilingualPlayer');

      const baseSave = createDefaultSavePayload({
        playerId: user.id,
        username: user.username,
        isGuest: false,
        deviceId: 'vn-android',
        nowIso: '2026-12-23T10:00:00.000Z',
      });
      (baseSave.profile.gameplay as { language?: 'en' | 'vi' }).language = 'vi';

      // Valid language 'vi' is accepted and persisted
      const putVi = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: baseSave },
      });
      expect(putVi.statusCode).toBe(200);
      expect(putVi.json().save.profile.gameplay.language).toBe('vi');

      const getVi = await app.inject({
        method: 'GET',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(getVi.statusCode).toBe(200);
      expect(getVi.json().save.profile.gameplay.language).toBe('vi');

      // Invalid language code is rejected by Zod with 400
      const invalidLangSave = structuredClone(putVi.json().save);
      invalidLangSave.profile.gameplay.language = 'fr';
      const badLang = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: invalidLangSave },
      });
      expect(badLang.statusCode).toBe(400);
      expect(badLang.json().error).toBe('VALIDATION_ERROR');

      // Advance server to version 3 with 'vi'
      const v2Save = putVi.json().save;
      const v2Updated = structuredClone(v2Save);
      v2Updated.updatedAt = '2026-12-23T11:00:00.000Z';
      v2Updated.profile.mapProgress.map_01.completed = true;
      v2Updated.profile.mapProgress.map_01.bestStars = 3;
      const putV3 = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: v2Updated },
      });
      expect(putV3.statusCode).toBe(200);
      expect(putV3.json().save.version).toBe(3);

      // Stale client (version 2, newer timestamp, missing `language` field) triggers OCC merge -> preserves 'vi'
      const staleNoLang = structuredClone(v2Save);
      staleNoLang.updatedAt = new Date(Date.now() + 60_000).toISOString();
      delete staleNoLang.profile.gameplay.language;
      staleNoLang.profile.discoveredEnemies = ['goblin'];

      const mergeKeepVi = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: staleNoLang },
      });
      expect(mergeKeepVi.statusCode).toBe(200);
      expect(mergeKeepVi.json().conflict).toBe(true);
      expect(mergeKeepVi.json().status).toBe('merged');
      expect(mergeKeepVi.json().save.profile.gameplay.language).toBe('vi');

      // Stale client (version 2, newer timestamp than server, explicit 'en') updates language to 'en' on merge
      const staleEn = structuredClone(v2Save);
      staleEn.updatedAt = new Date(Date.now() + 120_000).toISOString();
      staleEn.profile.gameplay.language = 'en';
      staleEn.profile.discoveredEnemies = ['wolf'];

      const mergeToEn = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: staleEn },
      });
      expect(mergeToEn.statusCode).toBe(200);
      expect(mergeToEn.json().conflict).toBe(true);
      expect(mergeToEn.json().save.profile.gameplay.language).toBe('en');
    });
  });

  describe('5-Region × 16-Map Expansion & Legacy 6-Map Compatibility', () => {
    async function createUser(username: string): Promise<AuthResponseDTO> {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username, password: 'Password123!' },
      });
      expect(res.statusCode).toBe(201);
      return res.json<AuthResponseDTO>();
    }

    it('persists 16-map saves with seenRegions and unions seenRegions & unlock chain on OCC merge', async () => {
      const { token, user } = await createUser('ExpeditionLeader');

      // Initial save -> version 2
      const baseSave = createDefaultSavePayload({
        playerId: user.id,
        username: user.username,
        isGuest: false,
        deviceId: 'pc-atlas',
      });
      expect(Object.keys(baseSave.profile.mapProgress)).toHaveLength(16);
      baseSave.profile.mapProgress.map_01.completed = true;
      baseSave.profile.mapProgress.map_01.bestStars = 3;
      baseSave.profile.seenRegions = ['region_01'];

      const put1 = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: baseSave },
      });
      expect(put1.statusCode).toBe(200);
      const v2: SavePayload = put1.json().save;
      expect(v2.version).toBe(2);
      // Completing map_01 automatically unlocks map_01_b via canonical unlockAfter chain
      expect(v2.profile.mapProgress.map_01_b.unlocked).toBe(true);
      expect(v2.profile.seenRegions).toEqual(['region_01']);

      // Device A clears map_01_b and sees region_02 -> version 3
      const deviceA: SavePayload = structuredClone(v2);
      deviceA.updatedAt = new Date(Date.now() + 30_000).toISOString();
      deviceA.profile.mapProgress.map_01_b.completed = true;
      deviceA.profile.mapProgress.map_01_b.bestStars = 3;
      deviceA.profile.mapProgress.map_01_b.bestWave = 10;
      deviceA.profile.seenRegions = ['region_01', 'region_02'];

      const put2 = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: deviceA },
      });
      expect(put2.statusCode).toBe(200);
      expect(put2.json().save.version).toBe(3);
      expect(put2.json().save.profile.mapProgress.map_01_c.unlocked).toBe(true);

      // Stale Device B (version 2) clears map_01_c and sees region_03 -> OCC merge
      const deviceB: SavePayload = structuredClone(v2);
      deviceB.deviceId = 'tablet-atlas';
      deviceB.updatedAt = new Date(Date.now() + 60_000).toISOString();
      deviceB.profile.mapProgress.map_01_c.unlocked = true;
      deviceB.profile.mapProgress.map_01_c.completed = true;
      deviceB.profile.mapProgress.map_01_c.bestStars = 2;
      deviceB.profile.mapProgress.map_01_c.bestWave = 11;
      deviceB.profile.seenRegions = ['region_01', 'region_03'];

      const mergedRes = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: deviceB },
      });
      expect(mergedRes.statusCode).toBe(200);
      const body = mergedRes.json();
      expect(body.conflict).toBe(true);
      expect(body.status).toBe('merged');
      const merged: SavePayload = body.save;

      expect(Object.keys(merged.profile.mapProgress)).toHaveLength(16);
      expect(merged.profile.mapProgress.map_01_b.bestStars).toBe(3);
      expect(merged.profile.mapProgress.map_01_c.bestStars).toBe(2);
      // Completing map_01_c unlocks region 2's opening stage map_02_a
      expect(merged.profile.mapProgress.map_02_a.unlocked).toBe(true);
      expect(merged.profile.seenRegions).toEqual(['region_01', 'region_02', 'region_03']);
      expect(merged.profile.totalStarsEarned).toBe(8);
    });

    it('accepts valid run submissions & serves leaderboards on newly added region maps', async () => {
      const scout = await createUser('BridgeDefender');
      const knight = await createUser('CausewayWarden');

      // Valid campaign victory on map_01_b (10 waves)
      const r1 = await app.inject({
        method: 'POST',
        url: '/api/leaderboard/submit',
        headers: { authorization: `Bearer ${scout.token}` },
        payload: makeValidCampaignRun({
          mapId: 'map_01_b',
          heroId: 'lyra',
          wavesCleared: 10,
          livesRemaining: 19,
          score: 8800,
          enemiesDefeated: 145,
          goldEarned: 1750,
          durationSeconds: 290,
        }),
      });
      expect(r1.statusCode).toBe(200);
      expect(r1.json()).toMatchObject({
        accepted: true,
        rank: 1,
        starsAwarded: 3,
        entry: { mapId: 'map_01_b', username: 'BridgeDefender', score: 8800 },
      });

      // Higher score on map_01_b from second player
      const r2 = await app.inject({
        method: 'POST',
        url: '/api/leaderboard/submit',
        headers: { authorization: `Bearer ${knight.token}` },
        payload: makeValidCampaignRun({
          mapId: 'map_01_b',
          heroId: 'ignis',
          wavesCleared: 10,
          livesRemaining: 20,
          score: 9400,
          enemiesDefeated: 150,
          goldEarned: 1820,
          durationSeconds: 300,
        }),
      });
      expect(r2.statusCode).toBe(200);
      expect(r2.json().rank).toBe(1);

      // Query leaderboard for map_01_b
      const lb = await app.inject({
        method: 'GET',
        url: '/api/leaderboard/map_01_b',
        headers: { authorization: `Bearer ${scout.token}` },
      });
      expect(lb.statusCode).toBe(200);
      const lbBody = lb.json<LeaderboardResponseDTO>();
      expect(lbBody.mapId).toBe('map_01_b');
      expect(lbBody.totalEntries).toBe(2);
      expect(lbBody.entries.map((e) => [e.rank, e.username, e.score])).toEqual([
        [1, 'CausewayWarden', 9400],
        [2, 'BridgeDefender', 8800],
      ]);
      expect(lbBody.playerEntry?.rank).toBe(2);

      // Valid campaign victory on map_02_a (11 waves)
      const r2a = await app.inject({
        method: 'POST',
        url: '/api/leaderboard/submit',
        headers: { authorization: `Bearer ${knight.token}` },
        payload: makeValidCampaignRun({
          mapId: 'map_02_a',
          heroId: 'sir_roland',
          wavesCleared: 11,
          livesRemaining: 16,
          score: 9600,
          enemiesDefeated: 160,
          goldEarned: 1950,
          durationSeconds: 330,
        }),
      });
      expect(r2a.statusCode).toBe(200);
      expect(r2a.json()).toMatchObject({
        accepted: true,
        starsAwarded: 2,
        entry: { mapId: 'map_02_a', wavesCleared: 11 },
      });

      // Anti-cheat still rejects tampered score on new map_02_a
      const cheated = await app.inject({
        method: 'POST',
        url: '/api/leaderboard/submit',
        headers: { authorization: `Bearer ${scout.token}` },
        payload: makeValidCampaignRun({
          mapId: 'map_02_a',
          wavesCleared: 11,
          score: 9_999_999,
          durationSeconds: 300,
        }),
      });
      expect(cheated.statusCode).toBe(422);
      expect(cheated.json().accepted).toBe(false);
    });

    it('accepts and merges legacy 6-map save payloads without losing new 16-map progress', async () => {
      const { token, user } = await createUser('Legacy6MapHero');

      // Server already has a 16-map save at version 3 with progress on map_01_b & seenRegions
      const modernSave = createDefaultSavePayload({
        playerId: user.id,
        username: user.username,
        isGuest: false,
        deviceId: 'new-client',
      });
      modernSave.profile.mapProgress.map_01.completed = true;
      modernSave.profile.mapProgress.map_01.bestStars = 2;
      modernSave.profile.mapProgress.map_01_b.unlocked = true;
      modernSave.profile.mapProgress.map_01_b.completed = true;
      modernSave.profile.mapProgress.map_01_b.bestStars = 3;
      modernSave.profile.seenRegions = ['region_01', 'region_02'];

      const put1 = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: modernSave },
      });
      expect(put1.statusCode).toBe(200);
      const put2 = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: put1.json().save },
      });
      expect(put2.statusCode).toBe(200);
      expect(put2.json().save.version).toBe(3);

      // Build a legacy 6-map payload (only original 6 map keys, no seenRegions) at stale version 2
      const legacyPayload = JSON.parse(JSON.stringify(modernSave));
      legacyPayload.version = 2;
      legacyPayload.updatedAt = new Date(Date.now() + 60_000).toISOString();
      delete legacyPayload.profile.seenRegions;
      const legacyKeys = new Set(['map_01', 'map_02', 'map_03', 'map_04', 'map_05', 'endless']);
      for (const mapId of Object.keys(legacyPayload.profile.mapProgress)) {
        if (!legacyKeys.has(mapId)) {
          delete legacyPayload.profile.mapProgress[mapId];
        }
      }
      // Legacy client improved map_01 to 3★
      legacyPayload.profile.mapProgress.map_01.bestStars = 3;

      const legacyRes = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: legacyPayload },
      });
      expect(legacyRes.statusCode).toBe(200);
      const merged: SavePayload = legacyRes.json().save;
      expect(legacyRes.json().conflict).toBe(true);
      expect(legacyRes.json().status).toBe('merged');
      // All 16 maps exist and server progress on map_01_b + seenRegions is preserved!
      expect(Object.keys(merged.profile.mapProgress).sort()).toEqual([...ALL_MAP_IDS].sort());
      expect(merged.profile.mapProgress.map_01.bestStars).toBe(3);
      expect(merged.profile.mapProgress.map_01_b.bestStars).toBe(3);
      expect(merged.profile.mapProgress.map_01_c.unlocked).toBe(true);
      expect(merged.profile.seenRegions).toEqual(['region_01', 'region_02']);
    });
  });

  describe('8 Tower Archetypes Loadout (selectedTowers) & 21 Regional Enemies', () => {
    async function createUser(username: string): Promise<AuthResponseDTO> {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username, password: 'Password123!' },
      });
      expect(res.statusCode).toBe(201);
      return res.json<AuthResponseDTO>();
    }

    it('persists custom selectedTowers & new regional enemies, rejects invalid tower types, and merges OCC cleanly', async () => {
      const { token, user } = await createUser('ElementalDeck');

      const baseSave = createDefaultSavePayload({
        playerId: user.id,
        username: user.username,
        isGuest: false,
        deviceId: 'deck-pc',
      });
      baseSave.profile.selectedTowers = ['frost', 'tesla', 'alchemist', 'sun'];
      baseSave.profile.discoveredEnemies = [
        'forest_troll',
        'goblin_sapper',
        'bog_stalker',
        'plague_toad',
        'frost_yeti',
        'ice_banshee',
        'magma_hound',
        'ember_brute',
        'obsidian_knight',
        'void_drake',
      ];

      // Valid custom 4-tower loadout & all 10 new regional enemies accepted
      const put1 = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: baseSave },
      });
      expect(put1.statusCode).toBe(200);
      const v2: SavePayload = put1.json().save;
      expect(v2.profile.selectedTowers).toEqual(['frost', 'tesla', 'alchemist', 'sun']);
      expect(v2.profile.discoveredEnemies).toHaveLength(10);

      // Invalid tower archetype rejected with 400 VALIDATION_ERROR
      const badTowerSave = JSON.parse(JSON.stringify(v2));
      badTowerSave.profile.selectedTowers = ['frost', 'invalid_tower', 'sun', 'tesla'];
      const badTowerRes = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: badTowerSave },
      });
      expect(badTowerRes.statusCode).toBe(400);
      expect(badTowerRes.json().error).toBe('VALIDATION_ERROR');

      // Over 4 towers in loadout rejected with 400 VALIDATION_ERROR
      const tooManyTowers = JSON.parse(JSON.stringify(v2));
      tooManyTowers.profile.selectedTowers = ['archer', 'mage', 'frost', 'tesla', 'sun'];
      const tooManyRes = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: tooManyTowers },
      });
      expect(tooManyRes.statusCode).toBe(400);
      expect(tooManyRes.json().error).toBe('VALIDATION_ERROR');

      // Advance server to version 3 with ['frost', 'tesla', 'alchemist', 'sun']
      const put2 = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: v2 },
      });
      expect(put2.statusCode).toBe(200);
      expect(put2.json().save.version).toBe(3);

      // Stale legacy client (version 2, newer timestamp, omits selectedTowers) -> OCC merge preserves server loadout!
      const staleWithoutLoadout = JSON.parse(JSON.stringify(v2));
      staleWithoutLoadout.updatedAt = new Date(Date.now() + 60_000).toISOString();
      delete staleWithoutLoadout.profile.selectedTowers;
      staleWithoutLoadout.profile.discoveredEnemies = ['goblin', 'void_drake'];

      const mergePreserveRes = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: staleWithoutLoadout },
      });
      expect(mergePreserveRes.statusCode).toBe(200);
      expect(mergePreserveRes.json().conflict).toBe(true);
      expect(mergePreserveRes.json().save.profile.selectedTowers).toEqual([
        'frost',
        'tesla',
        'alchemist',
        'sun',
      ]);
      expect(mergePreserveRes.json().save.profile.discoveredEnemies).toContain('goblin');
      expect(mergePreserveRes.json().save.profile.discoveredEnemies).toContain('void_drake');

      // Stale client with newer timestamp AND explicit new loadout updates selectedTowers on OCC merge
      const staleNewLoadout = JSON.parse(JSON.stringify(v2));
      staleNewLoadout.updatedAt = new Date(Date.now() + 120_000).toISOString();
      staleNewLoadout.profile.selectedTowers = ['archer', 'frost', 'tesla', 'sun'];
      staleNewLoadout.profile.discoveredEnemies = ['wolf'];

      const mergeUpdateRes = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: staleNewLoadout },
      });
      expect(mergeUpdateRes.statusCode).toBe(200);
      expect(mergeUpdateRes.json().conflict).toBe(true);
      expect(mergeUpdateRes.json().save.profile.selectedTowers).toEqual([
        'archer',
        'frost',
        'tesla',
        'sun',
      ]);
    });

    it('backfills default 4-tower loadout cleanly for legacy saves omitting selectedTowers', async () => {
      const { token, user } = await createUser('LegacyNoDeck');

      const legacySave = createDefaultSavePayload({
        playerId: user.id,
        username: user.username,
        isGuest: false,
        deviceId: 'old-device',
      });
      const legacyJson = JSON.parse(JSON.stringify(legacySave));
      delete legacyJson.profile.selectedTowers;

      const putRes = await app.inject({
        method: 'PUT',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
        payload: { save: legacyJson },
      });
      expect(putRes.statusCode).toBe(200);
      expect(putRes.json().save.profile.selectedTowers).toEqual([
        'archer',
        'barracks',
        'mage',
        'artillery',
      ]);

      const getRes = await app.inject({
        method: 'GET',
        url: '/api/save',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(getRes.statusCode).toBe(200);
      expect(getRes.json().save.profile.selectedTowers).toEqual([
        'archer',
        'barracks',
        'mage',
        'artillery',
      ]);
    });
  });
});
