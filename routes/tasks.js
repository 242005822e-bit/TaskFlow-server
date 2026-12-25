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
    const { title, description, priority, dueDate, assignedTo } = req.body;
    const isAdmin = req.user.role === "admin";

    if (!title || typeof title !== "string" || !title.trim()) {
      return res.status(400).json({
        success: false,
        message: "Task title is required.",
      });
    }

    if (assignedTo && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: "Only admins can assign tasks.",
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
    let assignedUser = null;

    if (assignedTo) {
      if (!ObjectId.isValid(assignedTo)) {
        return res.status(400).json({
          success: false,
          message: "Invalid employee ID.",
        });
      }

      assignedUser = await database.collection("users").findOne({
        _id: new ObjectId(assignedTo),
        role: "employee",
      });

      if (!assignedUser) {
        return res.status(404).json({
          success: false,
          message: "Employee not found.",
        });
      }
    }

    const newTask = {
      title: title.trim(),
      description:
        typeof description === "string" ? description.trim() : "",
      priority: selectedPriority,
      status: "todo",
      dueDate: parsedDueDate,
      createdBy: req.user.userId,
      assignedTo: assignedUser ? assignedUser._id.toString() : null,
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
// GET TASKS
// ==========================================


router.get("/", async (req, res) => {
  try {
    const database = getDB();
    const tasks = database.collection("tasks");

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, parseInt(req.query.limit, 10) || 10)
    );

    const skip = (page - 1) * limit;

    const filter =
      req.user.role === "admin"
        ? {}
        : {
            assignedTo: req.user.userId,
          };

    const [userTasks, totalTasks] = await Promise.all([
      tasks
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),

      tasks.countDocuments(filter),
    ]);

    const totalPages = Math.ceil(totalTasks / limit);

    return res.status(200).json({
      success: true,
      count: userTasks.length,
      totalTasks,
      currentPage: page,
      totalPages,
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
    const { title, description, priority, status, dueDate, assignedTo } =
      req.body;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid task ID.",
      });
    }

    const database = getDB();
    const tasks = database.collection("tasks");

    const existingTask = await tasks.findOne({
      _id: new ObjectId(id),
    });

    if (!existingTask) {
      return res.status(404).json({
        success: false,
        message: "Task not found.",
      });
    }

    const isAdmin = req.user.role === "admin";
    const isCreator = existingTask.createdBy === req.user.userId;
    const isAssignedEmployee =
      existingTask.assignedTo === req.user.userId;

    if (!isAdmin && !isCreator && !isAssignedEmployee) {
      return res.status(403).json({
        success: false,
        message: "You are not allowed to update this task.",
      });
    }

    // Employees assigned a task can only change its status.
    if (
      !isAdmin &&
      isAssignedEmployee &&
      !isCreator &&
      Object.keys(req.body).some((key) => key !== "status")
    ) {
      return res.status(403).json({
        success: false,
        message: "Assigned employees can only update task status.",
      });
    }

    // Only admins can change task assignments.
    if (assignedTo !== undefined && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: "Only admins can change task assignments.",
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

    if (assignedTo !== undefined) {
      if (assignedTo === null || assignedTo === "") {
        updates.assignedTo = null;
      } else {
        if (!ObjectId.isValid(assignedTo)) {
          return res.status(400).json({
            success: false,
            message: "Invalid employee ID.",
          });
        }

        const employee = await database.collection("users").findOne({
          _id: new ObjectId(assignedTo),
          role: "employee",
        });

        if (!employee) {
          return res.status(404).json({
            success: false,
            message: "Employee not found.",
          });
        }

        updates.assignedTo = employee._id.toString();
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid fields provided to update.",
      });
    }

    updates.updatedAt = new Date();

    await tasks.updateOne(
      { _id: new ObjectId(id) },
      { $set: updates }
    );

    const updatedTask = await tasks.findOne({
      _id: new ObjectId(id),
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

    const existingTask = await tasks.findOne({
      _id: new ObjectId(id),
    });

    if (!existingTask) {
      return res.status(404).json({
        success: false,
        message: "Task not found.",
      });
    }

    const isAdmin = req.user.role === "admin";
    const isCreator = existingTask.createdBy === req.user.userId;

    if (!isAdmin && !isCreator) {
      return res.status(403).json({
        success: false,
        message: "You are not allowed to delete this task.",
      });
    }

    await tasks.deleteOne({
      _id: new ObjectId(id),
    });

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