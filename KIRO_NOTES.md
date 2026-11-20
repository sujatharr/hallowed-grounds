# Kiro build notes: Hallowed Grounds

These notes become my Kiroween write-up. One entry per session.

## 3 Nov: Setup
- Signed in to Kiro IDE. Windows had no default browser set, so the sign-in link failed; fixed by setting the default browser.
- Created a private GitHub repo with an MIT license.
- Generated steering docs (product, structure, tech).
- Created the first spec, the MCP server core, from a detailed prompt with explicit scope and out-of-scope lists.

## 9–10 Nov: Learning MCP before letting Kiro build it
- Built a hello-world MCP server by hand (`say_hello`, `bed_area`) and connected it to Kiro.
- Lessons: Claude decides and the client acts; stdio means logging only to stderr; tool descriptions control when tools fire; restart the server after every rebuild.
- Why: I wanted to understand MCP before Kiro wrote it for me.

## 19 Nov: Requirements and design
- Changed the spec for Australia: US ZIP code → 4-digit Australian postcode stored as a string; feet → metres throughout. Asked Kiro to update the whole spec so it stayed consistent.
- Generated the design.
- Spec-driven vs vibe coding so far: This is the first time I am trying this.
- What surprised me: Forgotten everything i learnt 10 days ago but the requirements.md is quite detailed.

## 20 Nov: Groundskeeper instructions (for later)
Be a thoughtful garden designer: choose sensible sizes, explain choices, ask before big or hard-to-undo changes.
Found a gap: north angle couldn’t be set and compass directions weren’t converted. Fixed in requirements, design and code, then verified in chat with a turned plan.
In Hallowed Grounds, the groundskeeper should always know which design is open on screen.