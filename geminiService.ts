import { Product, Sale, AIInsight, StockPrediction } from "./types";

export const getBusinessInsights = async (sales: Sale[], products: Product[]): Promise<AIInsight[]> => {
  try {
    const response = await fetch("/api/gemini/insights", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sales: sales.slice(-20), products }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Request failed with status ${response.status}`);
    }

    return Array.isArray(data.insights) ? data.insights : [];
  } catch (error) {
    console.error("AI Insight error:", error);
    return [];
  }
};

export const getStockPredictions = async (products: Product[]): Promise<StockPrediction[]> => {
  try {
    const response = await fetch("/api/gemini/predictions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ products }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Request failed with status ${response.status}`);
    }

    return Array.isArray(data.predictions) ? data.predictions : [];
  } catch (error) {
    console.error("AI Prediction error:", error);
    return [];
  }
};

export const chatWithPOS = async (query: string, sales: Sale[], products: Product[]): Promise<string | undefined> => {
  const response = await fetch("/api/gemini/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, sales, products }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "Error connecting to AI advisor. Please check your connection.");
  }

  return data.text;
};
