// src/server.ts
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ListToolsRequestSchema, CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { EngineClient, GameAction, GameState } from "./engineClient.js";

const server = new Server(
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

// Tool 1: start a new game and describe it
server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
        {
            name: "game.start_and_describe",
            description: "Start a new Treasure Quest game and return JSON state plus a human-readable description.",
            inputSchema: {
                type: "object",
                properties: {}
            }
        },
        {
            name: "game.apply_and_explain",
            description: "Apply a player action (move/inspect/pickup/use_item/attack) to the game and return updated JSON state plus description. Use game.start_and_describe first to obtain a game_id.",
            inputSchema: {
                type: "object",
                properties: {
                    game_id: { type: "string" },
                    action: {
                        oneOf: [
                            {
                                type: "object",
                                properties: {
                                    type: { type: "string", enum: ["move"] },
                                    direction: { type: "string", enum: ["north", "south", "east", "west"] }
                                },
                                required: ["type", "direction"]
                            },
                            {
                                type: "object",
                                properties: {
                                    type: { type: "string", enum: ["inspect"] }
                                },
                                required: ["type"]
                            },
                            {
                                type: "object",
                                properties: {
                                    type: { type: "string", enum: ["pickup"] }
                                },
                                required: ["type"]
                            },
                            {
                                type: "object",
                                properties: {
                                    type: { type: "string", enum: ["use_item"] },
                                    item: { type: "string" }
                                },
                                required: ["type", "item"]
                            },
                            {
                                type: "object",
                                properties: {
                                    type: { type: "string", enum: ["attack"] }
                                },
                                required: ["type"]
                            }
                        ]
                    }
                },
                required: ["game_id", "action"]
            }
        }
    ]
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
    if (request.params.name === "game.start_and_describe") {
        const state = await engine.startGame();
        const description = describeState(state);

        return {
            content: [
                { type: "text", text: description },
                { type: "text", text: JSON.stringify(state) }
            ]
        };
    }

    if (request.params.name === "game.apply_and_explain") {
        const { game_id, action } = request.params.arguments as { game_id: string; action: GameAction };
        const updated = await engine.applyAction(game_id, action);
        const description = describeState(updated);

        return {
            content: [
                { type: "text", text: description },
                { type: "text", text: JSON.stringify(updated) }
            ]
        };
    }

    throw new Error(`Unknown tool: ${request.params.name}`);
});



// Start the MCP server over stdio
const transport = new StdioServerTransport();
await server.connect(transport);
