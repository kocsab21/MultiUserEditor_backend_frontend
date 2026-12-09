import http from "http";
import app from "./app.js"
import {WebSocketServer, WebSocket} from "ws";
import type {ServerMessage, User} from "./types/servermessage.js";
import type {ClientMessage} from "./types/clientmessage.js";

const PORT = 3002;

const COLORS = ["#1565c0", "#00897b", "#ef6c00", "#8e24aa", "#c62828", "#558b2f", "#5d4037", "#00838f"];

const server = http.createServer(app);

server.listen(PORT, () => {
    console.log(`Server is running http://localhost:${PORT}/`)
});

const wss = new WebSocketServer({server});

let nextId = 1;

// the current document lives only in this variable
let documentContent = "Unser gemeinsames Dokument\n\n";

const clients = new Map<WebSocket, User>();

function send(socket: WebSocket, message: ServerMessage) {
    if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(message));
    }
}

// sends to everyone, optionally except one socket (the sender)
function broadcast(message: ServerMessage, except?: WebSocket) {
    clients.forEach((client, socket) => {
        if (socket !== except) {
            send(socket, message);
        }
    });
}

function sendUsers() {
    broadcast({type: "get-users", users: [...clients.values()]});
}


wss.on("connection", (ws: WebSocket) => {
    const number = nextId++;
    const client: User = {
        id: `client${number}`,
        name: `Benutzer ${number}`,
        color: COLORS[(number - 1) % COLORS.length]!,
        cursor: null
    };
    clients.set(ws, client);
    console.log("Client connected: " + client.id);

    send(ws, {type: "welcome", clientId: client.id});
    send(ws, {type: "document", content: documentContent});
    sendUsers();

    ws.on("message", (data) => {
        let msg: ClientMessage;
        try {
            msg = JSON.parse(data.toString()) as ClientMessage;
        } catch {
            return;
        }

        switch (msg.type) {
            case "set-name":
                client.name = msg.name.trim() || client.name;
                console.log(`Neuer Name gesetzt: ${client.name}`);
                sendUsers();
                break;

            case "update":
                documentContent = msg.content;
                client.cursor = msg.cursor;
                broadcast({type: "update", from: client.id, content: msg.content, cursor: msg.cursor}, ws);
                break;

            case "cursor":
                client.cursor = msg.cursor;
                broadcast({type: "cursor", from: client.id, cursor: msg.cursor}, ws);
                break;
        }
    });

    ws.on("close", () => {
        clients.delete(ws);
        console.log("Client disconnected: " + client.id);
        sendUsers();
    });
});