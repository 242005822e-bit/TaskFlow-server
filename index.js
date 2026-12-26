import express from "express";
import cors from "cors";
import "dotenv/config";
import authRoutes from "./routes/auth.js";
import taskRoutes from "./routes/tasks.js";
import notificationRoutes from "./routes/notifications.js";

import { connectToMongoDB, getDB } from "./config/db.js";

const app = express();
const port = process.env.PORT || 5000;

app.use(express.json());
app.use(cors());

app.use("/api/auth", authRoutes);
app.use("/api/tasks", taskRoutes);

// Basic server endpoint
app.get("/", (req, res) => {
  res.send("Welcome to TaskFlow server!");
});

// Database health-check endpoint
app.get("/api/health", async (req, res) => {
  try {
    const database = getDB();

    await database.command({ ping: 1 });

    res.status(200).json({
      success: true,
      message: "TaskFlow API and database are working!",
      database: "connected",
    });
  } catch (error) {
    console.error("Health check failed:", error);

    res.status(500).json({
      success: false,
      message: "Database health check failed.",
      database: "disconnected",
    });
  }
});

app.use("/api/notifications", notificationRoutes);

async function startServer() {
  await connectToMongoDB();

  app.listen(port, () => {
    console.log(`TaskFlow server listening on port ${port}...`);
  });
}

startServer();
