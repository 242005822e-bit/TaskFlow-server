
import express from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../config/db.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

// All task routes require authentication
router.use(authMiddleware);

// ==========================================
// CREATE TASK
// ==========================================

router.post("/", async (req, res) => {
  try {
    const { title, description, priority, dueDate } = req.body;

    if (!title || typeof title !== "string" || !title.trim()) {
      return res.status(400).json({
        success: false,
        message: "Task title is required.",
      });
    }

    const validPriorities = ["low", "medium", "high"];
    const selectedPriority = priority || "medium";

    if (!validPriorities.includes(selectedPriority)) {
      return res.status(400).json({
        success: false,
        message: "Priority must be low, medium, or high.",
      });
    }

    let parsedDueDate = null;

    if (dueDate) {
      parsedDueDate = new Date(dueDate);

      if (Number.isNaN(parsedDueDate.getTime())) {
        return res.status(400).json({
          success: false,
          message: "Please provide a valid due date.",
        });
      }
    }

    const database = getDB();
    const tasks = database.collection("tasks");

    const newTask = {
      title: title.trim(),
      description:
        typeof description === "string" ? description.trim() : "",
      priority: selectedPriority,
      status: "todo",
      dueDate: parsedDueDate,
      createdBy: req.user.userId,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await tasks.insertOne(newTask);

    return res.status(201).json({
      success: true,
      message: "Task created successfully!",
      task: {
        ...newTask,
        _id: result.insertedId,
      },
    });
  } catch (error) {
    console.error("Task creation error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while creating the task.",
    });
  }
});

// ==========================================
// GET ALL USER TASKS
// ==========================================

router.get("/", async (req, res) => {
  try {
    const database = getDB();
    const tasks = database.collection("tasks");

    const userTasks = await tasks
      .find({
        createdBy: req.user.userId,
      })
      .sort({ createdAt: -1 })
      .toArray();

    return res.status(200).json({
      success: true,
      count: userTasks.length,
      tasks: userTasks,
    });
  } catch (error) {
    console.error("Fetching tasks error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while fetching tasks.",
    });
  }
});

// ==========================================
// UPDATE TASK
// ==========================================

router.put("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { title, description, priority, status, dueDate } = req.body;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid task ID.",
      });
    }

    const updates = {};

    if (title !== undefined) {
      if (typeof title !== "string" || !title.trim()) {
        return res.status(400).json({
          success: false,
          message: "Task title cannot be empty.",
        });
      }

      updates.title = title.trim();
    }

    if (description !== undefined) {
      if (typeof description !== "string") {
        return res.status(400).json({
          success: false,
          message: "Description must be text.",
        });
      }

      updates.description = description.trim();
    }

    if (priority !== undefined) {
      if (!["low", "medium", "high"].includes(priority)) {
        return res.status(400).json({
          success: false,
          message: "Invalid priority.",
        });
      }

      updates.priority = priority;
    }

    if (status !== undefined) {
      if (!["todo", "in-progress", "completed"].includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid task status.",
        });
      }

      updates.status = status;
    }

    if (dueDate !== undefined) {
      if (dueDate === null || dueDate === "") {
        updates.dueDate = null;
      } else {
        const parsedDueDate = new Date(dueDate);

        if (Number.isNaN(parsedDueDate.getTime())) {
          return res.status(400).json({
            success: false,
            message: "Invalid due date.",
          });
        }

        updates.dueDate = parsedDueDate;
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid fields provided to update.",
      });
    }

    updates.updatedAt = new Date();

    const database = getDB();
    const tasks = database.collection("tasks");

    const result = await tasks.updateOne(
      {
        _id: new ObjectId(id),
        createdBy: req.user.userId,
      },
      {
        $set: updates,
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Task not found.",
      });
    }

    const updatedTask = await tasks.findOne({
      _id: new ObjectId(id),
      createdBy: req.user.userId,
    });

    return res.status(200).json({
      success: true,
      message: "Task updated successfully!",
      task: updatedTask,
    });
  } catch (error) {
    console.error("Task update error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while updating the task.",
    });
  }
});

// ==========================================
// DELETE TASK
// ==========================================

router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid task ID.",
      });
    }

    const database = getDB();
    const tasks = database.collection("tasks");

    const result = await tasks.deleteOne({
      _id: new ObjectId(id),
      createdBy: req.user.userId,
    });

    if (result.deletedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Task not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Task deleted successfully!",
    });
  } catch (error) {
    console.error("Task deletion error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while deleting the task.",
    });
  }
});

export default router;
