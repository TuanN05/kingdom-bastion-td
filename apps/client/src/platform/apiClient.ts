import type {
  ApiErrorDTO,
  AuthResponseDTO,
  AuthUserDTO,
  GuestAuthRequestDTO,
  LeaderboardEntryDTO,
  LeaderboardResponseDTO,
  LoginRequestDTO,
  MapId,
  RegisterRequestDTO,
  RemoteConfigDTO,
  SavePayload,
  SubmitRunRequestDTO,
  SubmitRunResponseDTO,
} from '@kingdom-bastion/shared';

const DEFAULT_TIMEOUT_MS = 6500;

export class ApiRequestError extends Error {
  readonly statusCode: number;
  readonly isNetworkError: boolean;
  readonly code: string;

  constructor(
    message: string,
    options: { statusCode?: number; isNetworkError?: boolean; code?: string } = {},
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.statusCode = options.statusCode ?? 0;
    this.isNetworkError = options.isNetworkError ?? false;
    this.code = options.code ?? 'API_ERROR';
  }
}

export interface NormalizedSaveResponse {
  save: SavePayload;
  conflict: boolean;
  status: 'accepted' | 'merged' | 'server_newer';
}

export interface NormalizedLeaderboardResponse {
  mapId: MapId;
  entries: LeaderboardEntryDTO[];
  totalEntries: number;
  playerEntry: LeaderboardEntryDTO | null;
}

class ApiClient {
  private token: string | null = null;
  private readonly baseUrl: string;

  constructor() {
    const metaEnv = (
      import.meta as unknown as { env?: { VITE_API_URL?: string } }
    ).env;
    const configured = metaEnv?.VITE_API_URL?.trim() ?? '';
    this.baseUrl = configured.replace(/\/+$/, '');
  }

  setToken(token: string | null): void {
    this.token = token;
  }

  getToken(): string | null {
    return this.token;
  }

  private buildUrl(path: string): string {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return `${this.baseUrl}${normalizedPath}`;
  }

  private async request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);

    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    try {
      const response = await fetch(this.buildUrl(path), {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      const contentType = response.headers.get('content-type') ?? '';
      const isJson = contentType.includes('application/json');
      const data = isJson ? await response.json().catch(() => null) : null;

      if (!response.ok) {
        const errBody = data as Partial<ApiErrorDTO> | null;
        throw new ApiRequestError(
          errBody?.message || `Server returned ${response.status}`,
          {
            statusCode: response.status,
            isNetworkError: response.status >= 502 && response.status <= 504,
            code: errBody?.error || `HTTP_${response.status}`,
          },
        );
      }

      return data as T;
    } catch (err) {
      if (err instanceof ApiRequestError) {
        throw err;
      }
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      throw new ApiRequestError(
        isAbort ? 'Request timed out (offline mode)' : 'Unable to reach server',
        {
          statusCode: 0,
          isNetworkError: true,
          code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
        },
      );
    } finally {
      window.clearTimeout(timer);
    }
  }

  async guestAuth(payload: GuestAuthRequestDTO): Promise<AuthResponseDTO> {
    return this.request<AuthResponseDTO>('POST', '/api/auth/guest', payload);
  }

  async register(payload: RegisterRequestDTO): Promise<AuthResponseDTO> {
    return this.request<AuthResponseDTO>('POST', '/api/auth/register', payload);
  }

  async login(payload: LoginRequestDTO): Promise<AuthResponseDTO> {
    return this.request<AuthResponseDTO>('POST', '/api/auth/login', payload);
  }

  async getMe(): Promise<AuthUserDTO> {
    const res = await this.request<{ user?: AuthUserDTO } & Partial<AuthUserDTO>>(
      'GET',
      '/api/auth/me',
    );
    if (res.user) return res.user;
    return res as AuthUserDTO;
  }

  async getSave(): Promise<SavePayload | null> {
    const res = await this.request<{ save?: SavePayload | null }>('GET', '/api/save');
    return res?.save ?? null;
  }

  async putSave(save: SavePayload): Promise<NormalizedSaveResponse> {
    const res = await this.request<{
      save: SavePayload;
      status?: 'accepted' | 'merged' | 'server_newer';
      conflict?: boolean;
    }>('PUT', '/api/save', { save });

    return {
      save: res.save ?? save,
      conflict: Boolean(res.conflict || res.status === 'server_newer' || res.status === 'merged'),
      status: res.status ?? (res.conflict ? 'merged' : 'accepted'),
    };
  }

  async getLeaderboard(
    mapId: MapId,
    difficulty?: 'normal' | 'hard',
  ): Promise<NormalizedLeaderboardResponse> {
    const query = difficulty ? `?difficulty=${encodeURIComponent(difficulty)}` : '';
    const res = await this.request<Partial<LeaderboardResponseDTO> & { entries?: LeaderboardEntryDTO[] }>(
      'GET',
      `/api/leaderboard/${encodeURIComponent(mapId)}${query}`,
    );
    const entries = Array.isArray(res?.entries) ? res.entries : [];
    return {
      mapId,
      entries,
      totalEntries: res?.totalEntries ?? entries.length,
      playerEntry: res?.playerEntry ?? null,
    };
  }

  async submitRun(run: SubmitRunRequestDTO): Promise<SubmitRunResponseDTO> {
    const res = await this.request<
      Partial<SubmitRunResponseDTO> & { entry?: LeaderboardEntryDTO }
    >('POST', '/api/leaderboard/submit', run);
    return {
      accepted: Boolean(res?.accepted),
      reason: res?.reason,
      rank: res?.rank ?? res?.entry?.rank,
      personalBest: res?.personalBest,
      starsAwarded: res?.starsAwarded ?? res?.entry?.stars ?? 0,
    };
  }

  async getRemoteConfig(): Promise<RemoteConfigDTO | null> {
    const res = await this.request<{ config?: RemoteConfigDTO } & Partial<RemoteConfigDTO>>(
      'GET',
      '/api/config/remote',
    );
    if (res?.config) return res.config;
    if (res?.configVersion) return res as RemoteConfigDTO;
    return null;
  }
}

export const apiClient = new ApiClient();
