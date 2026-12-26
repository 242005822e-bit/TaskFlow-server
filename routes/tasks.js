import express from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../config/db.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(authMiddleware);

function getActorName(user) {
  return user.name || user.email || "A user";
}


async function createNotification(
  database,
  { userId, taskId, title, message, type }
) {
  if (!userId) return;

  try {
    await database.collection("notifications").insertOne({
      userId,
      taskId,
      title,
      message,
      type,
      isRead: false,
      createdAt: new Date(),
    });
  } catch (error) {
    console.error("Notification creation error:", error);
  }
}


function sameValue(field, oldValue, newValue) {
  if (field === "dueDate") {
    const oldDate = oldValue ? new Date(oldValue).toISOString() : null;
    const newDate = newValue ? new Date(newValue).toISOString() : null;
    return oldDate === newDate;
  }

  return String(oldValue ?? "") === String(newValue ?? "");
}

// CREATE TASK
router.post("/", async (req, res) => {
  try {
    const { title, description, priority, dueDate, assignedTo } = req.body;

    if (!["admin", "manager"].includes(req.user.role)) {
  return res.status(403).json({
    success: false,
    message: "Only admins and managers can create tasks.",
  });
}

    if (!title || typeof title !== "string" || !title.trim()) {
      return res.status(400).json({
        success: false,
        message: "Task title is required.",
      });
    }

    const selectedPriority = priority || "medium";

    if (!["low", "medium", "high"].includes(selectedPriority)) {
      return res.status(400).json({
        success: false,
        message: "Invalid priority.",
      });
    }

    let parsedDueDate = null;

    if (dueDate) {
      parsedDueDate = new Date(dueDate);

      if (Number.isNaN(parsedDueDate.getTime())) {
        return res.status(400).json({
          success: false,
          message: "Invalid due date.",
        });
      }
    }

    const database = getDB();
    const tasks = database.collection("tasks");

    let selectedEmployee = null;

    if (assignedTo) {
      if (!ObjectId.isValid(assignedTo)) {
        return res.status(400).json({
          success: false,
          message: "Invalid employee ID.",
        });
      }

      selectedEmployee = await database.collection("users").findOne({
        _id: new ObjectId(assignedTo),
        role: "employee",
      });

      if (!selectedEmployee) {
        return res.status(400).json({
          success: false,
          message: "Employee not found.",
        });
      }
      if (
  req.user.role === "manager" &&
  (!selectedEmployee.managerId ||
    selectedEmployee.managerId.toString() !== req.user.userId)
) {
  return res.status(403).json({
    success: false,
    message: "You can only assign tasks to your own team members.",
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
      assignedTo: selectedEmployee
        ? selectedEmployee._id.toString()
        : null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await tasks.insertOne(newTask);

    const activities = database.collection("taskActivities");

    await activities.insertOne({
      taskId: result.insertedId,
      action: "created",
      description: `${getActorName(req.user)} created this task.`,
      performedBy: req.user.userId,
      performedAt: new Date(),
    });
    
    if (
  selectedEmployee &&
  selectedEmployee._id.toString() !== req.user.userId
) {
  await createNotification(database, {
    userId: selectedEmployee._id.toString(),
    taskId: result.insertedId,
    title: "New Task Assigned",
    message: `You have been assigned "${newTask.title}".`,
    type: "task_assigned",
  });
}

    return res.status(201).json({
      success: true,
      message: "Task created successfully!",
      task: { ...newTask, _id: result.insertedId },
    });
  } catch (error) {
    console.error("Task creation error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to create task.",
    });
  }
});

// GET TASKS WITH SEARCH, FILTERS AND PAGINATION
router.get("/", async (req, res) => {
  try {
    const database = getDB();
    const tasks = database.collection("tasks");

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(
      Math.max(parseInt(req.query.limit, 10) || 10, 1),
      50
    );
    const skip = (page - 1) * limit;

    let query = {};

if (req.user.role === "employee") {
  query = { assignedTo: req.user.userId };
}

if (req.user.role === "manager") {
  const teamMembers = await database
    .collection("users")
    .find(
      {
        role: "employee",
        managerId: new ObjectId(req.user.userId),
      },
      { projection: { _id: 1 } }
    )
    .toArray();

  const teamMemberIds = teamMembers.map((member) =>
    member._id.toString()
  );

  query = {
    $or: [
      { assignedTo: { $in: teamMemberIds } },
      { createdBy: req.user.userId },
    ],
  };
}

    if (req.query.search?.trim()) {
      query.title = {
        $regex: req.query.search
          .trim()
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        $options: "i",
      };
    }

    if (["todo", "in-progress", "completed"].includes(req.query.status)) {
      query.status = req.query.status;
    }

    if (["low", "medium", "high"].includes(req.query.priority)) {
      query.priority = req.query.priority;
    }

    const [taskList, totalTasks] = await Promise.all([
  tasks
    .find(query)
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .toArray(),
  tasks.countDocuments(query),
]);

// Attach creator information to each task.
const creatorIds = [
  ...new Set(taskList.map((task) => task.createdBy).filter(Boolean)),
];

const creators = await database
  .collection("users")
  .find(
    {
      _id: {
        $in: creatorIds
          .filter((id) => ObjectId.isValid(id))
          .map((id) => new ObjectId(id)),
      },
    },
    {
      projection: {
        name: 1,
        email: 1,
      },
    }
  )
  .toArray();

const creatorMap = new Map(
  creators.map((creator) => [
    creator._id.toString(),
    {
      name: creator.name || creator.email || "Unknown user",
      email: creator.email || "",
    },
  ])
);

const tasksWithCreator = taskList.map((task) => ({
  ...task,
  creator: creatorMap.get(task.createdBy) || {
    name: "Unknown user",
    email: "",
  },
}));

    return res.status(200).json({
      success: true,
      count: taskList.length,
      totalTasks,
      currentPage: page,
      totalPages: Math.ceil(totalTasks / limit),
      tasks: tasksWithCreator,
    });
  } catch (error) {
    console.error("Fetching tasks error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch tasks.",
    });
  }
});

// GET TASK ACTIVITY HISTORY
router.get("/:id/activities", async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid task ID.",
      });
    }

    const database = getDB();
    const taskId = new ObjectId(id);

    const task = await database.collection("tasks").findOne({
      _id: taskId,
    });

    if (!task) {
      return res.status(404).json({
        success: false,
        message: "Task not found.",
      });
    }

    const isAdmin = req.user.role === "admin";
const isManager = req.user.role === "manager";
const isCreator = task.createdBy === req.user.userId;
const isAssignee = task.assignedTo === req.user.userId;

let isTeamTask = false;

if (isManager && task.assignedTo && ObjectId.isValid(task.assignedTo)) {
  const teamMember = await database.collection("users").findOne({
    _id: new ObjectId(task.assignedTo),
    role: "employee",
    managerId: new ObjectId(req.user.userId),
  });

  isTeamTask = Boolean(teamMember);
}

if (!isAdmin && !isCreator && !isAssignee && !isTeamTask) {
      return res.status(403).json({
        success: false,
        message: "Access denied.",
      });
    }

    const activities = await database
      .collection("taskActivities")
      .find({ taskId })
      .sort({ performedAt: -1 })
      .toArray();

    return res.status(200).json({
      success: true,
      count: activities.length,
      activities,
    });
  } catch (error) {
    console.error("Fetching task activities error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch task activity history.",
    });
  }
});

// UPDATE TASK
router.put("/:id", async (req, res) => {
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
    const taskId = new ObjectId(id);

    const existingTask = await tasks.findOne({ _id: taskId });

    if (!existingTask) {
      return res.status(404).json({
        success: false,
        message: "Task not found.",
      });
    }

    
const isAdmin = req.user.role === "admin";
const isManager = req.user.role === "manager";
const isCreator = existingTask.createdBy === req.user.userId;
const isAssignee = existingTask.assignedTo === req.user.userId;

let isTeamTask = false;

if (isManager && existingTask.assignedTo &&
    ObjectId.isValid(existingTask.assignedTo)) {
  const teamMember = await database.collection("users").findOne({
    _id: new ObjectId(existingTask.assignedTo),
    role: "employee",
    managerId: new ObjectId(req.user.userId),
  });

  isTeamTask = Boolean(teamMember);
}

if (!isAdmin && !isCreator && !isAssignee && !isTeamTask) {
  return res.status(403).json({
    success: false,
    message: "Access denied.",
  });
}


    const updates = {};
    const {
      title,
      description,
      priority,
      status,
      dueDate,
      assignedTo,
    } = req.body;

    if (req.user.role === "employee") {
  if (Object.keys(req.body).some((key) => key !== "status")) {
    return res.status(403).json({
      success: false,
      message: "You can only update task status.",
    });
  }
}

    if (title !== undefined) {
      if (typeof title !== "string" || !title.trim()) {
        return res.status(400).json({
          success: false,
          message: "Invalid title.",
        });
      }

      updates.title = title.trim();
    }

    if (description !== undefined) {
      updates.description = String(description).trim();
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
          message: "Invalid status.",
        });
      }

      updates.status = status;
    }

    if (dueDate !== undefined) {
      if (!dueDate) {
        updates.dueDate = null;
      } else {
        const parsedDate = new Date(dueDate);

        if (Number.isNaN(parsedDate.getTime())) {
          return res.status(400).json({
            success: false,
            message: "Invalid due date.",
          });
        }

        updates.dueDate = parsedDate;
      }
    }

    
if (assignedTo !== undefined) {
  if (!isAdmin && !isManager) {
    return res.status(403).json({
      success: false,
      message: "Only admins and managers can assign tasks.",
    });
  }

  if (!assignedTo) {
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
      return res.status(400).json({
        success: false,
        message: "Employee not found.",
      });
    }

    if (
      isManager &&
      (!employee.managerId ||
        employee.managerId.toString() !== req.user.userId)
    ) {
      return res.status(403).json({
        success: false,
        message: "You can only assign tasks to your own team members.",
      });
    }

    updates.assignedTo = employee._id.toString();
  }
}


    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid updates provided.",
      });
    }

    // Only record fields that actually changed.
    const changedFields = {};

    for (const [field, newValue] of Object.entries(updates)) {
      if (field === "updatedAt") continue;

      if (!sameValue(field, existingTask[field], newValue)) {
        changedFields[field] = {
          from: existingTask[field] ?? null,
          to: newValue ?? null,
        };
      }
    }

    // Avoid updating the task if nothing actually changed.
    if (Object.keys(changedFields).length === 0) {
      return res.status(200).json({
        success: true,
        message: "No changes were made.",
        task: existingTask,
      });
    }

    updates.updatedAt = new Date();

    await tasks.updateOne(
      { _id: taskId },
      { $set: updates }
    );

    // Build activity descriptions.
    const activities = database.collection("taskActivities");
    const actorName = getActorName(req.user);
    const newActivities = [];

    for (const [field, change] of Object.entries(changedFields)) {
      let action = "updated";
      let description = `${actorName} updated the task.`;

      if (field === "status") {
        action = "status_changed";

        const labels = {
          todo: "To Do",
          "in-progress": "In Progress",
          completed: "Completed",
        };

        description = `${actorName} changed the status from ${labels[change.from]} to ${labels[change.to]}.`;
      }

      if (field === "assignedTo") {
        action = "assignment_changed";

        const users = database.collection("users");
        let oldEmployeeName = "Unassigned";
        let newEmployeeName = "Unassigned";

        if (change.from) {
          const oldEmployee = await users.findOne({
            _id: new ObjectId(change.from),
          });

          if (oldEmployee) {
            oldEmployeeName = oldEmployee.name || oldEmployee.email;
          }
        }

        if (change.to) {
          const newEmployee = await users.findOne({
            _id: new ObjectId(change.to),
          });

          if (newEmployee) {
            newEmployeeName = newEmployee.name || newEmployee.email;
          }
        }

        description = `${actorName} changed the assignee from ${oldEmployeeName} to ${newEmployeeName}.`;
      }

      if (field === "title") {
        description = `${actorName} changed the task title.`;
      }

      if (field === "description") {
        description = `${actorName} updated the task description.`;
      }

      if (field === "priority") {
        description = `${actorName} changed the priority from ${change.from} to ${change.to}.`;
      }

      if (field === "dueDate") {
        action = "deadline_changed";

        const oldDate = change.from
          ? new Date(change.from).toLocaleDateString()
          : "No deadline";

        const newDate = change.to
          ? new Date(change.to).toLocaleDateString()
          : "No deadline";

        description = `${actorName} changed the deadline from ${oldDate} to ${newDate}.`;
      }

      newActivities.push({
        taskId,
        action,
        description,
        performedBy: req.user.userId,
        performedAt: new Date(),
      });
    }

    if (newActivities.length > 0) {
      await activities.insertMany(newActivities);
    }
    
    // Notify the newly assigned employee.
if (
  changedFields.assignedTo?.to &&
  changedFields.assignedTo.to !== req.user.userId
) {
  await createNotification(database, {
    userId: changedFields.assignedTo.to,
    taskId,
    title: "Task Assigned to You",
    message: `You have been assigned "${updates.title || existingTask.title}".`,
    type: "task_assigned",
  });
}
    
    
    // Notify the creator when another user completes the task.
    if (
      changedFields.status?.to === "completed" &&
      existingTask.createdBy !== req.user.userId
    ) {
      await createNotification(database, {
        userId: existingTask.createdBy,
        taskId,
        title: "Task Completed",
        message: `"${updates.title || existingTask.title}" has been completed.`,
        type: "task_completed",
      });
    }

    
    

    const updatedTask = await tasks.findOne({ _id: taskId });

    return res.status(200).json({
      success: true,
      message: "Task updated successfully!",
      task: updatedTask,
    });
  } catch (error) {
    console.error("Task update error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update task.",
    });
  }
});

// DELETE TASK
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
    const taskId = new ObjectId(id);

    const task = await tasks.findOne({ _id: taskId });

    if (!task) {
      return res.status(404).json({
        success: false,
        message: "Task not found.",
      });
    }

    
const isAdmin = req.user.role === "admin";
const isManager = req.user.role === "manager";
const isCreator = task.createdBy === req.user.userId;

let isTeamTask = false;

if (isManager && task.assignedTo && ObjectId.isValid(task.assignedTo)) {
  const teamMember = await database.collection("users").findOne({
    _id: new ObjectId(task.assignedTo),
    role: "employee",
    managerId: new ObjectId(req.user.userId),
  });

  isTeamTask = Boolean(teamMember);
}

if (!isAdmin && !isCreator && !isTeamTask) {
  return res.status(403).json({
    success: false,
    message: "Access denied.",
  });
}


    await tasks.deleteOne({ _id: taskId });

    return res.status(200).json({
      success: true,
      message: "Task deleted successfully!",
    });
  } catch (error) {
    console.error("Task deletion error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to delete task.",
    });
  }
});

export default router;