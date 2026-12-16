import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMarkdown } from '../markdown.ts';

test('paragraphs, headings, rules and quotes', () => {
  const blocks = parseMarkdown('# Title\n\nFirst line\ncontinues.\n\n---\n\n> One quote\n> second line');
  assert.equal(blocks.length, 4);
  assert.deepEqual(blocks[0], {
    kind: 'heading',
    level: 1,
    inlines: [{ kind: 'text', text: 'Title' }],
  });
  assert.deepEqual(blocks[1], {
    kind: 'paragraph',
    inlines: [{ kind: 'text', text: 'First line continues.' }],
  });
  assert.deepEqual(blocks[2], { kind: 'rule' });
  assert.deepEqual(blocks[3], {
    kind: 'quote',
    inlines: [{ kind: 'text', text: 'One quote second line' }],
  });
});

test('fenced code keeps its lines and language', () => {
  const blocks = parseMarkdown('Run this:\n```sh\necho one\n\necho two\n```\nDone.');
  assert.equal(blocks.length, 3);
  assert.deepEqual(blocks[1], { kind: 'code', language: 'sh', text: 'echo one\n\necho two' });
});

test('lists keep markers', () => {
  const blocks = parseMarkdown('- one\n- two\n\n1. first\n2. second');
  assert.equal(blocks.length, 2);
  const unordered = blocks[0];
  assert.equal(unordered.kind, 'list');
  if (unordered.kind === 'list') {
    assert.equal(unordered.ordered, false);
    assert.deepEqual(unordered.items.map((item) => item.marker), ['•', '•']);
  }
  const ordered = blocks[1];
  assert.equal(ordered.kind, 'list');
  if (ordered.kind === 'list') {
    assert.equal(ordered.ordered, true);
    assert.deepEqual(ordered.items.map((item) => item.marker), ['1.', '2.']);
  }
});

test('inline code, links, bold, italic and escapes', () => {
  const blocks = parseMarkdown('See `code` and [the doc](https://example.com), **bold**, *soft* and \\*plain\\*.');
  assert.equal(blocks.length, 1);
  const block = blocks[0];
  assert.equal(block.kind, 'paragraph');
  if (block.kind !== 'paragraph') return;
  assert.deepEqual(block.inlines, [
    { kind: 'text', text: 'See ' },
    { kind: 'code', text: 'code' },
    { kind: 'text', text: ' and ' },
    { kind: 'link', text: 'the doc', href: 'https://example.com' },
    { kind: 'text', text: ', ' },
    { kind: 'bold', text: 'bold' },
    { kind: 'text', text: ', ' },
    { kind: 'italic', text: 'soft' },
    { kind: 'text', text: ' and *plain*.' },
  ]);
});

test('raw HTML stays text', () => {
  const blocks = parseMarkdown('<b>hello</b> & <script>x</script>');
  assert.deepEqual(blocks, [
    { kind: 'paragraph', inlines: [{ kind: 'text', text: '<b>hello</b> & <script>x</script>' }] },
  ]);
});
