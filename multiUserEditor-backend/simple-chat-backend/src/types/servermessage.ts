export type Cursor = { start: number, end: number };

export type User = { id: string, name: string, color: string, cursor: Cursor | null };

export type WelcomeMessage = { type: "welcome", clientId: string };

export type DocumentMessage = { type: "document", content: string };

export type UpdateMessage = { type: "update", from: string, content: string, cursor: Cursor };

export type CursorMessage = { type: "cursor", from: string, cursor: Cursor };

export type GetUsersMessage = { type: "get-users", users: User[] };

export type ServerMessage = WelcomeMessage | DocumentMessage | UpdateMessage | CursorMessage | GetUsersMessage;