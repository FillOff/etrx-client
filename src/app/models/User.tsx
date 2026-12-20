export interface NewUser {
  handle: string;
  firstName: string;
  lastName: string;
  organization: string;
  city: string;
  grade: string;
}

export interface User extends NewUser {
  dlId?: number | null;
  rating: number;
}

export type UserForTable = User & { id: string };
