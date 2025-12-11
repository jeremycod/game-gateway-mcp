# MCP Game Gateway

A Model Context Protocol (MCP) playground demonstrating how to build AI agents that interact with game engines through standardized protocols.

## Overview

This project contains:

1. **Rust game engine** - Implements core game logic (`game_start`, `game_apply_action`, etc.)
2. **TypeScript MCP gateway** - Exposes the game engine over the Model Context Protocol
3. **Node.js LLM agent** - Interprets natural language commands and calls MCP tools

Users can issue plain-English commands like "Start a new game and walk east, then inspect the area" and the LLM agent will translate these into appropriate game engine calls.

This architecture demonstrates real-world enterprise AI agent patterns where LLMs orchestrate actions across multiple MCP services.

## Architecture

```
┌──────────────────────┐
│ Human User            │
│ "go east + inspect"   │
└──────────┬───────────┘
           │ Natural language
           ▼
┌─────────────────────────────────┐
│  LLM Agent (OpenAI GPT-4.x)     │
│  - Understands instructions     │
│  - Chooses tools to call        │
│  - Synthesizes responses        │
└──────────┬──────────────────────┘
           │ Tool calls (JSON)
           ▼
┌─────────────────────────────────┐
│ MCP Gateway (TypeScript server) │
│  game.start_and_describe        │
│  game.apply_and_explain         │
└──────────┬──────────────────────┘
           │ MCP tools/call
           ▼
┌─────────────────────────────────┐
│ Rust Game Engine (treasure-rs)  │
│  - State machine                │
│  - Apply actions                │
│  - Produce JSON state + logs    │
└─────────────────────────────────┘
```

## Components

### Rust Game Engine
- Maintains game state (player, map, inventory)
- Implements game actions (`move`, `inspect`, etc.)
- Outputs machine-readable JSON and human-readable logs

### MCP Gateway (TypeScript)
- Wraps the Rust binary as an MCP server
- Provides standardized MCP tool endpoints
- Returns both JSON data and human-readable text for LLM processing

### LLM Agent (Node.js)
- Processes natural language input
- Selects appropriate tools to call
- Orchestrates multi-step gameplay sequences
- Generates narrative responses

## Benefits of MCP Architecture

The Model Context Protocol enables clean separation of concerns:

| Layer | Responsibility |
|-------|----------------|
| Rust engine | Deterministic game logic |
| Gateway | Tool mapping and transport |
| LLM agent | Natural language processing |

This pattern mirrors enterprise AI integrations with various backend services.

## Key Features

- **Natural language interface**: Users can give commands like "walk east, inspect the noise, and pick up anything interesting"
- **Structured tool calls**: LLM translates free text into precise API calls
- **Deterministic engine**: Game logic remains predictable and testable
- **Dual output format**: Both JSON data and human-readable text
- **Multi-step planning**: Agent can orchestrate complex sequences
- **Loose coupling**: LLM and game engine are completely independent

## Potential Extensions

- Multi-step planning capabilities
- Persistent memory of game state
- Additional MCP microservices
- LangGraph workflow integration
- Web or terminal user interfaces

## Getting Started

[Add installation and usage instructions here]

## Project Structure

[Add directory structure overview here]