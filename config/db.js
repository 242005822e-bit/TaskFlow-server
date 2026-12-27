
import { MongoClient } from "mongodb";

let client;
let database;
let connectionPromise;

export async function connectToMongoDB() {
  if (database) {
    return database;
  }

  if (connectionPromise) {
    return connectionPromise;
  }

  const mongoUri = process.env.MONGO_URI;

  if (!mongoUri) {
    throw new Error("MONGO_URI is not configured.");
  }

  client = new MongoClient(mongoUri);

  connectionPromise = client
    .connect()
    .then(() => {
      database = client.db("TaskFlow");

      console.log("Successfully connected to MongoDB!");

      return database;
    })
    .catch(async (error) => {
      console.error("MongoDB connection failed:", error);

      await client.close().catch(() => {});

      client = null;
      database = null;
      connectionPromise = null;

      throw error;
    });

  return connectionPromise;
}

export function getDB() {
  if (!database) {
    throw new Error("Database is not connected yet.");
  }

  return database;
}
