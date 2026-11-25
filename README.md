# hallowed-grounds
An AI groundskeeper that designs yards that survive: CAD, climate maps, plant data and sun simulation stitched together via MCP, in a haunted UI where doomed plants wilt before you buy them

## Build and run

Requires Node.js 20 or later.

```
npm install
npm run build    # compiles TypeScript to dist/
npm start        # runs node dist/index.js
```

Designs are saved as JSON files in `./data`, relative to the working directory the server is started from. The folder is created on startup.

## Connecting to Kiro

Build the server first (`npm run build`), then add this block to the Kiro MCP settings file (`.kiro/settings/mcp.json` in your workspace, or `~/.kiro/settings/mcp.json` for all workspaces). Replace the path in `args` with the absolute path to `dist/index.js` on your machine.

```json
{
  "mcpServers": {
    "hallowed-grounds": {
      "type": "stdio",
      "command": "node",
      "args": ["/absolute/path/to/hallowed-grounds/dist/index.js"]
    }
  }
}
```

The server uses stdio transport. Kiro (the MCP client) launches the server as a child process and talks to it over the process's stdin and stdout, so you do not start it yourself, and no port or network address is needed. The server writes logs to stderr only.

## Tools

| Tool | Description |
| --- | --- |
| `get_design` | Returns a full design (lot, structures, beds, plant placements) by design ID. |
| `create_design` | Creates a new empty design from a name, a four-digit Australian postcode and a lot boundary in metres. |
| `add_bed` | Adds a named bed (mulch or gravel) to a design; areas without beds are lawn. It rejects beds outside the lot or overlapping a structure or another bed. |
| `remove_item` | Removes a bed (and its plant placements) or a single plant placement from a design by item ID. |
| `list_designs` | Lists the ID, name and postcode of every saved design. |

## Resources

| Resource | Description |
| --- | --- |
| `design://{id}` | A saved design as `application/json`. |

## Groundskeeper Backend

The `backend/` folder holds an HTTP server that lets a chat client talk to Claude, which edits designs through the MCP server above.

### Prerequisites

- Node.js 20 or later
- An Anthropic API key

### Configuration

Copy `backend/.env.example` to `backend/.env` and set your key:

```
cp backend/.env.example backend/.env
# then edit backend/.env
ANTHROPIC_API_KEY=<value>
```

The `.env` file is optional. You can set the same variables in the process environment instead, and real environment values take precedence over the file. `ANTHROPIC_API_KEY` is required and must not be blank, or the server exits at startup with an error.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `ANTHROPIC_API_KEY` | Yes | none | Anthropic API key. |
| `CLAUDE_MODEL` | No | `claude-haiku-5-5` | Claude model ID. |
| `MCP_SERVER_PATH` | No | `../dist/index.js` | Path to the MCP server entry point. A relative path resolves against `backend/`. |
| `PORT` | No | `3000` | HTTP port, an integer from 1 to 65535. |
| `CLAUDE_TOOL_ALLOWLIST` | No | `get_design,add_bed,remove_item` | Comma-separated MCP tools Claude may call. |

### Install, build and start

1. Install and build the MCP server from the repository root. This produces `dist/index.js`, which the backend launches.
   ```
   npm install
   npm run build
   ```
2. Install the backend dependencies and build it.
   ```
   cd backend
   npm install
   npm run build
   ```
3. Start the backend (still in `backend/`).
   ```
   npm start
   ```

The server listens on `http://localhost:3000` unless `PORT` is set.

### Endpoints

| Method and path | Description |
| --- | --- |
| `POST /api/chat` | Sends a conversation about one design to Claude. Returns `{ reply, toolCalls, design }`. |
| `GET /api/designs` | Lists saved designs. |
| `GET /api/designs/:id` | Returns one design, or 404 if it does not exist. |

Errors are returned as `{ "error": "<message>" }`.

### Example

`messages` holds 1 to 100 items, each with a `role` of `user` or `assistant` and non-empty `content`. The last message must be from the `user`.

```
curl -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -d '{
    "designId": "0f2f0fda-2ee7-4f9b-9e88-65752786aa18",
    "messages": [
      { "role": "user", "content": "Add a gravel bed along the north fence." }
    ]
  }'
```
