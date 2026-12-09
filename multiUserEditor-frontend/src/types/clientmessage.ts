export interface Cursor {
    start: number;
    end: number;
}


export interface SetNameMessage {
    type: "set-name";
    name: string;
}


export interface UpdateMessage {
    type: "update";
    content: string;
    cursor: Cursor;
}


export interface CursorMessage {
    type: "cursor";
    cursor: Cursor;
}

export type ClientMessage = SetNameMessage | UpdateMessage | CursorMessage;