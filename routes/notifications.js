
import express from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../config/db.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(authMiddleware);

// GET NOTIFICATIONS
// Supports pagination and optional unread filtering.
router.get("/", async (req, res) => {
  try {
    const database = getDB();
    const notifications = database.collection("notifications");

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(
      Math.max(parseInt(req.query.limit, 10) || 20, 1),
      50
    );

    const query = {
      userId: req.user.userId,
    };

    if (req.query.unread === "true") {
      query.isRead = false;
    }

    const [notificationList, total, unreadCount] = await Promise.all([
      notifications
        .find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),

      notifications.countDocuments(query),

      notifications.countDocuments({
        userId: req.user.userId,
        isRead: false,
      }),
    ]);

    return res.status(200).json({
      success: true,
      count: notificationList.length,
      total,
      unreadCount,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      notifications: notificationList,
    });
  } catch (error) {
    console.error("Fetching notifications error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch notifications.",
    });
  }
});

// GET UNREAD NOTIFICATION COUNT
router.get("/unread-count", async (req, res) => {
  try {
    const database = getDB();

    const unreadCount = await database
      .collection("notifications")
      .countDocuments({
        userId: req.user.userId,
        isRead: false,
      });

    return res.status(200).json({
      success: true,
      unreadCount,
    });
  } catch (error) {
    console.error("Unread notification count error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve unread notification count.",
    });
  }
});

// MARK ONE NOTIFICATION AS READ
router.patch("/:id/read", async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid notification ID.",
      });
    }

    const database = getDB();

    const result = await database.collection("notifications").updateOne(
      {
        _id: new ObjectId(id),
        userId: req.user.userId,
      },
      {
        $set: {
          isRead: true,
          readAt: new Date(),
        },
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Notification not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Notification marked as read.",
    });
  } catch (error) {
    console.error("Marking notification as read error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update notification.",
    });
  }
});

// MARK ALL NOTIFICATIONS AS READ
router.patch("/read-all", async (req, res) => {
  try {
    const database = getDB();

    const result = await database.collection("notifications").updateMany(
      {
        userId: req.user.userId,
        isRead: false,
      },
      {
        $set: {
          isRead: true,
          readAt: new Date(),
        },
      }
    );

    return res.status(200).json({
      success: true,
      message: "All notifications marked as read.",
      modifiedCount: result.modifiedCount,
    });
  } catch (error) {
    console.error("Marking all notifications as read error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update notifications.",
    });
  }
});

export default router;
