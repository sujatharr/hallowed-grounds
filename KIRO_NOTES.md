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
First real chat through my own agent loop
- Backend spec built: Hono server, hand-written agent loop, 8-round limit,  design_id guard, tool allowlist, and refusing tools not on the allowlist.
- First real chat ("add a herb bed in the south-west corner") worked, but the tool calls showed Claude put the bed in the wrong corner, deleted it, sent a blank call, then got it right: four calls instead of one.
- Fix: the system prompt now includes a compass-to-page table calculated in code from northAngle, instead of trusting the model to rotate directions in its head. Lesson: anything that can be calculated reliably belongs in code.
- Compared models on the same request: Haiku and Sonnet both got it in one call with the table. Kept Haiku for development (cheaper); Sonnet has more personality, so I'll decide for the demo.
- Started backend/evals.md: compass cases for turned and plain yards, plus safety cases for the guards.

Groundskeeper instructions (for later)
Don't make sun, shade or plant-health claims unless a tool result provides them.

## 27 Nov: Same MCP Server two clients
I added a bed from Kiro chat and my webapp to validate that both pointed to the same MCP server.
The first working end-to-end chat, the two-data-folders bug that DATA_DIR fixed, and Kiro and the app sharing designs.
Structures and enclosures are added 
- Web app spec (React 19 + Vite + TypeScript, SVG plan view). Review catches:
  - No test for the compass rotation; added (0 = up, 90 = right, 180 = down).
  - The stale-reply guard compared design IDs, which fails if you switch away and back; changed to a conversation counter.
  - The steering doc still described a different folder layout; updated it so later specs follow the real structure.
- Bug: the backend's MCP server and Kiro's used different data folders, so designs looked different in each. Fixed with DATA_DIR (one folder for all).
- First full loop in the browser: chat request → agent → MCP → bed appears on  the plan without reloading.

## 27–28 Nov: Structures and enclosures
- New spec: the house and yard items (obstacles), plus netted enclosures, shade houses and glasshouses that can cover beds. Brisbane wildlife (possums, rats, bush turkeys) is the motivation.
- Design decisions:
  - enclosureId (is this bed protected?) is derived from the geometry every time, never trusted from storage, so it can't drift or make a design unloadable.
  - Structures got an optional height now, ready for shade calculations later.
- Kiro surprised me: it noticed on its own that old design files have no enclosureId or height and must keep loading (backward compatibility).
- The groundskeeper suggests a netted enclosure for possums, explains that a glasshouse overheats in a Brisbane summer, and refuses a water tank on a bed while offering an alternative spot.

## 28 Nov: Plants and Sun
- 463 tests passed but the built server failed with SunCalc.getPosition is not a function. Vitest loads CommonJS packages differently from plain Node, so import * as SunCalc only worked in tests. Fixed with a default import and added a smoke test that runs the built code from dist.
- Turned off the test-on-save hook: running the full suite on every save during Kiro's tasks caused parallel runs and timeouts.

## 29 Nov: Good lesson
Use buttons for actions that are clear and repeatable, and AI for the open-ended ones. Buttons are faster, cheaper, predictable and easy to test. AI earns its place where there are too many possible requests to build a button for each. Good AI products have both.

## Debugging stories (28 Nov)
- Windows test cascade: one disk-heavy property test timed out after 5 s, kept running in the background, and broke clean-up in a dozen other tests.
  Lesson: read the first failure; the rest were knock-on effects. Fixed with fewer runs, a longer timeout and retrying clean-up.
- A test caught .gitignore hiding .env.example, which would never have reached GitHub. Removed a test that checked the exact wording of
  .gitignore (testing wording, not behaviour) but kept the check that asks Git directly.
- The groundskeeper said it had no structure tool, even though the server listed add_structure. Cause: an old CLAUDE_TOOL_ALLOWLIST line in my .env overrode the new default. Lesson: settings that override defaults can silently hide code changes; log the effective allowlist at startup.

## Polish list:
"N" lies on its side when the compass rotates
Bed names spill past small beds
Haiku's replies are plain; consider Sonnet for the demo
After creating a design, the form keeps its values and stays open. It would feel tidier if it closed or cleared.
Labels pile up on small items. "Herb bed," the enclosure's name and the marker overlap into a jumble. Small structures need labels outside the shape, or only on hover.
The legend's house swatch is white, but the house is drawn dark purple. The swatch should use the same colour. The enclosure's swatch is also a flat colour rather than the mesh pattern.


## Known issues
- Check fetched twice on design switch: `useCheckResult` fetches once when the Design changes and again when the conversation counter resets. The second response replaces the first, so it is harmless but wasteful.
- Chat history sends only text, not tool calls, so the model can't see where earlier answers came from. Patched with a prompt rule; the full fix is sending a short tool note with each earlier turn.

## Reflections so far
- Spec-driven vs vibe coding: Spec-driven is quite structured and gives me a option to review the requuirements, design and tasks in detail before anything is built.  What's missing for me is that I don't read most of the generated code, which makes me a little nervous about what has actually been built. What reassures me is the 400+ tests, the evals, and testing each feature by hand. 
- What I'd do differently: I have used Claude to generate the initial requirement. After the competition, I am going to write the initial specs on my own and review each one before rushing through things.Reviewing it with Claude helped me catch somethings that would have taken me weeks to identify. But I want to see if I can catch those in the review.

- What actually happened today, in the wrong chat
My prompt landed in a spec that was already built, so there was no fresh requirements → design → tasks process to go through. Kiro treated it as "go and do this" and jumped straight to action: installing a library, writing scripts and scraping a website. I had to stop and undo those changes and then added plants and sun specs.

