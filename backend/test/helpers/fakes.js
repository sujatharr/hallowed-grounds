/**
 * Scriptable fake. Each send() consumes the next step of the script. Calls are
 * recorded as deep copies, so later mutation of the message array by the loop
 * does not change what was recorded.
 */
export class FakeClaudeClient {
    script;
    repeatLast;
    calls = [];
    index = 0;
    constructor(script = [], repeatLast = false) {
        this.script = script;
        this.repeatLast = repeatLast;
    }
    async send(params) {
        this.calls.push(structuredClone(params));
        let step = this.script[this.index];
        if (step === undefined && this.repeatLast)
            step = this.script[this.script.length - 1];
        this.index++;
        if (step === undefined)
            throw new Error('FakeClaudeClient: script exhausted');
        if (step instanceof Error)
            throw step;
        if (typeof step === 'function')
            return step(params);
        return step;
    }
}
export const okResult = (text = 'ok') => ({ content: [{ type: 'text', text }] });
export const errorResult = (text = 'failed') => ({
    isError: true,
    content: [{ type: 'text', text }],
});
/** Scriptable fake MCP client; the handler may return a result or throw. */
export class FakeMcpClient {
    handler;
    toolDefs;
    calls = [];
    listToolsCalls = 0;
    constructor(handler = () => okResult(), toolDefs = []) {
        this.handler = handler;
        this.toolDefs = toolDefs;
    }
    async listTools() {
        this.listToolsCalls++;
        return this.toolDefs;
    }
    async callTool(name, args) {
        this.calls.push({ name, args: structuredClone(args) });
        return this.handler(name, args);
    }
}
// Script-building helpers
export const textBlock = (text) => ({ type: 'text', text });
export const toolUse = (id, name, input = {}) => ({ type: 'tool_use', id, name, input });
export const response = (...content) => ({ content });
