/** The part of a login that the browser may see. Never includes the token. */
export type SessionUser = { id: number; login: string; avatarUrl: string };

export type SessionApiResponse = {
  session: { user: SessionUser; installUrl: string } | null;
};
