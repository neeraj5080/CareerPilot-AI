const NVIDIA_CHAT_COMPLETIONS_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const DEFAULT_MODEL = 'nvidia/nemotron-3.5-bolt-e4b';
const RETIRED_DEFAULT_MODEL = 'meta/llama-3.3-70b-instruct';

export const Type = {
  OBJECT: 'OBJECT',
  STRING: 'STRING',
  ARRAY: 'ARRAY',
  BOOLEAN: 'BOOLEAN',
  INTEGER: 'INTEGER',
  NUMBER: 'NUMBER',
} as const;

export const ThinkingLevel = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
} as const;
export type ThinkingLevel = (typeof ThinkingLevel)[keyof typeof ThinkingLevel];

export interface Schema {
  type: (typeof Type)[keyof typeof Type];
  properties?: Record<string, Schema>;
  items?: Schema;
  required?: string[];
  enum?: string[];
  description?: string;
}

type CompletionOptions = {
  systemInstruction?: string;
  contents: string;
  jsonMode?: boolean;
  maxTokens?: number;
};

function getApiKey(): string {
  const apiKey = process.env.NVIDIA_API_KEY?.trim();
  if (!apiKey || apiKey === 'YOUR_NVIDIA_API_KEY') {
    throw new Error('NVIDIA_API_KEY is not configured. Add your NVIDIA API key to the project .env file.');
  }
  return apiKey;
}

export function getNvidiaModel(): string {
  const configuredModel = process.env.NVIDIA_MODEL?.trim();
  return configuredModel && configuredModel !== RETIRED_DEFAULT_MODEL
    ? configuredModel
    : DEFAULT_MODEL;
}

async function requestCompletion(options: CompletionOptions): Promise<string> {
  const apiKey = getApiKey();
  const response = await fetch(NVIDIA_CHAT_COMPLETIONS_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      model: getNvidiaModel(),
      messages: [
        ...(options.systemInstruction
          ? [{ role: 'system', content: options.systemInstruction }]
          : []),
        { role: 'user', content: options.contents },
      ],
      temperature: 0.2,
      max_tokens: options.maxTokens || 8192,
      ...(options.jsonMode ? { response_format: { type: 'json_object' } } : {}),
    }),
    signal: AbortSignal.timeout(90_000),
  });

  const payload = (await response.json().catch(() => null)) as
    | {
        choices?: Array<{ message?: { content?: string | null } }>;
        error?: { message?: string };
        detail?: string;
        message?: string;
      }
    | null;

  if (!response.ok) {
    const detail = payload?.error?.message || payload?.detail || payload?.message;
    throw new Error(
      detail
        ? `NVIDIA API request failed (${response.status}): ${detail}`
        : `NVIDIA API request failed (${response.status}).`
    );
  }

  const text = payload?.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error('NVIDIA API returned an empty response.');
  }
  return text;
}

export async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (error: unknown) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      const isTransient =
        message.includes('(429)') ||
        message.includes('(500)') ||
        message.includes('(502)') ||
        message.includes('(503)') ||
        message.includes('(504)') ||
        message.includes('timed out') ||
        message.includes('fetch failed');
      if (!isTransient || attempt === maxAttempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, 400 * Math.pow(2, attempt - 1)));
    }
  }
  throw lastError;
}

export async function generateText(options: CompletionOptions): Promise<string> {
  return withRetry(() => requestCompletion(options));
}

function toJsonSchema(schema: Schema): Record<string, unknown> {
  const jsonType: Record<Schema['type'], string> = {
    OBJECT: 'object',
    STRING: 'string',
    ARRAY: 'array',
    BOOLEAN: 'boolean',
    INTEGER: 'integer',
    NUMBER: 'number',
  };
  return {
    type: jsonType[schema.type],
    ...(schema.properties
      ? {
          properties: Object.fromEntries(
            Object.entries(schema.properties).map(([name, child]) => [name, toJsonSchema(child)])
          ),
        }
      : {}),
    ...(schema.items ? { items: toJsonSchema(schema.items) } : {}),
    ...(schema.required ? { required: schema.required } : {}),
    ...(schema.enum ? { enum: schema.enum } : {}),
    ...(schema.description ? { description: schema.description } : {}),
  };
}

export async function generateStructuredJson<T>(options: {
  systemInstruction: string;
  contents: string;
  responseSchema: Schema;
  thinkingLevel?: ThinkingLevel;
}): Promise<T> {
  void options.thinkingLevel;
  const systemInstruction = [
    options.systemInstruction,
    'Return exactly one valid JSON object. Do not use Markdown fences or include text outside the JSON.',
    `The JSON must match this JSON Schema: ${JSON.stringify(toJsonSchema(options.responseSchema))}`,
  ].join('\n\n');

  const rawText = (await generateText({
    systemInstruction,
    contents: options.contents,
    jsonMode: true,
  })).trim();

  try {
    return JSON.parse(rawText) as T;
  } catch {
    throw new Error('Failed to parse structured JSON output from NVIDIA AI.');
  }
}

export function isNvidiaApiKeyConfigured(): boolean {
  return Boolean(process.env.NVIDIA_API_KEY?.trim());
}
