import { OllamaService, AIProcessedResult, CriticalActionPlan, MarketNewsItem, ChatTurn } from './ollamaService';

export type { AIProcessedResult };
export type { CriticalActionPlan };
export type { MarketNewsItem };
export type { ChatTurn };

const API_BASE_URL = 'http://localhost:3001/api';

const requestJson = async (input: RequestInfo | URL, init?: RequestInit) => {
  const response = await fetch(input, init);
  const text = await response.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message = data?.error || `Request failed: ${response.status}`;
    const error = new Error(message) as Error & { status?: number; details?: any };
    error.status = response.status;
    error.details = data?.details || null;
    throw error;
  }

  return data;
};

export interface SearchResult {
  title: string;
  summary: string;
  link: string;
  source: string;
  published?: string;
  authors?: string[];
  authorInfo?: string;
  pageId?: number;
}

export interface SearchResponse {
  papers?: SearchResult[];
  articles?: SearchResult[];
}

interface MarketNewsResponse {
  symbol: string;
  news: MarketNewsItem[];
}

export interface GithubStatusResponse {
  configured: boolean;
  timestamp: string;
}

export interface GithubRepoInfo {
  full_name: string;
  description: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  language: string | null;
  default_branch: string;
  html_url: string;
}

export interface GithubAnalyzeResponse {
  owner: string;
  repo: string;
  path: string;
  size: number;
  truncated: boolean;
  analysis: string;
}

export interface GithubAnalyzeRepoResponse {
  owner: string;
  repo: string;
  filesAnalyzed: number;
  filePaths: string[];
  analysis: string;
}

export interface ExcelSheetSummary {
  sheet: string;
  rowCount: number;
  colCount: number;
  headers: string[];
  sampleRows: (string | number | boolean | null)[][];
}

export interface ExcelAnalyzeResponse {
  fileName: string;
  mimeType: string;
  sheetCount: number;
  totalRows: number;
  maxColumns: number;
  sheetSummaries: ExcelSheetSummary[];
  analysis: string;
}

export class IntegrationService {
  // Check if Ollama is available
  static async checkAIAvailability(): Promise<boolean> {
    return await OllamaService.checkAvailability();
  }

  // ArXiv search with AI processing
  static async searchArXiv(query: string, maxResults: number = 5): Promise<AIProcessedResult[]> {
    try {
      const response = await fetch(`${API_BASE_URL}/arxiv/search?query=${encodeURIComponent(query)}&maxResults=${maxResults}`);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const data: SearchResponse = await response.json();
      const rawResults = data.papers || [];
      
      // Process with AI
      return await OllamaService.processDataWithAI(rawResults, 'ArXiv', query);
    } catch (error) {
      console.error('Error searching ArXiv:', error);
      throw error;
    }
  }

  // Google Scholar search with AI processing
  static async searchGoogleScholar(query: string, maxResults: number = 5): Promise<AIProcessedResult[]> {
    try {
      const response = await fetch(`${API_BASE_URL}/google-scholar/search?query=${encodeURIComponent(query)}&maxResults=${maxResults}`);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const data: SearchResponse = await response.json();
      const rawResults = data.papers || [];
      
      // Process with AI
      return await OllamaService.processDataWithAI(rawResults, 'Google Scholar', query);
    } catch (error) {
      console.error('Error searching Google Scholar:', error);
      throw error;
    }
  }

  // Wikipedia search with AI processing
  static async searchWikipedia(query: string, maxResults: number = 5, onProgress?: (status: string) => void): Promise<AIProcessedResult[]> {
    try {
      onProgress?.("Exploring Wikipedia data sources...");
      
      const response = await fetch(`${API_BASE_URL}/wikipedia/search`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query, maxResults }),
      });
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      onProgress?.("Getting Wikipedia articles...");
      const data = await response.json();
      const rawResults = data.articles || [];
      
      onProgress?.("Processing with AI model...");
      // Process with AI
      return await OllamaService.processDataWithAI(rawResults, 'Wikipedia', query, onProgress);
    } catch (error) {
      console.error('Error searching Wikipedia:', error);
      throw error;
    }
  }

  // Generic search based on integration type with AI processing
  static async searchByIntegration(integrationId: string, query: string, maxResults: number = 5): Promise<AIProcessedResult[]> {
    switch (integrationId) {
      case 'arxiv':
        return this.searchArXiv(query, maxResults);
      case 'google-scholar':
        return this.searchGoogleScholar(query, maxResults);
      case 'wikipedia':
        return this.searchWikipedia(query, maxResults);
      default:
        throw new Error(`Unsupported integration: ${integrationId}`);
    }
  }

  // Search across all enabled integrations and generate intelligent response
  static async searchAllIntegrations(
    integrationIds: string[], 
    query: string, 
    maxResults: number = 3,
    onProgress?: (status: string) => void
  ): Promise<string> {
    try {
      const allResults: AIProcessedResult[] = [];
      
      onProgress?.("Searching across multiple sources...");
      
      // Search all enabled integrations
      for (const integrationId of integrationIds) {
        if (['arxiv', 'google-scholar', 'wikipedia'].includes(integrationId)) {
          try {
            onProgress?.(`Searching ${integrationId}...`);
            const results = await this.searchByIntegration(integrationId, query, maxResults);
            allResults.push(...results);
          } catch (error) {
            console.error(`Error searching ${integrationId}:`, error);
          }
        }
      }
      
      onProgress?.("Generating intelligent response...");
      // Generate intelligent response
      return await OllamaService.generateIntelligentResponse(allResults, query);
    } catch (error) {
      console.error('Error in multi-integration search:', error);
      throw error;
    }
  }

  // Check if backend server is running
  static async checkHealth(): Promise<boolean> {
    try {
      const response = await fetch(`${API_BASE_URL}/health`);
      return response.ok;
    } catch (error) {
      return false;
    }
  }

  // Generate a critical action plan for high-priority requests
  static async generateCriticalActionPlan(query: string): Promise<CriticalActionPlan> {
    return OllamaService.generateCriticalActionPlan(query);
  }

  static async fetchMarketNews(symbol: string, maxResults: number = 5): Promise<MarketNewsItem[]> {
    const response = await fetch(
      `${API_BASE_URL}/markets/news?symbol=${encodeURIComponent(symbol)}&maxResults=${maxResults}`
    );
    if (!response.ok) {
      throw new Error(`Failed to fetch market news: ${response.status}`);
    }
    const data: MarketNewsResponse = await response.json();
    return data.news || [];
  }

  static async generateMarketNewsBrief(
    symbol: string,
    query: string,
    newsItems: MarketNewsItem[]
  ): Promise<string> {
    return OllamaService.generateMarketNewsBrief(symbol, query, newsItems);
  }

  static async simpleModelChat(query: string, history: ChatTurn[] = []): Promise<string> {
    return OllamaService.simpleChat(query, history);
  }

  static async summarizeConversation(history: ChatTurn[]): Promise<string> {
    return OllamaService.summarizeConversation(history);
  }

  static async checkGithubStatus(): Promise<GithubStatusResponse> {
    return requestJson(`${API_BASE_URL}/github/status`);
  }

  static async getGithubRepo(owner: string, repo: string): Promise<GithubRepoInfo> {
    return requestJson(
      `${API_BASE_URL}/github/repo?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`
    );
  }

  static async analyzeGithubFile(
    owner: string,
    repo: string,
    path: string,
    question: string
  ): Promise<GithubAnalyzeResponse> {
    return requestJson(`${API_BASE_URL}/github/analyze-file`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ owner, repo, path, question }),
    });
  }

  static async analyzeGithubRepo(
    owner: string,
    repo: string,
    question: string
  ): Promise<GithubAnalyzeRepoResponse> {
    return requestJson(`${API_BASE_URL}/github/analyze-repo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ owner, repo, question }),
    });
  }

  static async analyzeExcelFile(file: File, question: string): Promise<ExcelAnalyzeResponse> {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("question", question);
    return requestJson(`${API_BASE_URL}/excel/analyze`, {
      method: "POST",
      body: formData,
    });
  }
}
