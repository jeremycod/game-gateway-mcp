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
            command: "/Users/zoranjeremic/.cargo/bin/cargo",
            args: [
                "run",
                "--quiet",
                "--manifest-path",
                "/Users/zoranjeremic/RustSource/treasure-engine-rs/Cargo.toml"
            ]
        });

        this.client = new Client(
            { name: "game-gateway-engine-client", version: "0.1.0" },
            { capabilities: {} }
        );

        this.ready = this.client.connect(transport);
    }

    private async callTool<T = unknown>(
        name: string,
        args: Record<string, unknown>
    ): Promise<T> {
        await this.ready;

        const result = await this.client.callTool({
            name,
            arguments: args,
        });

        console.dir(result, { depth: null }); // keep for now while debugging

        const contents = (result.content ?? []) as Array<{
            type: string;
            [key: string]: any;
        }>;

        if (contents.length === 0) {
            throw new Error(`No content returned from tool ${name}`);
        }

        // 1) Prefer JSON content if present
        const jsonContent = contents.find((c) => c.type === "json");
        if (jsonContent) {
            return jsonContent.json as T;
        }

        // 2) If no JSON, but text exists, try to interpret it as JSON
        const textContent = contents.find((c) => c.type === "text");
        if (textContent) {
            const raw = textContent.text;

            // Case A: already an object → just use it
            if (raw !== null && typeof raw === "object") {
                return raw as T;
            }

            // Case B: it's a string, try to parse JSON
            if (typeof raw === "string") {
                try {
                    const parsed = JSON.parse(raw) as T;
                    return parsed;
                } catch (e) {
                    throw new Error(
                        `Tool ${name} returned text that is not valid JSON: ${raw}`
                    );
                }
            }

            // Case C: some other primitive
            throw new Error(
                `Tool ${name} returned text content of unsupported type: ${typeof raw}`
            );
        }

        // 3) Fallback for other content types
        const types = contents.map((c) => c.type).join(", ");
        throw new Error(
            `Tool ${name} returned unsupported content types: ${types}`
        );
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
