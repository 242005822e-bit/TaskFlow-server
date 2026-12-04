import express from "express";
import cors from "cors";
import "dotenv/config";
import { connectToMongoDB } from "./config/db.js";

const app = express();
const port = process.env.PORT || 5000;

app.use(express.json());
app.use(cors());

app.get("/", (req, res) => {
  res.send("Welcome to ResQLink server!");
});

async function startServer() {
  await connectToMongoDB();

  app.listen(port, () => {
    console.log(`ResQLink server listening on port ${port}...`);
  });
}

startServer();