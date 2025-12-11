// src/test-client.ts
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

async function main() {
    const transport = new StdioClientTransport({
        command: "node",
        args: ["./dist/server.js"] // or "tsx", ["src/server.ts"] in dev
    });

    const client = new Client(
        { name: "gateway-test-client", version: "0.1.0" },
        { capabilities: {} }
    );

    await client.connect(transport);

    const tools = await client.listTools();
    console.log("Tools:" + JSON.stringify(tools, null, 2));

    // 1) Start a game
    const startResult = await client.callTool({
        name: "game.start_and_describe",
        arguments: {}
    });

    console.log("Start result content:", startResult.content);

    const content = Array.isArray(startResult.content) ? startResult.content : [];
    const textContent = content.find((c: any) => c.type === "text");
    if (!textContent) throw new Error("No text content from start tool");

    // Extract JSON from the text content
    const jsonMatch = textContent.text.match(/Game State \(JSON\):\s*({[\s\S]*})/);
    if (!jsonMatch) throw new Error("No JSON state found in response");

    const state = JSON.parse(jsonMatch[1]) as { game_id: string };
    const gameId = state.game_id;
    console.log("Game ID:", gameId);

    // 2) Apply a move east
    const moveResult = await client.callTool({
        name: "game.apply_and_explain",
        arguments: {
            game_id: gameId,
            action: { type: "move", direction: "east" }
        }
    });

    console.log("Move result content:", moveResult.content);

    await client.close();
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
