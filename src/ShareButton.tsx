import { useState } from 'react';
import { share } from './api.ts';
import { Icon } from './Icon.tsx';

export function ShareButton({ text, label, icon = 'send' }: { text: string; label: string; icon?: 'send' | 'link' }) {
  const [copied, setCopied] = useState(false);
  return <button className="main" onClick={async () => setCopied(await share(text))}><Icon name={icon} />{copied ? 'Copied. Paste it in a chat' : label}</button>;
}
