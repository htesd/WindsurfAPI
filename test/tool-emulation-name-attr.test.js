import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ToolCallStreamParser,
  parseToolCallsFromText,
} from '../src/handlers/tool-emulation.js';

// Regression for the `<tool_call name="X">…</tool_call>` opening-tag variant.
//
// DeepSeek-V4 (provider=deepseek, dialect=openai_json_xml) does NOT emit the
// canonical `<tool_call>{"name":...,"arguments":{...}}</tool_call>` the
// preamble asks for. Server logs show it emits the function name as a tag
// ATTRIBUTE instead:
//
//   <tool_call name="Glob"> {"pattern":"**/*.java","path":"C:\\..."} </tool_call>
//
// and sometimes a Claude-style `<parameter>` body with no JSON at all:
//
//   <tool_call><parameter name="format">markdown</parameter>
//   <parameter name="url">https://…</parameter></tool_call>
//
// The parser hard-coded `<tool_call>` as the opening sentinel, so the
// attribute form never matched and the whole call was dropped as text
// (`parser found 0 tool_calls; markers=xml_tag`). The agent loop then
// stalled because the client never received tool_calls.

describe('ToolCallStreamParser — <tool_call name="X"> attribute form', () => {
  it('parses name attribute + JSON body (DeepSeek-V4 primary shape)', () => {
    const parser = new ToolCallStreamParser();
    const r = parser.feed(
      '<tool_call name="Glob"> {"pattern": "**/*.java", "path": "/tmp/web"} </tool_call>'
    );
    const flush = parser.flush();
    const calls = [...r.toolCalls, ...flush.toolCalls];
    assert.equal(calls.length, 1);
    assert.equal(calls[0].name, 'Glob');
    const args = JSON.parse(calls[0].argumentsJson);
    assert.equal(args.pattern, '**/*.java');
    assert.equal(args.path, '/tmp/web');
  });

  it('parses multiple parallel name-attribute calls', () => {
    const parser = new ToolCallStreamParser();
    const r = parser.feed(
      '<tool_call name="Glob"> {"pattern": "**/*.java"} </tool_call>\n' +
      '<tool_call name="Glob"> {"pattern": "**/*.sql"} </tool_call>'
    );
    const flush = parser.flush();
    const calls = [...r.toolCalls, ...flush.toolCalls];
    assert.equal(calls.length, 2);
    assert.equal(calls[0].name, 'Glob');
    assert.equal(JSON.parse(calls[0].argumentsJson).pattern, '**/*.java');
    assert.equal(JSON.parse(calls[1].argumentsJson).pattern, '**/*.sql');
  });

  it('name attribute streamed split across chunks', () => {
    const parser = new ToolCallStreamParser();
    const out = [];
    for (const chunk of ['<tool_call na', 'me="Read"> {"path', '":"./x.js"} </tool', '_call>']) {
      const r = parser.feed(chunk);
      out.push(...r.toolCalls);
    }
    const flush = parser.flush();
    out.push(...flush.toolCalls);
    assert.equal(out.length, 1);
    assert.equal(out[0].name, 'Read');
    assert.equal(JSON.parse(out[0].argumentsJson).path, './x.js');
  });

  it('parses name attribute + <parameter> body (Claude-style)', () => {
    const parser = new ToolCallStreamParser();
    const r = parser.feed(
      '<tool_call name="read_url"><parameter name="format">markdown</parameter>' +
      '<parameter name="timeout">30</parameter>' +
      '<parameter name="url">https://example.com/a</parameter></tool_call>'
    );
    const flush = parser.flush();
    const calls = [...r.toolCalls, ...flush.toolCalls];
    assert.equal(calls.length, 1);
    assert.equal(calls[0].name, 'read_url');
    const args = JSON.parse(calls[0].argumentsJson);
    assert.equal(args.format, 'markdown');
    assert.equal(args.url, 'https://example.com/a');
    // numeric-looking params stay strings unless clearly numbers — accept either
    assert.ok(args.timeout === 30 || args.timeout === '30');
  });

  it('canonical JSON form still works (no regression)', () => {
    const parser = new ToolCallStreamParser();
    const r = parser.feed('<tool_call>{"name":"Read","arguments":{"path":"./f.js"}}</tool_call>');
    const flush = parser.flush();
    const calls = [...r.toolCalls, ...flush.toolCalls];
    assert.equal(calls.length, 1);
    assert.equal(calls[0].name, 'Read');
    assert.equal(JSON.parse(calls[0].argumentsJson).path, './f.js');
  });

  it('non-stream parseToolCallsFromText handles name-attribute form', () => {
    const { toolCalls } = parseToolCallsFromText(
      'Let me search.\n<tool_call name="Grep"> {"q":"foo"} </tool_call>'
    );
    assert.equal(toolCalls.length, 1);
    assert.equal(toolCalls[0].name, 'Grep');
    assert.equal(JSON.parse(toolCalls[0].argumentsJson).q, 'foo');
  });
});
