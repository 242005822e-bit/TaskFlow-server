
import express from "express";
import cors from "cors";
import "dotenv/config";

import authRoutes from "./routes/auth.js";
import taskRoutes from "./routes/tasks.js";
import notificationRoutes from "./routes/notifications.js";

import { connectToMongoDB, getDB } from "./config/db.js";

const app = express();

app.use(express.json());
app.use(cors());

// Connect to MongoDB before handling any requests.
app.use(async (req, res, next) => {
  try {
    await connectToMongoDB();
    next();
  } catch (error) {
    console.error("Database connection error:", error);

    res.status(500).json({
      success: false,
      message: "Could not connect to the database.",
    });
  }
});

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

app.use("/api/auth", authRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/notifications", notificationRoutes);

export default app;
