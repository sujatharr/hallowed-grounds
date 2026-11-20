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
