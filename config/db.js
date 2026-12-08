
import { MongoClient } from "mongodb";

const client = new MongoClient(process.env.MONGO_URI);

let database;

export async function connectToMongoDB() {
  try {
    await client.connect();

    database = client.db("TaskFlow");

    console.log("Successfully connected to MongoDB!");

    return database;
  } catch (error) {
    console.error("MongoDB connection failed:", error);
    process.exit(1);
  }
}

export function getDB() {
  if (!database) {
    throw new Error("Database is not connected yet.");
  }

  return database;
}
