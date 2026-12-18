import env from '../config/env.js';

export const isSearchConfigured = () => {
  if (env.searchProvider === 'serper') return Boolean(env.serperApiKey);
  return Boolean(env.tavilyApiKey);
};

export const performWebSearch = async (query, maxResults = 5) => {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) {
    return {
      configured: isSearchConfigured(),
      provider: env.searchProvider,
      query: cleanQuery,
      results: [],
      error: 'Search query cannot be empty.',
    };
  }

  if (env.searchProvider === 'serper') {
    if (!env.serperApiKey) {
      return {
        configured: false,
        provider: 'serper',
        query: cleanQuery,
        results: [],
        error: 'SERPER_API_KEY is not configured in the backend environment.',
      };
    }

    const response = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: {
        'X-API-KEY': env.serperApiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ q: cleanQuery, num: maxResults }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Serper search failed (${response.status}): ${errText}`);
    }

    const data = await response.json();
    const organic = Array.isArray(data.organic) ? data.organic.slice(0, maxResults) : [];
    return {
      configured: true,
      provider: 'serper',
      query: cleanQuery,
      results: organic.map((item) => ({
        title: item.title || 'Untitled result',
        url: item.link || '',
        snippet: item.snippet || '',
      })),
    };
  }

  if (!env.tavilyApiKey) {
    return {
      configured: false,
      provider: 'tavily',
      query: cleanQuery,
      results: [],
      error: 'TAVILY_API_KEY is not configured in the backend environment.',
    };
  }

  const response = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      api_key: env.tavilyApiKey,
      query: cleanQuery,
      max_results: maxResults,
      include_answer: false,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Tavily search failed (${response.status}): ${errText}`);
  }

  const data = await response.json();
  const items = Array.isArray(data.results) ? data.results.slice(0, maxResults) : [];
  return {
    configured: true,
    provider: 'tavily',
    query: cleanQuery,
    results: items.map((item) => ({
      title: item.title || 'Untitled result',
      url: item.url || '',
      snippet: item.content || '',
    })),
  };
};
