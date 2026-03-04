import axios from "axios";

const GITHUB_API_BASE = "https://api.github.com";

const getAuthHeaders = () => {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    throw new Error("GITHUB_TOKEN is not configured in backend environment");
  }
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "veritas-core-agent",
  };
};

const githubRequest = async (path) => {
  try {
    const response = await axios.get(`${GITHUB_API_BASE}${path}`, {
      headers: getAuthHeaders(),
      timeout: 15000,
    });
    return response.data;
  } catch (error) {
    const status = error?.response?.status || 500;
    const rateRemaining = error?.response?.headers?.["x-ratelimit-remaining"];
    const rateReset = error?.response?.headers?.["x-ratelimit-reset"];
    const ghMessage = error?.response?.data?.message;

    const e = new Error(ghMessage || error.message || "GitHub request failed");
    e.status = status;
    e.details = {
      rateRemaining,
      rateReset,
      githubPath: path,
    };
    throw e;
  }
};

export const getRepo = async (owner, repo) => {
  if (!owner || !repo) throw new Error("owner and repo are required");
  return githubRequest(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`);
};

export const getFile = async (owner, repo, filePath) => {
  if (!owner || !repo || !filePath) throw new Error("owner, repo, and path are required");
  return githubRequest(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${filePath
      .split("/")
      .map((part) => encodeURIComponent(part))
      .join("/")}`
  );
};

export const getContents = async (owner, repo, contentPath = "") => {
  if (!owner || !repo) throw new Error("owner and repo are required");
  const encodedPath = contentPath
    ? `/${contentPath
        .split("/")
        .map((part) => encodeURIComponent(part))
        .join("/")}`
    : "";
  return githubRequest(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents${encodedPath}`);
};

export const getFileContent = async (owner, repo, filePath) => {
  const file = await getFile(owner, repo, filePath);
  if (Array.isArray(file)) {
    throw new Error("Path points to a directory, not a file");
  }
  if (file.encoding !== "base64") {
    throw new Error(`Unsupported file encoding: ${file.encoding}`);
  }

  const decoded = Buffer.from(file.content || "", "base64").toString("utf8");
  return {
    owner,
    repo,
    path: filePath,
    name: file.name,
    sha: file.sha,
    size: file.size,
    content: decoded,
    download_url: file.download_url,
    html_url: file.html_url,
  };
};
