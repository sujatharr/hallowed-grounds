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

## 20 Nov: Building and testing the MCP server
- Reviewed tasks.md; asked Kiro to add required test tasks and a final hands-on check.
- Ran all tasks; read types.ts, ids.ts, log.ts and response.ts to understand them.
- Connected the server to Kiro and tested through chat: created designs, added beds,
  and confirmed a bed 1 m past the boundary is rejected with "1.00 m past lot edge 0".
- Gaps I found by testing, each fixed through the spec (requirements → design → code):
  - North angle couldn't be set, and compass directions weren't converted to the page.
  - Beds could overlap other beds; now rejected, naming the existing bed.
  - Lawn removed as a bed surface; anything that isn't a bed is lawn.
- Learned: Kiro's agent reads my spec and code, so it can explain gaps like it identified the bed was overlapping and probably shouldn't; my future
  groundskeeper will only see tool descriptions and results.

## 25 Nov: Hook
Hook created via the UI but not firing on save; tried reloading, a blank pattern and output to a file. To investigte further or ask in Kiro Discord.

Kiro surprised me - it found a security gap in the change I asked for (when I asked that only the allowed list be sent to Claude, it pointed out Claude could ask any other than the allowed list), and flagged it rather than silently adding it


## 26 Nov: Claude Call
Haiku got page corners wrong and the calculation had to be included in the code. Once the calculation was added in the code, both Haiku and Sonnet responded the same way.

Groundskeeper instructions (for later)
Don't make sun, shade or plant-health claims unless a tool result provides them.

## 27 Nov: Same MCP Server two clients
I added a bed from Kiro chat and my webapp to validate that both pointed to the same MCP server.
The first working end-to-end chat, the two-data-folders bug that DATA_DIR fixed, and Kiro and the app sharing designs.


## Polish list:
"N" lies on its side when the compass rotates
Bed names spill past small beds
Haiku's replies are plain; consider Sonnet for the demo