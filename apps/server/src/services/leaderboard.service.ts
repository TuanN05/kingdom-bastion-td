import crypto from 'node:crypto';
import {
  validateSubmittedRun,
  type HeroId,
  type LeaderboardEntryDTO,
  type LeaderboardResponseDTO,
  type MapId,
  type SubmitRunRequestDTO,
  type SubmitRunResponseDTO,
} from '@kingdom-bastion/shared';
import type { AppDatabase } from '../db/database.js';
import type { AuthenticatedUser } from '../middleware/authGuard.js';
import { AppHttpError } from '../middleware/errorHandler.js';
import type { Difficulty } from '../schemas/validation.js';

interface RankedLeaderboardRow {
  id: string;
  user_id: string;
  username: string;
  map_id: string;
  difficulty: string;
  score: number;
  stars: number;
  waves_cleared: number;
  hero_id: string;
  duration_seconds: number;
  created_at: string;
  rank: number;
}

interface ExistingEntryRow {
  id: string;
  score: number;
  stars: number;
  waves_cleared: number;
  hero_id: string;
  duration_seconds: number;
  created_at: string;
}

export interface SubmitRunResult extends SubmitRunResponseDTO {
  entry: LeaderboardEntryDTO;
}

function toLeaderboardEntryDTO(row: RankedLeaderboardRow): LeaderboardEntryDTO {
  return {
    rank: row.rank,
    userId: row.user_id,
    username: row.username,
    mapId: row.map_id as MapId,
    heroId: row.hero_id as HeroId,
    score: row.score,
    wavesCleared: row.waves_cleared,
    stars: Math.min(3, Math.max(0, row.stars)) as 0 | 1 | 2 | 3,
    achievedAt: row.created_at,
  };
}

export class LeaderboardService {
  private readonly db: AppDatabase;

  constructor(db: AppDatabase) {
    this.db = db;
  }

  public getLeaderboard(params: {
    mapId: MapId;
    difficulty?: Difficulty;
    limit?: number;
    currentUserId?: string | null;
  }): LeaderboardResponseDTO {
    const limit = Math.min(50, Math.max(1, params.limit ?? 50));

    if (params.difficulty) {
      const entriesRows = this.db
        .prepare(
          `SELECT id, user_id, username, map_id, difficulty, score, stars, waves_cleared,
                  hero_id, duration_seconds, created_at,
                  ROW_NUMBER() OVER (ORDER BY score DESC, waves_cleared DESC, created_at ASC) AS rank
           FROM leaderboard_entries
           WHERE map_id = ? AND difficulty = ?
           ORDER BY score DESC, waves_cleared DESC, created_at ASC
           LIMIT ?`,
        )
        .all(params.mapId, params.difficulty, limit) as RankedLeaderboardRow[];

      const countRow = this.db
        .prepare(
          `SELECT COUNT(*) AS total
           FROM leaderboard_entries
           WHERE map_id = ? AND difficulty = ?`,
        )
        .get(params.mapId, params.difficulty) as { total: number };

      let playerEntry: LeaderboardEntryDTO | null = null;
      if (params.currentUserId) {
        const playerRow = this.db
          .prepare(
            `WITH ranked AS (
               SELECT id, user_id, username, map_id, difficulty, score, stars, waves_cleared,
                      hero_id, duration_seconds, created_at,
                      ROW_NUMBER() OVER (ORDER BY score DESC, waves_cleared DESC, created_at ASC) AS rank
               FROM leaderboard_entries
               WHERE map_id = ? AND difficulty = ?
             )
             SELECT * FROM ranked WHERE user_id = ?`,
          )
          .get(params.mapId, params.difficulty, params.currentUserId) as
          | RankedLeaderboardRow
          | undefined;

        playerEntry = playerRow ? toLeaderboardEntryDTO(playerRow) : null;
      }

      return {
        mapId: params.mapId,
        entries: entriesRows.map(toLeaderboardEntryDTO),
        totalEntries: countRow.total,
        playerEntry,
      };
    }

    // No difficulty filter: show each user's single best entry on this map
    const entriesRows = this.db
      .prepare(
        `WITH best_per_user AS (
           SELECT id, user_id, username, map_id, difficulty, score, stars, waves_cleared,
                  hero_id, duration_seconds, created_at,
                  ROW_NUMBER() OVER (
                    PARTITION BY user_id
                    ORDER BY score DESC, waves_cleared DESC, created_at ASC
                  ) AS user_rn
           FROM leaderboard_entries
           WHERE map_id = ?
         ),
         ranked AS (
           SELECT id, user_id, username, map_id, difficulty, score, stars, waves_cleared,
                  hero_id, duration_seconds, created_at,
                  ROW_NUMBER() OVER (ORDER BY score DESC, waves_cleared DESC, created_at ASC) AS rank
           FROM best_per_user
           WHERE user_rn = 1
         )
         SELECT * FROM ranked
         ORDER BY rank ASC
         LIMIT ?`,
      )
      .all(params.mapId, limit) as RankedLeaderboardRow[];

    const countRow = this.db
      .prepare(
        `SELECT COUNT(DISTINCT user_id) AS total
         FROM leaderboard_entries
         WHERE map_id = ?`,
      )
      .get(params.mapId) as { total: number };

    let playerEntry: LeaderboardEntryDTO | null = null;
    if (params.currentUserId) {
      const playerRow = this.db
        .prepare(
          `WITH best_per_user AS (
             SELECT id, user_id, username, map_id, difficulty, score, stars, waves_cleared,
                    hero_id, duration_seconds, created_at,
                    ROW_NUMBER() OVER (
                      PARTITION BY user_id
                      ORDER BY score DESC, waves_cleared DESC, created_at ASC
                    ) AS user_rn
             FROM leaderboard_entries
             WHERE map_id = ?
           ),
           ranked AS (
             SELECT id, user_id, username, map_id, difficulty, score, stars, waves_cleared,
                    hero_id, duration_seconds, created_at,
                    ROW_NUMBER() OVER (ORDER BY score DESC, waves_cleared DESC, created_at ASC) AS rank
             FROM best_per_user
             WHERE user_rn = 1
           )
           SELECT * FROM ranked WHERE user_id = ?`,
        )
        .get(params.mapId, params.currentUserId) as RankedLeaderboardRow | undefined;

      playerEntry = playerRow ? toLeaderboardEntryDTO(playerRow) : null;
    }

    return {
      mapId: params.mapId,
      entries: entriesRows.map(toLeaderboardEntryDTO),
      totalEntries: countRow.total,
      playerEntry,
    };
  }

  public submitRun(
    user: AuthenticatedUser,
    run: SubmitRunRequestDTO,
    difficulty: Difficulty = 'normal',
  ): SubmitRunResult {
    const validation = validateSubmittedRun({
      ...run,
      mode: run.mode ?? 'campaign',
    });
    if (!validation.valid) {
      const reason = validation.reason ?? 'Run failed anti-cheat validation';
      throw new AppHttpError(422, 'RUN_VALIDATION_FAILED', reason, {
        accepted: false,
        reason,
        starsAwarded: 0,
      });
    }

    const nowIso = new Date().toISOString();
    const score = Math.round(run.score);
    const wavesCleared = Math.round(run.wavesCleared);
    const durationSeconds = Math.round(run.durationSeconds);

    const tx = this.db.transaction((): SubmitRunResult => {
      const existing = this.db
        .prepare(
          `SELECT id, score, stars, waves_cleared, hero_id, duration_seconds, created_at
           FROM leaderboard_entries
           WHERE user_id = ? AND map_id = ? AND difficulty = ?`,
        )
        .get(user.id, run.mapId, difficulty) as ExistingEntryRow | undefined;

      let personalBest = false;

      if (!existing) {
        personalBest = true;
        this.db
          .prepare(
            `INSERT INTO leaderboard_entries (
               id, user_id, username, map_id, difficulty, score, stars,
               waves_cleared, hero_id, duration_seconds, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            crypto.randomUUID(),
            user.id,
            user.username,
            run.mapId,
            difficulty,
            score,
            validation.starsAwarded,
            wavesCleared,
            run.heroId,
            durationSeconds,
            nowIso,
          );
      } else {
        const isBetter =
          score > existing.score ||
          (score === existing.score && wavesCleared > existing.waves_cleared) ||
          (score === existing.score &&
            wavesCleared === existing.waves_cleared &&
            validation.starsAwarded > existing.stars);

        if (isBetter) {
          personalBest = true;
          this.db
            .prepare(
              `UPDATE leaderboard_entries
               SET username = ?, score = ?, stars = ?, waves_cleared = ?,
                   hero_id = ?, duration_seconds = ?, created_at = ?
               WHERE id = ?`,
            )
            .run(
              user.username,
              score,
              validation.starsAwarded,
              wavesCleared,
              run.heroId,
              durationSeconds,
              nowIso,
              existing.id,
            );
        }
      }

      const rankedRow = this.db
        .prepare(
          `WITH ranked AS (
             SELECT id, user_id, username, map_id, difficulty, score, stars, waves_cleared,
                    hero_id, duration_seconds, created_at,
                    ROW_NUMBER() OVER (ORDER BY score DESC, waves_cleared DESC, created_at ASC) AS rank
             FROM leaderboard_entries
             WHERE map_id = ? AND difficulty = ?
           )
           SELECT * FROM ranked WHERE user_id = ?`,
        )
        .get(run.mapId, difficulty, user.id) as RankedLeaderboardRow;

      const entry = toLeaderboardEntryDTO(rankedRow);

      return {
        accepted: true,
        rank: entry.rank,
        personalBest,
        starsAwarded: validation.starsAwarded,
        entry,
      };
    });

    return tx();
  }
}
