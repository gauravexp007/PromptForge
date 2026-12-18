import { MODE_LABELS, TARGET_LABELS } from '../data/uiConfig';
import type { ModeKey, PromptTokensDTO, TargetKey } from '../types/prompt';

export interface ExportPromptPayload {
  title?: string;
  idea?: string;
  prompt: string;
  target?: TargetKey;
  mode?: ModeKey;
  tokens?: PromptTokensDTO;
  folder?: string;
  tags?: string[];
}

export type SmartCopyPresetId =
  | 'cursorrules'
  | 'claude-projects'
  | 'chatgpt-custom'
  | 'ai-app-builders';

export interface SmartCopyPresetMeta {
  id: SmartCopyPresetId;
  label: string;
  hint: string;
  toastLabel: string;
}

export const SMART_COPY_PRESETS: ReadonlyArray<SmartCopyPresetMeta> = [
  {
    id: 'cursorrules',
    label: '.cursorrules',
    hint: 'Cursor IDE workspace rules',
    toastLabel: 'Copied formatted for .cursorrules',
  },
  {
    id: 'claude-projects',
    label: 'Claude Projects',
    hint: 'XML project instructions',
    toastLabel: 'Copied formatted for Claude Projects',
  },
  {
    id: 'chatgpt-custom',
    label: 'ChatGPT Custom',
    hint: 'Custom Instructions format',
    toastLabel: 'Copied formatted for ChatGPT Custom Instructions',
  },
  {
    id: 'ai-app-builders',
    label: 'AI App Builders',
    hint: 'Bolt · v0 · Lovable · AI Studio',
    toastLabel: 'Copied formatted for AI app builders',
  },
];

function slugifyFilename(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'promptforge-spec';
}

function resolveTitle(payload: ExportPromptPayload): string {
  const candidate = payload.title?.trim() || payload.idea?.trim();
  if (candidate) {
    return candidate.length > 84 ? `${candidate.slice(0, 81)}...` : candidate;
  }
  const firstLine = payload.prompt
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean);
  if (!firstLine) return 'PromptForge Prompt';
  const clean = firstLine.replace(/^[#>*-\s]+/, '').slice(0, 84);
  return clean || 'PromptForge Prompt';
}

function parsePromptSections(prompt: string): Array<{ heading: string; content: string }> {
  const lines = prompt.split('\n');
  const sections: Array<{ heading: string; content: string[] }> = [];
  let current: { heading: string; content: string[] } = { heading: 'Overview', content: [] };

  const headingPattern = /^(?:#{1,3}\s+(.+)|([A-Z][A-Z0-9\s,/&_-]{2,42}):\s*(.*))$/;

  for (const line of lines) {
    const match = line.trim().match(headingPattern);
    if (match) {
      if (current.content.length > 0 || sections.length > 0) {
        sections.push(current);
      }
      const headingText = (match[1] ?? match[2] ?? 'Section').trim();
      const trailing = match[3]?.trim();
      current = {
        heading: headingText,
        content: trailing ? [trailing] : [],
      };
    } else {
      current.content.push(line);
    }
  }

  if (current.content.length > 0 || sections.length === 0) {
    sections.push(current);
  }

  return sections
    .map((sec) => ({
      heading: sec.heading,
      content: sec.content.join('\n').trim(),
    }))
    .filter((sec) => sec.content.length > 0);
}

export function formatForPreset(
  preset: SmartCopyPresetId,
  payload: ExportPromptPayload
): string {
  const title = resolveTitle(payload);
  const targetLabel = payload.target ? TARGET_LABELS[payload.target] : 'General';
  const modeLabel = payload.mode ? MODE_LABELS[payload.mode] : 'Balanced';
  const body = payload.prompt.trim();

  switch (preset) {
    case 'cursorrules':
      return [
        `# .cursorrules — ${title}`,
        `# Target: ${targetLabel} | Density: ${modeLabel}`,
        '',
        '## Core Engineering Directives',
        '- Follow this specification strictly without inventing unrelated boilerplate or placeholder stubs.',
        '- Prefer clean, modular TypeScript with explicit types and complete error/empty/loading states.',
        '- Preserve design consistency, responsive ergonomics, and accessibility across every file edited.',
        '',
        '## Project Specification',
        body,
      ].join('\n');

    case 'claude-projects':
      return [
        '<project_instructions>',
        `  <title>${title.replace(/[<>]/g, '')}</title>`,
        `  <target>${targetLabel}</target>`,
        `  <density_mode>${modeLabel}</density_mode>`,
        '  <execution_rules>',
        '    - Treat the specification below as the single source of truth.',
        '    - Ship complete, production-ready code with zero TODO placeholders.',
        '    - Keep responses direct, concise, and aligned with the target architecture.',
        '  </execution_rules>',
        '  <specification>',
        body,
        '  </specification>',
        '</project_instructions>',
      ].join('\n');

    case 'chatgpt-custom':
      return [
        '### What would you like ChatGPT to know about this project?',
        `Project: ${title}`,
        `Target platform: ${targetLabel} (${modeLabel} spec density).`,
        payload.idea && payload.idea.trim() !== title ? `Goal: ${payload.idea.trim()}` : null,
        '',
        '### How would you like ChatGPT to respond?',
        'Follow the exact architecture, constraints, and deliverables below. Omit filler commentary, avoid placeholder code, and verify edge states:',
        '',
        body,
      ]
        .filter((line): line is string => line !== null)
        .join('\n');

    case 'ai-app-builders':
      return [
        `BUILD SPECIFICATION — ${title}`,
        `Target: ${targetLabel} | Mode: ${modeLabel}`,
        'Execution directive: Implement the complete working application in one cohesive pass. Include realistic UI states, responsive layout, clean styling, and zero placeholder TODOs.',
        '',
        '---',
        '',
        body,
      ].join('\n');
  }
}

export function buildMarkdownExport(payload: ExportPromptPayload): {
  filename: string;
  content: string;
  mimeType: string;
} {
  const title = resolveTitle(payload);
  const targetLabel = payload.target ? TARGET_LABELS[payload.target] : 'General';
  const modeLabel = payload.mode ? MODE_LABELS[payload.mode] : 'Balanced';
  const exportedAt = new Date().toISOString();

  const frontmatter: string[] = [
    '---',
    `title: "${title.replace(/"/g, '\\"')}"`,
    `target: "${targetLabel}"`,
    `mode: "${modeLabel}"`,
  ];

  if (payload.folder) {
    frontmatter.push(`collection: "${payload.folder.replace(/"/g, '\\"')}"`);
  }
  if (payload.tags && payload.tags.length > 0) {
    frontmatter.push(`tags: [${payload.tags.map((t) => `"${t.replace(/"/g, '\\"')}"`).join(', ')}]`);
  }
  if (payload.tokens) {
    frontmatter.push(`output_tokens: ${payload.tokens.output}`);
    frontmatter.push(`saved_percent: ${payload.tokens.savedPercent}`);
  }
  frontmatter.push(`exported_at: "${exportedAt}"`);
  frontmatter.push('---', '');

  const lines: string[] = [
    ...frontmatter,
    `# ${title}`,
    '',
    payload.idea && payload.idea.trim() !== title ? `> **Original idea:** ${payload.idea.trim()}\n` : '',
    '## Optimized Prompt',
    '',
    payload.prompt.trim(),
    '',
  ];

  return {
    filename: `${slugifyFilename(title)}.md`,
    content: lines.filter((l, i, arr) => !(l === '' && arr[i - 1] === '')).join('\n'),
    mimeType: 'text/markdown;charset=utf-8',
  };
}

export function buildJsonExport(payload: ExportPromptPayload): {
  filename: string;
  content: string;
  mimeType: string;
} {
  const title = resolveTitle(payload);
  const doc = {
    schema: 'promptforge.spec.v1',
    exportedAt: new Date().toISOString(),
    title,
    idea: payload.idea ?? title,
    target: payload.target ?? null,
    targetLabel: payload.target ? TARGET_LABELS[payload.target] : null,
    mode: payload.mode ?? null,
    modeLabel: payload.mode ? MODE_LABELS[payload.mode] : null,
    collection: payload.folder ?? null,
    tags: payload.tags ?? [],
    tokens: payload.tokens ?? {
      input: 0,
      output: Math.max(1, Math.ceil(payload.prompt.length / 4)),
      savedPercent: 0,
    },
    sections: parsePromptSections(payload.prompt),
    prompt: payload.prompt.trim(),
  };

  return {
    filename: `${slugifyFilename(title)}.json`,
    content: `${JSON.stringify(doc, null, 2)}\n`,
    mimeType: 'application/json;charset=utf-8',
  };
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
