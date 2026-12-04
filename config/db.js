import { MongoClient } from "mongodb";

const client = new MongoClient(process.env.MONGO_URI);

export async function connectToMongoDB() {
  try {
    await client.connect();

    console.log("Successfully connected to MongoDB!");

    return client.db("TaskFlow");
  } catch (error) {
    console.error("MongoDB connection failed:", error);
    process.exit(1);
  }
}