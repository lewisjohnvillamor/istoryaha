import { useState } from 'react';
import { share } from './api.ts';

export function ShareButton({ text, label, className = 'main' }: { text: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return <button className={className} onClick={async () => setCopied(await share(text))}>{copied ? 'Copied. Paste it in a chat' : label}</button>;
}
