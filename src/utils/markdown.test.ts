import { describe, expect, it } from 'vitest';
import { isSafeExternalUrl, sanitizeMarkdownUrl, stripMarkdown } from './markdown';

describe('sanitizeMarkdownUrl & isSafeExternalUrl', () => {
  it('allows http, https, and mailto URLs and normalizes uppercase schemes', () => {
    expect(sanitizeMarkdownUrl('https://example.com/docs?a=1#top')).toBe('https://example.com/docs?a=1#top');
    expect(sanitizeMarkdownUrl('http://localhost:3000/test')).toBe('http://localhost:3000/test');
    expect(sanitizeMarkdownUrl('mailto:team@example.com')).toBe('mailto:team@example.com');
    expect(sanitizeMarkdownUrl('  HTTPS://Example.COM/Path  ')).toBe('https://example.com/Path');
    expect(isSafeExternalUrl('https://github.com/zzephyrxx/SemiDone')).toBe(true);
    expect(isSafeExternalUrl('mailto:hello@example.com')).toBe(true);
  });

  it('rejects dangerous protocols, control characters, and relative paths', () => {
    const blocked = [
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      'java\tscript:alert(1)',
      'java\nscript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
      'blob:https://example.com/123',
      'tel:+1234567890',
      '/relative/path',
      '#anchor-only',
      '//evil.example.com/phish',
      '',
      '   ',
    ];

    for (const url of blocked) {
      expect(sanitizeMarkdownUrl(url), `expected ${JSON.stringify(url)} to be blocked`).toBe('');
      expect(isSafeExternalUrl(url)).toBe(false);
    }
  });

  it('disallows mailto when allowMailto is false (image sources)', () => {
    expect(sanitizeMarkdownUrl('mailto:a@b.com', { allowMailto: false })).toBe('');
    expect(sanitizeMarkdownUrl('https://example.com/pic.png', { allowMailto: false })).toBe(
      'https://example.com/pic.png',
    );
  });
});

describe('stripMarkdown', () => {
  it('strips headings, emphasis, strikethrough, and nested formatting', () => {
    const md = '# 一级标题\n## 二级标题 ##\n这是 **加粗**、*斜体*、~~删除线~~ 与 **_混合强调_**';
    expect(stripMarkdown(md)).toBe('一级标题 二级标题 这是 加粗、斜体、删除线 与 混合强调');
  });

  it('strips lists, task list checkboxes, and nested blockquotes', () => {
    const md = [
      '- [x] 完成 Markdown 解析',
      '- [ ] 编写单元测试',
      '1. 有序第一项',
      '> 引用内容',
      '> - [X] 引用里的任务',
    ].join('\n');
    expect(stripMarkdown(md)).toBe('完成 Markdown 解析 编写单元测试 有序第一项 引用内容 引用里的任务');
  });

  it('keeps link labels and image alt text while removing URLs and reference defs', () => {
    const md = [
      '查看 [开发文档](https://example.com/docs/Foo_(bar)) 与 [参考][ref]',
      '以及 ![架构图](https://example.com/arch.png "title") 和 ![](https://example.com/empty.png)',
      '联系 <mailto:dev@example.com>',
      '',
      '[ref]: https://example.com/ref',
    ].join('\n');
    expect(stripMarkdown(md)).toBe('查看 开发文档 与 参考 以及 架构图 和 联系 mailto:dev@example.com');
  });

  it('strips inline code and fenced code block markers without corrupting code identifiers', () => {
    const md = [
      '运行 `npm run test` 检查 `snake_case_name` 与 ``code `tick` ``',
      '```ts',
      'const total = a_b_c * 2;',
      '```',
    ].join('\n');
    expect(stripMarkdown(md)).toBe('运行 npm run test 检查 snake_case_name 与 code `tick` const total = a_b_c * 2;');
  });

  it('flattens GFM tables and drops horizontal rules', () => {
    const md = [
      '| 模块 | 状态 |',
      '| --- | :---: |',
      '| 详情页 | 完成 |',
      '---',
      '***',
    ].join('\n');
    expect(stripMarkdown(md)).toBe('模块 状态 详情页 完成');
  });

  it('preserves plain text underscores, math symbols, and unescapes markdown punctuation', () => {
    expect(stripMarkdown('变量 foo_bar_baz 且 2 * 3 = 6，\\*字面星号\\*')).toBe(
      '变量 foo_bar_baz 且 2 * 3 = 6，*字面星号*',
    );
    expect(stripMarkdown('   \n---\n   ')).toBe('');
    expect(stripMarkdown('')).toBe('');
  });
});
