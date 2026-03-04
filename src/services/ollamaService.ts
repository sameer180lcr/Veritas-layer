const API_BASE_URL = "http://localhost:3001/api";
const DEFAULT_MODEL = "gemma3:1b";

export interface AIProcessedResult {
  source: string;
  title: string;
  summary: string;
  keyPoints: string[];
  relevance: number;
  extractedInfo: string;
  link: string;
}

export interface CriticalActionPlan {
  summary: string;
  priority: "Low" | "Medium" | "High" | "Critical";
  riskScore: number;
  immediateActions: string[];
  nextActions: string[];
  watchouts: string[];
}

export interface MarketNewsItem {
  title: string;
  summary: string;
  link: string;
  source: string;
  publishedAt: string;
}

interface AIChatResponse {
  content: string;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export class OllamaService {
  private static async chat(prompt: string): Promise<string> {
    const response = await fetch(`${API_BASE_URL}/ai/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt,
        model: DEFAULT_MODEL,
        options: { temperature: 0.2 },
      }),
    });

    if (!response.ok) {
      throw new Error(`AI request failed: ${response.status}`);
    }

    const data = (await response.json()) as AIChatResponse;
    return data.content ?? "";
  }

  static async checkAvailability(): Promise<boolean> {
    try {
      const response = await fetch(`${API_BASE_URL}/ai/health`);
      if (!response.ok) return false;
      const data = await response.json();
      return Boolean(data?.ollamaReachable && data?.modelAvailable);
    } catch (error) {
      console.error("Ollama availability check failed:", error);
      return false;
    }
  }

  static async processDataWithAI(
    rawData: any[],
    source: string,
    userQuery: string,
    onProgress?: (status: string) => void
  ): Promise<AIProcessedResult[]> {
    try {
      const results: AIProcessedResult[] = [];
      onProgress?.("Exploring data sources...");

      for (let i = 0; i < rawData.length; i++) {
        const item = rawData[i];
        onProgress?.(`Getting info from ${source} (${i + 1}/${rawData.length})...`);

        const prompt = `
You are an AI research assistant. Use ONLY the source data below for query "${userQuery}".

SOURCE: ${source}
Title: ${item.title || item.name || "N/A"}
Summary: ${item.summary || item.description || item.snippet || "N/A"}
Link: ${item.link || item.url || "N/A"}

Return strict JSON:
{
  "summary": "short source-grounded summary",
  "keyPoints": ["point1", "point2", "point3"],
  "relevance": 0-100,
  "extractedInfo": "most relevant extracted fact"
}
        `;

        onProgress?.("Generating keywords and analyzing content...");
        const content = await this.chat(prompt);

        let aiResponse: any;
        try {
          aiResponse = JSON.parse(content);
        } catch {
          aiResponse = {
            summary: item.summary || item.description || "No summary available",
            keyPoints: ["Information extracted from source"],
            relevance: 70,
            extractedInfo: content.slice(0, 220),
          };
        }

        onProgress?.("Simplifying language for better understanding...");
        results.push({
          source,
          title: item.title || item.name || "Untitled",
          summary: aiResponse.summary || item.summary || "No summary available",
          keyPoints: Array.isArray(aiResponse.keyPoints) ? aiResponse.keyPoints.slice(0, 3) : [],
          relevance: Number(aiResponse.relevance) || 70,
          extractedInfo: aiResponse.extractedInfo || "No specific information extracted",
          link: item.link || item.url || "#",
        });
      }

      onProgress?.("Preparing final answer...");
      return results.sort((a, b) => b.relevance - a.relevance);
    } catch (error) {
      console.error("Error processing data with AI:", error);
      onProgress?.("Using fallback processing...");
      return rawData.map((item) => ({
        source,
        title: item.title || item.name || "Untitled",
        summary: item.summary || item.description || "No summary available",
        keyPoints: ["Raw data from source"],
        relevance: 50,
        extractedInfo: item.summary || item.description || "No information available",
        link: item.link || item.url || "#",
      }));
    }
  }

  static async generateIntelligentResponse(processedResults: AIProcessedResult[], userQuery: string): Promise<string> {
    if (processedResults.length === 0) {
      return "I couldn't find relevant information from the available sources.";
    }

    const contextData = processedResults
      .slice(0, 5)
      .map((result) => `Source: ${result.source}\nTitle: ${result.title}\nInfo: ${result.extractedInfo}`)
      .join("\n\n");

    const prompt = `
Query: "${userQuery}"

Context from sources:
${contextData}

Generate a concise, synthesized answer with source-aware insights.
    `;

    try {
      const content = await this.chat(prompt);
      return content;
    } catch (error) {
      console.error("Error generating intelligent response:", error);
      const topResults = processedResults.slice(0, 3);
      return `Based on available sources:\n\n${topResults
        .map((result) => `**From ${result.source}:** ${result.extractedInfo}`)
        .join("\n\n")}`;
    }
  }

  static async generateCriticalActionPlan(userQuery: string): Promise<CriticalActionPlan> {
    const prompt = `
You are an execution strategist. Build a practical critical action plan for this request:
"${userQuery}"

Return strict JSON only:
{
  "summary": "2-3 sentence executive summary",
  "priority": "Low|Medium|High|Critical",
  "riskScore": 0-100,
  "immediateActions": ["exact next action", "exact next action", "exact next action"],
  "nextActions": ["after immediate actions", "after immediate actions", "after immediate actions"],
  "watchouts": ["risk to monitor", "risk to monitor", "risk to monitor"]
}

Rules:
- Keep actions concrete, measurable, and time-bound.
- No markdown, no extra text.
    `;

    const content = await this.chat(prompt);
    try {
      const parsed = JSON.parse(content);
      return {
        summary: String(parsed.summary || "No summary generated."),
        priority: (["Low", "Medium", "High", "Critical"].includes(parsed.priority) ? parsed.priority : "High") as
          | "Low"
          | "Medium"
          | "High"
          | "Critical",
        riskScore: Math.max(0, Math.min(100, Number(parsed.riskScore) || 70)),
        immediateActions: Array.isArray(parsed.immediateActions) ? parsed.immediateActions.slice(0, 5) : [],
        nextActions: Array.isArray(parsed.nextActions) ? parsed.nextActions.slice(0, 5) : [],
        watchouts: Array.isArray(parsed.watchouts) ? parsed.watchouts.slice(0, 5) : [],
      };
    } catch {
      return {
        summary: "Generated fallback action plan because strict JSON parsing failed.",
        priority: "High",
        riskScore: 70,
        immediateActions: [
          "Define one owner and deadline for the request within 1 hour.",
          "List top three blockers and assign each to a responsible person.",
          "Create a fast validation checkpoint for today.",
        ],
        nextActions: [
          "Review checkpoint results and adjust execution scope.",
          "Document decisions and remaining risks.",
          "Schedule next review within 24 hours.",
        ],
        watchouts: ["Ambiguous ownership", "No measurable success criteria", "Delay in first validation loop"],
      };
    }
  }

  static async generateMarketNewsBrief(
    symbol: string,
    userQuery: string,
    newsItems: MarketNewsItem[]
  ): Promise<string> {
    if (newsItems.length === 0) {
      return `No recent market headlines found for **${symbol}**.`;
    }

    const context = newsItems
      .slice(0, 5)
      .map((item, idx) => `${idx + 1}. ${item.title}\nSource: ${item.source}\nSummary: ${item.summary}`)
      .join("\n\n");

    const prompt = `
You are a market assistant. User query: "${userQuery}".
Symbol: ${symbol}

Recent headlines:
${context}

Give a concise response with:
1) 3 bullet takeaways
2) Potential short-term market risk level (Low/Medium/High)
3) One sentence caution that this is not financial advice
`;

    try {
      return await this.chat(prompt);
    } catch (error) {
      console.error("Error generating market brief:", error);
      return `Recent headlines for **${symbol}** were loaded, but AI summary failed.`;
    }
  }

  static async simpleChat(userQuery: string, history: ChatTurn[] = []): Promise<string> {
    const historyText = history
      .slice(-12)
      .map((t) => `${t.role.toUpperCase()}: ${t.content}`)
      .join("\n");

    const prompt = `
You are a concise assistant. Continue the conversation naturally.

Conversation history:
${historyText || "No prior history."}

User message:
${userQuery}
`;

    try {
      return await this.chat(prompt);
    } catch (error) {
      console.error("Simple chat failed:", error);
      const priorUserTurn = [...history].reverse().find((t) => t.role === "user")?.content;
      return `Model is offline right now. Quick fallback response:\n\nYou asked: "${userQuery}"\n${
        priorUserTurn ? `Previous context: "${priorUserTurn}"\n` : ""
      }Try \`/ollama\` to verify server + model status, then run backend with \`npm run dev:full\`.`;
    }
  }

  static async summarizeConversation(history: ChatTurn[]): Promise<string> {
    const historyText = history
      .slice(-30)
      .map((t) => `${t.role.toUpperCase()}: ${t.content}`)
      .join("\n");

    const prompt = `
Summarize this conversation in:
1) Key points (3 bullets)
2) Open items (if any)
3) Next best action (1 line)

Conversation:
${historyText || "No conversation available."}
`;

    try {
      return await this.chat(prompt);
    } catch (error) {
      console.error("Conversation summary failed:", error);
      return "Unable to summarize the conversation right now.";
    }
  }
}
