// src/engineClient.ts
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

export interface GameState {
    game_id: string;
    player: {
        x: number;
        y: number;
        health: number;
        inventory: string[];
    };
    log: string[];
    game_over: boolean;
    victory: boolean;
}

export type GameAction =
    | { type: "move"; direction: "north" | "south" | "east" | "west" }
    | { type: "inspect" }
    | { type: "pickup" }
    | { type: "use_item"; item: string }
    | { type: "attack" };

export class EngineClient {
    private client: Client;
    private ready: Promise<void>;

    constructor() {
        const transport = new StdioClientTransport({
            command: "cargo",
            args: [
                "run",
                "--quiet",
                "--manifest-path",
                // TODO: adjust this path to your treasure-engine-rs Cargo.toml:
                "/Users/zoranjeremic/RustSource/treasure-engine-rs/Cargo.toml"
            ]
        });

        this.client = new Client(
            { name: "game-gateway-engine-client", version: "0.1.0" },
            { capabilities: {} }
        );

        this.ready = this.client.connect(transport);
    }

    private async callTool<T = unknown>(name: string, args: Record<string, unknown>): Promise<T> {
        await this.ready;

        const result = await this.client.callTool({
            name,
            arguments: args
        });

        const content = Array.isArray(result.content) ? result.content[0] : undefined;
        if (!content) {
            throw new Error(`No content returned from tool ${name}`);
        }

        if (content.type === "json") {
            return content.json as T;
        }

        throw new Error(`Unexpected content type from ${name}: ${content.type}`);
    }

    async startGame(): Promise<GameState> {
        // Rust tool: game_start()
        return this.callTool<GameState>("game_start", {});
    }

    async getState(gameId: string): Promise<GameState> {
        // Rust tool: game_get_state(GetStateParams { game_id })
        return this.callTool<GameState>("game_get_state", { game_id: gameId });
    }

    async applyAction(gameId: string, action: GameAction): Promise<GameState> {
        // Rust tool: game_apply_action(ApplyActionParams { game_id, action })
        return this.callTool<GameState>("game_apply_action", {
            game_id: gameId,
            action
        });
    }

    async close(): Promise<void> {
        await this.client.close();
    }
}
