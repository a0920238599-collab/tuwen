import express from "express";
import { createServer as createViteServer } from "vite";
import cors from "cors";

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json({ limit: '50mb' }));

  // Proxy all /api/dashscope requests to https://dashscope.aliyuncs.com
  app.use('/api/dashscope', async (req, res) => {
    try {
      const targetUrl = `https://dashscope.aliyuncs.com${req.url}`;
      
      const headers: Record<string, string> = {};
      // Forward relevant headers
      if (req.headers.authorization) headers['Authorization'] = req.headers.authorization;
      if (req.headers['content-type']) headers['Content-Type'] = req.headers['content-type'] as string;
      if (req.headers['x-dashscope-async']) headers['X-DashScope-Async'] = req.headers['x-dashscope-async'] as string;

      const fetchOptions: RequestInit = {
        method: req.method,
        headers,
      };

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        fetchOptions.body = JSON.stringify(req.body);
      }

      const response = await fetch(targetUrl, fetchOptions);
      
      const responseData = await response.text();
      
      res.status(response.status).send(responseData);
    } catch (error: any) {
      console.error('Proxy Error:', error);
      res.status(500).json({ error: 'Proxy Error', message: error.message });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static('dist'));
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
