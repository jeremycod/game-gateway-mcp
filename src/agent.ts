// src/agent.ts
import "dotenv/config";
import OpenAI from "openai";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

//
// 1. Types that match your MCP gateway
//

type GameAction =
    | { type: "move"; direction: "north" | "south" | "east" | "west" }
    | { type: "inspect" }
    | { type: "pickup" }
    | { type: "use_item"; item: string }
    | { type: "attack" };

interface GameState {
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

//
// 2. MCP client that talks to game-gateway-mcp (server.ts)
//

class GameGatewayClient {
    private client: McpClient;
    private ready: Promise<void>;

    constructor() {
        const transport = new StdioClientTransport({
            // Spawn your TS MCP gateway as a child process
            command: "npx",
            args: ["tsx", "src/server.ts"],
        });

        this.client = new McpClient(
            { name: "game-agent-gateway-client", version: "0.1.0" },
            { capabilities: {} }
        );

        this.ready = this.client.connect(transport);
    }

    private async callTool(name: string, args: Record<string, unknown>) {
        await this.ready;

        const result = await this.client.callTool({
            name,
            arguments: args,
        });

        const contents = (result.content ?? []) as Array<{
            type: string;
            [key: string]: any;
        }>;

        if (!contents.length) {
            throw new Error(`Gateway tool ${name} returned no content`);
        }

        // Your gateway returns text content with embedded JSON
        const textContent = contents.find((c) => c.type === "text");
        if (!textContent?.text) {
            throw new Error(`No text content returned from ${name}`);
        }

        // Extract JSON from the text content
        const jsonMatch = textContent.text.match(/Game State \(JSON\):\s*({[\s\S]*})/);
        if (!jsonMatch) {
            throw new Error(`No JSON state found in response from ${name}`);
        }

        const state = JSON.parse(jsonMatch[1]) as GameState;
        const description = textContent.text.split('Game State (JSON):')[0].trim();

        return {
            json: state,
            text: description,
            raw: contents,
        };
    }

    async startAndDescribe(): Promise<{ state: GameState; description: string }> {
        const result = await this.callTool("game.start_and_describe", {});
        if (!result.json || !result.text) {
            throw new Error(
                "game.start_and_describe did not return both json and text content"
            );
        }
        return { state: result.json, description: result.text };
    }

    async applyAndExplain(
        gameId: string,
        action: GameAction
    ): Promise<{ state: GameState; description: string }> {
        const result = await this.callTool("game.apply_and_explain", {
            game_id: gameId,
            action,
        });
        if (!result.json || !result.text) {
            throw new Error(
                "game.apply_and_explain did not return both json and text content"
            );
        }
        return { state: result.json, description: result.text };
    }

    async close() {
        await this.client.close();
    }
}

//
// 3. OpenAI setup with tools that mirror the gateway
//

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = [
    {
        type: "function",
        function: {
            name: "game_start_and_describe",
            description:
                "Start a new Treasure Quest game and get the initial state and description.",
            parameters: {
                type: "object",
                properties: {},
            },
        },
    },
    {
        type: "function",
        function: {
            name: "game_apply_and_explain",
            description:
                "Apply an action in the game. The action can be move/inspect/pickup/use_item/attack. The game_id is managed by the agent; you only need to supply the action.",
            parameters: {
                type: "object",
                properties: {
                    action: {
                        oneOf: [
                            {
                                type: "object",
                                properties: {
                                    type: { type: "string", enum: ["move"] },
                                    direction: {
                                        type: "string",
                                        enum: ["north", "south", "east", "west"],
                                    },
                                },
                                required: ["type", "direction"],
                            },
                            {
                                type: "object",
                                properties: {
                                    type: { type: "string", enum: ["inspect"] },
                                },
                                required: ["type"],
                            },
                            {
                                type: "object",
                                properties: {
                                    type: { type: "string", enum: ["pickup"] },
                                },
                                required: ["type"],
                            },
                            {
                                type: "object",
                                properties: {
                                    type: { type: "string", enum: ["use_item"] },
                                    item: { type: "string" },
                                },
                                required: ["type", "item"],
                            },
                            {
                                type: "object",
                                properties: {
                                    type: { type: "string", enum: ["attack"] },
                                },
                                required: ["type"],
                            },
                        ],
                    },
                },
                required: ["action"],
            },
        },
    },
];

//
// 4. Agent loop: glue OpenAI <-> MCP gateway
//

async function runAgent() {
    const rl = readline.createInterface({ input, output });
    const gateway = new GameGatewayClient();

    let gameId: string | null = null;

    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
        {
            role: "system",
            content:
                "You are an agent playing a turn-based text adventure game via tools. " +
                "Always use the tools to interact with the world. " +
                "If no game is active, call game_start_and_describe first. " +
                "You must NOT invent game results; instead, use the tool outputs. " +
                "You can perform MULTIPLE tool calls in sequence to achieve a goal, " +
                "like moving several times before inspecting or picking up items. " +
                "Stop when you believe the user's immediate request is satisfied, or the game ends.",
        },
    ];

    console.log(
        "Game agent ready. Type instructions like 'start a new game' or 'go east and inspect the area'."
    );

    mainLoop: while (true) {
        const userInput = await rl.question("> ");

        if (!userInput.trim()) continue;
        if (userInput.toLowerCase() === "exit" || userInput.toLowerCase() === "quit") {
            break mainLoop;
        }

        messages.push({ role: "user", content: userInput });

        // Multi-step tool execution loop
        const MAX_TOOL_STEPS = 5;
        
        for (let step = 0; step < MAX_TOOL_STEPS; step++) {
            const completion = await openai.chat.completions.create({
                model: "gpt-4.1-mini",
                messages,
                tools,
                tool_choice: "auto",
            });

            const msg = completion.choices[0].message;

            if (!msg.tool_calls || msg.tool_calls.length === 0) {
                // No more tools requested – break to final natural-language answer
                messages.push({ role: "assistant", content: msg.content ?? "" });
                console.log("\n[AGENT]:");
                console.log(msg.content ?? "");
                console.log("");
                break;
            }

            // Add the assistant message with tool_calls
            messages.push(msg);
            
            // Execute all requested tools
            for (const toolCall of msg.tool_calls) {
                if (toolCall.type !== "function") continue;
                
                const toolName = toolCall.function.name;
                const argsRaw = toolCall.function.arguments || "{}";
                let args: any;
                try {
                    args = JSON.parse(argsRaw);
                } catch {
                    args = {};
                }

                if (toolName === "game_start_and_describe") {
                    const { state, description } = await gateway.startAndDescribe();
                    gameId = state.game_id;

                    console.log("\n[GAME ENGINE]:");
                    console.log(description);
                    console.log("");

                    messages.push({
                        role: "tool",
                        tool_call_id: toolCall.id,
                        content: JSON.stringify({
                            type: "start_result",
                            game_id: state.game_id,
                            state,
                            description,
                        }),
                    });
                } else if (toolName === "game_apply_and_explain") {
                    if (!gameId) {
                        // If we don't have a game yet, start one first
                        const { state, description } = await gateway.startAndDescribe();
                        gameId = state.game_id;

                        console.log("\n[GAME ENGINE]:");
                        console.log(description);
                        console.log("");
                    }

                    const action = args.action as GameAction;

                    const { state, description } = await gateway.applyAndExplain(
                        gameId,
                        action
                    );

                    // If game ended, reset gameId and add note to model
                    if (state.game_over) {
                        console.log("\n[GAME ENGINE]: Game over.");
                        gameId = null;
                    }

                    console.log("\n[GAME ENGINE]:");
                    console.log(description);
                    console.log("");

                    messages.push({
                        role: "tool",
                        tool_call_id: toolCall.id,
                        content: JSON.stringify({
                            type: "apply_result",
                            game_id: state.game_id,
                            state,
                            description,
                            note: state.game_over
                                ? "The game has ended. Do not attempt further actions in this game."
                                : null,
                        }),
                    });
                } else {
                    console.warn("Unknown tool call from model:", toolName);
                }
            }
        }
    }

    await gateway.close();
    rl.close();
}

runAgent().catch((err) => {
    console.error("Agent crashed:", err);
    process.exit(1);
});