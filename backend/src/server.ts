import app from './app.js';
import { connectDB } from './config/db.js';

const PORT = process.env.PORT || 5000;

async function startServer() {
  await connectDB();
  app.listen(PORT, () => {
    console.log(`[Server] AI Ops Copilot backend running on http://localhost:${PORT}`);
  });
}

startServer();
