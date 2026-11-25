import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readme = readFileSync(resolve(process.cwd(), "README.md"), "utf8");

describe("README content", () => {
  it("has a Connecting to Kiro section (Req 11.1)", () => {
    expect(readme).toMatch(/^## Connecting to Kiro\s*$/m);
  });

  it("documents the MCP config keys (Req 11.1)", () => {
    const section = readme.split(/^## Connecting to Kiro\s*$/m)[1] ?? "";
    expect(section).toContain('"command"');
    expect(section).toContain('"args"');
    expect(section).toMatch(/transport/i);
    expect(section).toContain('"stdio"');
  });

  it("documents the build and start commands (Req 11.2)", () => {
    expect(readme).toContain("npm run build");
    expect(readme).toContain("npm start");
    expect(readme).toContain("node dist/index.js");
  });

  it("lists all five tools and the design:// resource (Req 11.3)", () => {
    for (const tool of ["get_design", "create_design", "add_bed", "remove_item", "list_designs"]) {
      expect(readme).toContain(tool);
    }
    expect(readme).toContain("design://");
  });

  it("states stdio launch by the client and no port needed (Req 11.4)", () => {
    expect(readme).toMatch(/stdio/i);
    expect(readme).toMatch(/launches the server as a child process/i);
    expect(readme).toMatch(/no port/i);
  });
});
