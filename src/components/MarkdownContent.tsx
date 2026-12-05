import React from 'react';
import ReactMarkdown, { type Components, type UrlTransform } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { toast } from 'sonner';
import { openExternalUrl } from '../utils/openExternalUrl';
import { sanitizeMarkdownUrl } from '../utils/markdown';

interface MarkdownContentProps {
  content: string;
  className?: string;
}

const REMARK_PLUGINS = [remarkGfm];

const transformMarkdownUrl: UrlTransform = (url, key) =>
  sanitizeMarkdownUrl(url, { allowMailto: key === 'href' });

function omitHastNode<T extends { node?: unknown }>(props: T): Omit<T, 'node'> {
  const rest = { ...props };
  delete rest.node;
  return rest;
}

const MARKDOWN_COMPONENTS: Components = {
  a(props) {
    const { href, children, ...rest } = omitHastNode(props);
    const safeHref = sanitizeMarkdownUrl(href, { allowMailto: true });
    if (!safeHref) {
      return <span className="markdown-link-blocked">{children}</span>;
    }

    return (
      <a
        {...rest}
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        draggable={false}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void openExternalUrl(safeHref).catch(() => {
            toast.error('打开链接失败，请重试');
          });
        }}
        onAuxClick={(event) => {
          if (event.button !== 1) return;
          event.preventDefault();
          event.stopPropagation();
          void openExternalUrl(safeHref).catch(() => {
            toast.error('打开链接失败，请重试');
          });
        }}
      >
        {children}
      </a>
    );
  },

  img(props) {
    const { src, alt, title } = omitHastNode(props);
    const safeSrc = sanitizeMarkdownUrl(src, { allowMailto: false });
    if (!safeSrc) {
      return alt ? <span className="markdown-image-fallback">{alt}</span> : null;
    }

    return (
      <img
        src={safeSrc}
        alt={alt ?? ''}
        title={title}
        loading="lazy"
        referrerPolicy="no-referrer"
        draggable={false}
      />
    );
  },

  table(props) {
    const { children, ...rest } = omitHastNode(props);
    return (
      <div className="markdown-table-wrap">
        <table {...rest}>{children}</table>
      </div>
    );
  },

  input(props) {
    const { type, checked, className, ...rest } = omitHastNode(props);
    if (type === 'checkbox') {
      return (
        <input
          {...rest}
          type="checkbox"
          checked={Boolean(checked)}
          disabled
          readOnly
          className={className ? `markdown-task-checkbox ${className}` : 'markdown-task-checkbox'}
        />
      );
    }
    return <input {...rest} type={type} className={className} />;
  },
};

export default function MarkdownContent({ content, className = '' }: MarkdownContentProps) {
  return (
    <div className={className ? `markdown-content ${className}` : 'markdown-content'}>
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        urlTransform={transformMarkdownUrl}
        components={MARKDOWN_COMPONENTS}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
