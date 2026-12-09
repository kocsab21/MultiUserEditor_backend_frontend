import {type ChangeEvent, type KeyboardEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState} from "react";
import {
    Avatar,
    Box,
    Button,
    Chip,
    Divider,
    InputBase,
    List,
    ListItem,
    ListItemAvatar,
    ListItemText,
    Paper,
    TextField
} from "@mui/material";
import Typography from "@mui/material/Typography";
import UndoIcon from "@mui/icons-material/Undo";
import RedoIcon from "@mui/icons-material/Redo";

import type {Cursor, ServerMessage, User} from "../types/servermessage.ts";
import type {ClientMessage} from "../types/clientmessage.ts";
import {getChange, transformIndex} from "../utils/textdiff.ts";

const WS_URL = "ws://localhost:3002";
const UNDO_GROUP_MS = 800; // typing without a pause counts as one undo step

// textarea and overlay must use exactly the same text style, otherwise the cursors are misplaced
const textStyle = {
    fontFamily: '"Roboto", "Helvetica", "Arial", sans-serif',
    fontSize: "1.05rem",
    lineHeight: 1.7,
    letterSpacing: "normal",
    textAlign: "left",
    boxSizing: "border-box"
} as const;

const Editor = () => {

    const [clientId, setClientId] = useState("");
    const [connected, setConnected] = useState(false);
    const [content, setContent] = useState("");
    const [users, setUsers] = useState<User[]>([]);
    const [cursors, setCursors] = useState<Record<string, Cursor>>({});
    const [past, setPast] = useState<string[]>([]);
    const [future, setFuture] = useState<string[]>([]);
    const [name, setName] = useState("");

    const wsRef = useRef<WebSocket | null>(null);
    const inputRef = useRef<HTMLTextAreaElement | null>(null);
    const contentRef = useRef("");
    const pendingSelection = useRef<Cursor | null>(null);
    const lastSentCursor = useRef("");
    const lastEditAt = useRef(0);


    useEffect(() => {
        const ws = new WebSocket(WS_URL);
        wsRef.current = ws;

        ws.onopen = () => {
            console.log("WebSocket-Verbindung hergestellt");
            setConnected(true);
        }

        ws.onclose = () => {
            setConnected(false);
        }

        ws.onmessage = (e) => {
            const msg = JSON.parse(e.data) as ServerMessage;

            switch (msg.type) {
                case "welcome":
                    setClientId(msg.clientId);
                    break;

                case "document":
                    contentRef.current = msg.content;
                    setContent(msg.content);
                    break;

                case "get-users": {
                    setUsers(msg.users);
                    const known: Record<string, Cursor> = {};
                    for (const user of msg.users) {
                        if (user.cursor) {
                            known[user.id] = user.cursor;
                        }
                    }
                    setCursors(known);
                    break;
                }

                case "update": {
                    const oldText = contentRef.current;
                    const el = inputRef.current;

                    // keep the own cursor at the same place in the text
                    if (el && document.activeElement === el) {
                        pendingSelection.current = {
                            start: transformIndex(oldText, msg.content, el.selectionStart),
                            end: transformIndex(oldText, msg.content, el.selectionEnd)
                        };
                    }

                    contentRef.current = msg.content;
                    setContent(msg.content);

                    // move the cursors of the other users as well, the sender gets the new position
                    setCursors((prev) => {
                        const next: Record<string, Cursor> = {};
                        for (const [id, cursor] of Object.entries(prev)) {
                            next[id] = {
                                start: transformIndex(oldText, msg.content, cursor.start),
                                end: transformIndex(oldText, msg.content, cursor.end)
                            };
                        }
                        next[msg.from] = msg.cursor;
                        return next;
                    });
                    break;
                }

                case "cursor":
                    setCursors((prev) => ({...prev, [msg.from]: msg.cursor}));
                    break;
            }
        };

        return () => {
            console.log("WebSocket-Verbindung geschlossen");
            ws.onmessage = null;
            ws.close();
        }
    }, []);


    // sets the cursor after a remote change or undo/redo, after the new text is rendered
    useLayoutEffect(() => {
        const selection = pendingSelection.current;
        const el = inputRef.current;
        if (selection && el) {
            el.setSelectionRange(selection.start, selection.end);
        }
        pendingSelection.current = null;
    }, [content]);


    function send(message: ClientMessage) {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify(message));
        }
    }

    function sendUpdate(newContent: string, cursor: Cursor) {
        lastSentCursor.current = `${cursor.start}-${cursor.end}`;
        send({type: "update", content: newContent, cursor: cursor});
    }

    function handleSelect() {
        const el = inputRef.current;
        if (!el) return;

        const cursor = {start: el.selectionStart, end: el.selectionEnd};
        const key = `${cursor.start}-${cursor.end}`;
        if (key === lastSentCursor.current) return;

        lastSentCursor.current = key;
        send({type: "cursor", cursor: cursor});
    }

    function handleChange(e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
        const newContent = e.target.value;
        const now = Date.now();

        if (now - lastEditAt.current > UNDO_GROUP_MS) {
            const before = contentRef.current;
            setPast((prev) => [...prev, before]);
        }
        lastEditAt.current = now;
        setFuture([]);

        contentRef.current = newContent;
        setContent(newContent);
        sendUpdate(newContent, {
            start: e.target.selectionStart ?? 0,
            end: e.target.selectionEnd ?? 0
        });
    }

    function replaceContent(newContent: string) {
        const {suffix} = getChange(contentRef.current, newContent);
        const caret = newContent.length - suffix;

        pendingSelection.current = {start: caret, end: caret};
        contentRef.current = newContent;
        lastEditAt.current = 0;
        setContent(newContent);
        sendUpdate(newContent, {start: caret, end: caret});
    }

    function undo() {
        if (past.length === 0) return;
        const previous = past[past.length - 1]!;
        const current = contentRef.current;
        setPast(past.slice(0, -1));
        setFuture((prev) => [...prev, current]);
        replaceContent(previous);
    }

    function redo() {
        if (future.length === 0) return;
        const next = future[future.length - 1]!;
        const current = contentRef.current;
        setFuture(future.slice(0, -1));
        setPast((prev) => [...prev, current]);
        replaceContent(next);
    }

    function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
        if (!(e.ctrlKey || e.metaKey)) return;
        const key = e.key.toLowerCase();

        if (key === "z" && !e.shiftKey) {
            e.preventDefault();
            undo();
        } else if (key === "y" || (key === "z" && e.shiftKey)) {
            e.preventDefault();
            redo();
        }
    }

    function handleSetName(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!name.trim()) return;
        send({type: "set-name", name: name});
        setName("");
    }


    const otherUsers = users.filter((user) => user.id !== clientId);
    const remoteCursors = otherUsers
        .filter((user) => cursors[user.id])
        .map((user) => {
            const cursor = cursors[user.id]!;
            return {
                user,
                start: Math.min(cursor.start, content.length),
                end: Math.min(cursor.end, content.length)
            };
        });

    // invisible copy of the text with the colored cursors and selections of the other users
    function renderOverlay() {
        const points = Array.from(new Set([
            0,
            content.length,
            ...remoteCursors.flatMap((c) => [c.start, c.end])
        ])).sort((a, b) => a - b);

        const nodes: ReactNode[] = [];

        points.forEach((point, index) => {
            remoteCursors
                .filter((c) => c.end === point)
                .forEach((c) => {
                    nodes.push(
                        <Box
                            component="span"
                            key={`cursor-${c.user.id}`}
                            sx={{position: "relative"}}
                        >
                            <Box
                                component="span"
                                sx={{
                                    position: "absolute",
                                    top: 0,
                                    bottom: 0,
                                    left: 0,
                                    borderLeft: `2px solid ${c.user.color}`
                                }}
                            />
                            <Box
                                component="span"
                                sx={{
                                    position: "absolute",
                                    bottom: "100%",
                                    left: 0,
                                    px: 0.5,
                                    borderRadius: "3px",
                                    bgcolor: c.user.color,
                                    color: "white",
                                    fontSize: "0.65rem",
                                    lineHeight: 1.4,
                                    whiteSpace: "nowrap"
                                }}
                            >
                                {c.user.name}
                            </Box>
                        </Box>
                    );
                });

            const next = points[index + 1];
            if (next === undefined) return;

            const selected = remoteCursors.find(
                (c) => c.start !== c.end && c.start <= point && c.end >= next
            );
            nodes.push(
                <span
                    key={`text-${point}`}
                    style={{backgroundColor: selected ? `${selected.user.color}55` : undefined}}
                >
                    {content.slice(point, next)}
                </span>
            );
        });

        return nodes;
    }


    return (
        <Box
            sx={{
                display: "flex",
                flexDirection: {xs: "column", md: "row"},
                alignItems: "flex-start",
                gap: 3,
                p: 3,
                textAlign: "left"
            }}
        >
            <Box sx={{flex: 1, minWidth: 0, width: "100%"}}>
                <Box sx={{display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, mb: 2}}>
                    <Button variant="outlined" startIcon={<UndoIcon/>} onClick={undo} disabled={past.length === 0}>
                        Rückgängig
                    </Button>
                    <Button variant="outlined" startIcon={<RedoIcon/>} onClick={redo} disabled={future.length === 0}>
                        Wiederherstellen
                    </Button>
                    <Divider orientation="vertical" flexItem sx={{mx: 1}}/>
                    {users.map((user) => (
                        <Chip
                            key={user.id}
                            label={user.id === clientId ? `${user.name} (Du)` : user.name}
                            avatar={<Avatar sx={{bgcolor: `${user.color} !important`, color: "white !important"}}>
                                {user.name.charAt(0).toUpperCase()}
                            </Avatar>}
                            sx={{bgcolor: `${user.color}22`}}
                        />
                    ))}
                </Box>

                <Paper
                    variant="outlined"
                    onKeyDown={handleKeyDown}
                    onSelect={handleSelect}
                    onKeyUp={handleSelect}
                    onMouseUp={handleSelect}
                    sx={{position: "relative"}}
                >
                    <InputBase
                        multiline
                        fullWidth
                        minRows={18}
                        value={content}
                        onChange={handleChange}
                        inputRef={inputRef}
                        placeholder="Hier tippen, um das Dokument zu bearbeiten ..."
                        sx={{...textStyle, p: 2, alignItems: "flex-start"}}
                    />
                    <Box
                        aria-hidden
                        sx={{
                            ...textStyle,
                            position: "absolute",
                            inset: 0,
                            p: 2,
                            pointerEvents: "none",
                            color: "transparent",
                            whiteSpace: "pre-wrap",
                            overflowWrap: "break-word"
                        }}
                    >
                        {renderOverlay()}
                        {"\u200b"}
                    </Box>
                </Paper>

                <Typography variant="caption" color="textSecondary" sx={{display: "block", mt: 1}}>
                    Änderungen werden in Echtzeit übertragen
                </Typography>
            </Box>

            <Paper variant="outlined" sx={{width: {xs: "100%", md: 280}, p: 2, boxSizing: "border-box"}}>
                <Typography variant="h6" component="h2" sx={{fontSize: "1.1rem"}}>
                    Aktive Benutzer
                </Typography>
                <Typography variant="caption" sx={{color: connected ? "success.main" : "error.main"}}>
                    {connected ? "● Verbunden" : "● Nicht verbunden"}
                </Typography>

                <List>
                    {users.map((user) => (
                        <ListItem key={user.id} disableGutters secondaryAction={
                                                                   <Box sx={{width: 10, height: 10, borderRadius: "50%", bgcolor: "#4caf50"}}/>
                                                               }>
                            <ListItemAvatar>
                                <Avatar sx={{bgcolor: user.color, width: 32, height: 32, fontSize: "0.9rem"}}>
                                    {user.name.charAt(0).toUpperCase()}
                                </Avatar>
                            </ListItemAvatar>
                            <ListItemText primary={user.id === clientId ? `${user.name} (Du)` : user.name}/>
                        </ListItem>
                    ))}
                </List>

                <Divider/>
                <Typography variant="body2" color="textSecondary" sx={{my: 1}}>
                    {users.length} Benutzer online
                </Typography>

                <Box component="form" onSubmit={handleSetName} sx={{display: "flex", gap: 1}}>
                    <TextField
                        size="small"
                        label="Neuer Name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                    />
                    <Button type="submit" variant="outlined">Setzen</Button>
                </Box>
            </Paper>
        </Box>
    )
}

export default Editor;