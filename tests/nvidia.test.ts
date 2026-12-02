import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateText, getNvidiaModel } from '../server/nvidia.ts';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('NVIDIA provider', () => {
  it('sends chat completion requests to NVIDIA with the configured model and key', async () => {
    vi.stubEnv('NVIDIA_API_KEY', 'test-nvidia-key');
    vi.stubEnv('NVIDIA_MODEL', 'test/model');
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ message: { content: 'NVIDIA response' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      generateText({ systemInstruction: 'Use factual information.', contents: 'Hello' })
    ).resolves.toBe('NVIDIA response');

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://integrate.api.nvidia.com/v1/chat/completions');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer test-nvidia-key');
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: 'test/model',
      messages: [
        { role: 'system', content: 'Use factual information.' },
        { role: 'user', content: 'Hello' },
      ],
    });
  });

  it('fails clearly when NVIDIA_API_KEY is missing', async () => {
    vi.stubEnv('NVIDIA_API_KEY', '');
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);

    await expect(generateText({ contents: 'Hello' })).rejects.toThrow(
      'NVIDIA_API_KEY is not configured'
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses the supported default when the retired model is configured', () => {
    vi.stubEnv('NVIDIA_MODEL', 'meta/llama-3.3-70b-instruct');
    expect(getNvidiaModel()).toBe('nvidia/nemotron-3.5-bolt-e4b');
  });
});
