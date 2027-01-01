const TEXT = {
  ask: ['Istoryaha', 'Ask about someone you never got to know, and hear the answer from the people who loved them.'],
  tell: ['Someone has a question for you', 'Tap to see it, and answer in your own voice.'],
} as const;

/**
 * Adds what chat apps show under a link. Names and questions are left out on
 * purpose: the chat app's servers read this too.
 */
export function page(html: string, path: string, origin: string): string {
  const [title, about] = path.startsWith('/tell/') ? TEXT.tell : TEXT.ask;
  const safe = /^https?:\/\/[\w.-]+(:\d+)?$/.test(origin);
  const tags = [
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${about}" />`,
    ...(safe ? [`<meta property="og:image" content="${origin}/preview.jpg" />`, '<meta property="og:image:width" content="1200" />', '<meta property="og:image:height" content="630" />'] : []),
    '<meta name="twitter:card" content="summary_large_image" />',
  ];
  return html.replace('</head>', `${tags.join('\n')}\n</head>`);
}
