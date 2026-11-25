export interface Profile {
  readonly id: string;
  readonly accountId: string;
  readonly displayName: string | null;
  readonly phone: string | null;
  readonly avatarUrl: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** `undefined` — поле не пришло и не меняется; `null` — очистить. */
export interface ProfilePatch {
  readonly displayName?: string | null;
  readonly phone?: string | null;
  readonly avatarUrl?: string | null;
}
