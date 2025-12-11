// src/server.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { EngineClient, GameAction, GameState } from "./engineClient.js";

const server = new McpServer(
    {
        name: "game-gateway-mcp",
        version: "0.1.0"
    },
    {
        capabilities: {
            tools: {}
        }
    }
);

const engine = new EngineClient();

// Human-readable description of the state for the LLM / user
function describeState(state: GameState): string {
    const { x, y, health, inventory } = state.player;
    const pos = `(${x}, ${y})`;
    const inv = inventory.length ? inventory.join(", ") : "nothing";
    const status = state.game_over
        ? state.victory
            ? "You have won the game! 🎉"
            : "The game is over. You can start a new adventure."
        : "The adventure continues.";

    const recentLog = state.log.slice(-3).join(" ");

    return [
        `You are at ${pos}. Health: ${health}.`,
        `You are carrying: ${inv}.`,
        status,
        recentLog ? `Recent events: ${recentLog}` : ""
    ]
        .filter(Boolean)
        .join("\n");
}

const actionSchema = z.discriminatedUnion("type", [
    z.object({ type: z.literal("move"), direction: z.enum(["north", "south", "east", "west"]) }),
    z.object({ type: z.literal("inspect") }),
    z.object({ type: z.literal("pickup") }),
    z.object({ type: z.literal("use_item"), item: z.string() }),
    z.object({ type: z.literal("attack") })
]);

server.registerTool(
    "game.start_and_describe",
    {
        description: "Start a new Treasure Quest game and return JSON state plus a human-readable description."
    },
    async () => {
        const state = await engine.startGame();
        const description = describeState(state);
        return {
            content: [
                { type: "text", text: `${description}\n\nGame State (JSON):\n${JSON.stringify(state, null, 2)}` }
            ]
        };
    }
);

server.registerTool(
    "game.apply_and_explain",
    {
        description: "Apply a player action (move/inspect/pickup/use_item/attack) to the game and return updated JSON state plus description. Use game.start_and_describe first to obtain a game_id.",
        inputSchema: z.object({
            game_id: z.string(),
            action: actionSchema
        })
    },
    async ({ game_id, action }) => {
        const updated = await engine.applyAction(game_id, action as GameAction);
        const description = describeState(updated);
        return {
            content: [
                { type: "text", text: `${description}\n\nGame State (JSON):\n${JSON.stringify(updated, null, 2)}` }
            ]
        };
    }
);



// Start the MCP server over stdio
const transport = new StdioServerTransport();
await server.connect(transport);
