export interface GithubRepoSummary {
  name: string;
  description: string;
  language: string;
  stars: number;
  updatedAt: string;
  url: string;
  topics: string[];
}

export interface GithubEvidenceResult {
  username: string;
  profileUrl: string;
  publicReposCount: number;
  detectedLanguages: string[];
  repositories: GithubRepoSummary[];
  retrievedAt: string;
}

export function extractGithubUsername(input: string): string | null {
  const trimmed = (input || '').trim();
  if (!trimmed) return null;

  if (/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (!parsed.hostname.toLowerCase().endsWith('github.com')) {
      return null;
    }
    const seg = parsed.pathname.split('/').filter(Boolean)[0];
    if (seg && /^[a-zA-Z0-9-]+$/.test(seg)) {
      return seg;
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchGithubProjectEvidence(githubInput: string): Promise<GithubEvidenceResult> {
  const username = extractGithubUsername(githubInput);
  if (!username) {
    throw new Error('Invalid GitHub username or profile URL.');
  }

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'NextRole-AI-Career-Platform',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  const userRes = await fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, {
    headers,
    signal: AbortSignal.timeout(8000),
  });

  if (userRes.status === 404) {
    throw new Error(`GitHub user "${username}" was not found.`);
  }
  if (!userRes.ok) {
    throw new Error(`GitHub API responded with status ${userRes.status}.`);
  }

  const userData = (await userRes.json()) as { html_url: string; public_repos: number };

  const reposRes = await fetch(
    `https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=updated&per_page=12`,
    {
      headers,
      signal: AbortSignal.timeout(8000),
    }
  );
  if (!reposRes.ok) {
    throw new Error(`Failed to fetch repositories for "${username}".`);
  }

  const rawRepos = (await reposRes.json()) as Array<{
    name: string;
    description: string | null;
    language: string | null;
    stargazers_count: number;
    updated_at: string;
    html_url: string;
    fork: boolean;
    topics?: string[];
  }>;

  const nonForks = rawRepos.filter((r) => !r.fork).slice(0, 10);
  const langSet = new Set<string>();

  const repositories: GithubRepoSummary[] = nonForks.map((r) => {
    if (r.language) langSet.add(r.language);
    return {
      name: r.name,
      description: r.description || '',
      language: r.language || 'Unknown',
      stars: r.stargazers_count || 0,
      updatedAt: r.updated_at,
      url: r.html_url,
      topics: Array.isArray(r.topics) ? r.topics.slice(0, 8) : [],
    };
  });

  return {
    username,
    profileUrl: userData.html_url,
    publicReposCount: userData.public_repos || repositories.length,
    detectedLanguages: Array.from(langSet),
    repositories,
    retrievedAt: new Date().toISOString(),
  };
}
