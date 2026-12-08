import type { DataProvider, GetListParams } from "ra-core";
import { apiFetch } from "@/lib/api";

/** The homepage numbers (`GET /api/admin/stats`). */
export type AdminStats = {
  bands: number;
  newBandsThisMonth: number;
  users: number;
  activeUsers: number;
  songs: number;
  documents: number;
  documentsBytes: number;
  /** Every band's documents budget added up. */
  documentsQuotaBytes: number;
  pendingInvitations: number;
};

/** A week of the homepage's trends (#375): its Monday, and its counts. */
export type TrendWeek = {
  week: string;
  people: number;
  songs: number;
  setlists: number;
  gigs: number;
};

/** The homepage's trends and coming gigs (`GET /api/admin/trends`, #375). */
export type AdminTrends = {
  weeks: TrendWeek[];
  gigs: {
    id: string;
    date: string;
    showTime: string | null;
    title: string | null;
    venue: string | null;
    city: string | null;
    status: string;
    band: { id: string; name: string };
  }[];
};

/**
 * A list's query string for `GET /api/admin/<resource>`: `page` and `perPage` (from 1), `sort` and
 * `order` (`asc` or `desc`), then the filters as they are (`q` for a search).
 */
export function listQuery({ pagination, sort, filter }: Partial<GetListParams>) {
  const params = new URLSearchParams();
  if (pagination) {
    params.set("page", String(pagination.page));
    params.set("perPage", String(pagination.perPage));
  }
  if (sort?.field) {
    params.set("sort", sort.field);
    params.set("order", sort.order.toLowerCase());
  }
  for (const [key, value] of Object.entries(filter ?? {})) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  return params.toString();
}

const notYet = (method: string) => () =>
  Promise.reject(new Error(`${method} isn't available in the admin API yet`));

/**
 * react-admin's data access, on our own admin routes (#246) rather than a generic REST format:
 * a list answers `{ data, total }`, a record `{ data }`. Writes come with the features needing them.
 */
export const dataProvider = {
  getList: (resource, params) => apiFetch(`/api/admin/${resource}?${listQuery(params)}`),
  getOne: (resource, { id }) => apiFetch(`/api/admin/${resource}/${encodeURIComponent(id)}`),
  getMany: notYet("getMany"),
  getManyReference: notYet("getManyReference"),
  create: (resource, { data }) =>
    apiFetch(`/api/admin/${resource}`, { method: "POST", body: JSON.stringify(data) }),
  update: notYet("update"),
  updateMany: notYet("updateMany"),
  /** Deleting asks for what the API needs to confirm it in `meta` (a band's name, #248). */
  delete: (resource, { id, meta }) =>
    apiFetch(`/api/admin/${resource}/${encodeURIComponent(id)}`, {
      method: "DELETE",
      body: JSON.stringify(meta ?? {}),
    }),
  deleteMany: notYet("deleteMany"),
  /** The homepage numbers. */
  stats: () => apiFetch<AdminStats>("/api/admin/stats"),
  /** The homepage's trends and coming gigs (#375). */
  trends: () => apiFetch<AdminTrends>("/api/admin/trends"),
  /** Suspends a band, or makes it active again (#248). */
  setBandStatus: (id: string, status: "disable" | "enable") =>
    apiFetch(`/api/admin/bands/${encodeURIComponent(id)}/${status}`, { method: "POST" }),
  /** Makes a band's member band leader, or musician (#385): the band's page in return. */
  setMemberRole: (bandId: string, userId: string, role: "leader" | "musician") =>
    apiFetch(
      `/api/admin/bands/${encodeURIComponent(bandId)}/members/${encodeURIComponent(userId)}`,
      { method: "PATCH", body: JSON.stringify({ role }) },
    ),
  /** Blocks a user, or unblocks them (#249). */
  setUserBanned: (id: string, status: "ban" | "unban") =>
    apiFetch(`/api/admin/users/${encodeURIComponent(id)}/${status}`, { method: "POST" }),
  /**
   * Sends an invitation again: a new link, 48 more hours. A band leader's (`invitations`, #250)
   * or a band's musician's (`band-invitations`, #372).
   */
  resendInvitation: (resource: "invitations" | "band-invitations", id: string) =>
    apiFetch(`/api/admin/${resource}/${encodeURIComponent(id)}/resend`, { method: "POST" }),
  /** Sends the user Better Auth's password reset email (#249). */
  sendPasswordReset: (id: string) =>
    apiFetch(`/api/admin/users/${encodeURIComponent(id)}/password-reset`, { method: "POST" }),
} satisfies DataProvider & Record<string, unknown>;

export type AdminDataProvider = typeof dataProvider;
