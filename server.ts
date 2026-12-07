import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'PLACEHOLDER_API_KEY') {
    const err = new Error('GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets.');
    (err as Error & { statusCode?: number }).statusCode = 500;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getErrorDetails(error: unknown): { status: number; message: string } {
  const errObj = error as { status?: number; statusCode?: number; message?: string };
  const status = errObj?.statusCode || errObj?.status || 500;
  const rawMessage = errObj?.message || 'An unexpected error occurred while contacting Gemini.';

  if (status === 403 || rawMessage.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message: 'Gemini API permission denied. Please check your API key in Settings > Secrets.',
    };
  }
  if (status === 400 && rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: 400,
      message: 'Invalid Gemini API key. Please check your API key in Settings > Secrets.',
    };
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Rate limit or quota exceeded. Please try again shortly or check your API key tier in Settings > Secrets.',
    };
  }

  return { status: status >= 400 && status < 600 ? status : 500, message: rawMessage };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/gemini/insights', async (req: Request, res: Response) => {
    try {
      const { sales, products } = req.body ?? {};
      if (!Array.isArray(sales) || !Array.isArray(products)) {
        res.status(400).json({ error: 'Invalid request payload: sales and products arrays are required.' });
        return;
      }

      const ai = getAiClient();
      const prompt = `Analyze this POS data and return 3-4 key business insights as a JSON array.
  Sales: ${JSON.stringify(sales.slice(-20))}
  Inventory: ${JSON.stringify(products)}
  
  Each insight must have:
  - title (string)
  - description (string)
  - impact ('positive' | 'negative' | 'neutral')
  - recommendation (string)`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                impact: { type: Type.STRING },
                recommendation: { type: Type.STRING },
              },
              required: ['title', 'description', 'impact', 'recommendation'],
            },
          },
        },
      });

      const insights = JSON.parse((response.text ?? '[]').trim() || '[]');
      res.json({ insights });
    } catch (error) {
      console.error('AI Insight error:', error);
      const { status, message } = getErrorDetails(error);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/gemini/predictions', async (req: Request, res: Response) => {
    try {
      const { products } = req.body ?? {};
      if (!Array.isArray(products)) {
        res.status(400).json({ error: 'Invalid request payload: products array is required.' });
        return;
      }

      const ai = getAiClient();
      const prompt = `Analyze this inventory and predict low-stock issues. Return a JSON array.
  Inventory: ${JSON.stringify(products)}
  
  Include fields:
  - productId
  - productName
  - currentStock
  - predictedDaysLeft (estimate)
  - status ('critical' | 'warning' | 'safe')`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                productId: { type: Type.STRING },
                productName: { type: Type.STRING },
                currentStock: { type: Type.NUMBER },
                predictedDaysLeft: { type: Type.NUMBER },
                status: { type: Type.STRING },
              },
              required: ['productId', 'productName', 'currentStock', 'predictedDaysLeft', 'status'],
            },
          },
        },
      });

      const predictions = JSON.parse((response.text ?? '[]').trim() || '[]');
      res.json({ predictions });
    } catch (error) {
      console.error('AI Prediction error:', error);
      const { status, message } = getErrorDetails(error);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/gemini/chat', async (req: Request, res: Response) => {
    try {
      const { query, sales, products } = req.body ?? {};
      if (typeof query !== 'string' || !query.trim() || !Array.isArray(sales) || !Array.isArray(products)) {
        res.status(400).json({ error: 'Invalid request payload: query, sales, and products are required.' });
        return;
      }

      const ai = getAiClient();
      const lastSaleTimestamp = sales.length > 0 ? sales[sales.length - 1]?.timestamp || 'N/A' : 'N/A';
      const context = `Context: You are an AI business advisor for a POS system. 
  Current Products: ${JSON.stringify(products)}
  Recent Sales Summary: Total ${sales.length} transactions, Last sale: ${lastSaleTimestamp}.`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `${context}\n\nUser Question: ${query}`,
      });

      res.json({ text: response.text ?? '' });
    } catch (error) {
      console.error('AI Chat error:', error);
      const { status, message } = getErrorDetails(error);
      res.status(status).json({ error: message });
    }
  });

  const isProdMode = process.env.NODE_ENV === 'production' || process.env.npm_lifecycle_event === 'start';
  let viteLoaded = false;

  if (!isProdMode) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: false },
        appType: 'spa',
      });
      app.use(vite.middlewares);
      viteLoaded = true;
    } catch {
      viteLoaded = false;
    }
  }

  if (!viteLoaded) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
