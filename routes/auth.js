
import adminMiddleware from "../middleware/adminMiddleware.js";
import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { getDB } from "../config/db.js";
import authMiddleware from "../middleware/authMiddleware.js";
import { ObjectId } from "mongodb";
import managerMiddleware from "../middleware/managerMiddleware.js";
import cloudinary from "../config/cloudinary.js";

const router = express.Router();

// REGISTER
router.post("/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "Name, email and password are required.",
      });
    }

    const normalizedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (normalizedName.length < 2) {
      return res.status(400).json({
        success: false,
        message: "Name must contain at least 2 characters.",
      });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 8 characters long.",
      });
    }

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured.");
    }

    const database = getDB();
    const users = database.collection("users");

    const existingUser = await users.findOne({
      email: normalizedEmail,
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists.",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const newUser = {
      name: normalizedName,
      email: normalizedEmail,
      password: hashedPassword,
      role: "employee",
      avatarUrl: null,
      createdAt: new Date(),
    };

    const result = await users.insertOne(newUser);

    const token = jwt.sign(
      {
        userId: result.insertedId.toString(),
        email: newUser.email,
        role: newUser.role,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "7d",
      }
    );

    return res.status(201).json({
      success: true,
      message: "Account created successfully!",
      token,
      user: {
        id: result.insertedId,
        name: newUser.name,
        email: newUser.email,
        role: newUser.role,
        avatarUrl: newUser.avatarUrl,
      },
    });
  } catch (error) {
    console.error("Registration error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong during registration.",
    });
  }
});

// LOGIN
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const database = getDB();
    const users = database.collection("users");

    const user = await users.findOne({
      email: normalizedEmail,
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const isPasswordValid = await bcrypt.compare(
      password,
      user.password
    );

    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const token = jwt.sign(
      {
        userId: user._id.toString(),
        email: user.email,
        role: user.role,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "7d",
      }
    );

    return res.status(200).json({
      success: true,
      message: "Login successful!",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatarUrl || null,
      },
    });
  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong during login.",
    });
  }
});

// GET CURRENT AUTHENTICATED USER
router.get("/me", authMiddleware, async (req, res) => {
  try {
    const database = getDB();
    const users = database.collection("users");

    const user = await users.findOne(
      {
        _id: new ObjectId(req.user.userId),
      },
      {
        projection: {
          password: 0,
        },
      }
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User account not found.",
      });
    }

    return res.status(200).json({
      success: true,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatarUrl || null,
      },
    });
  } catch (error) {
    console.error("Current user lookup failed:", error);

    return res.status(500).json({
      success: false,
      message: "Could not retrieve user information.",
    });
  }
});

// UPDATE OWN PROFILE
router.patch("/profile", authMiddleware, async (req, res) => {
  try {
    const { name, avatarUrl } = req.body;

    const updates = {};

    if (name !== undefined) {
      if (typeof name !== "string") {
        return res.status(400).json({
          success: false,
          message: "Name must be text.",
        });
      }

      const normalizedName = name.trim();

      if (normalizedName.length < 2 || normalizedName.length > 50) {
        return res.status(400).json({
          success: false,
          message: "Name must be between 2 and 50 characters.",
        });
      }

      updates.name = normalizedName;
    }

    if (avatarUrl !== undefined) {
      if (avatarUrl !== null) {
        if (typeof avatarUrl !== "string" || avatarUrl.length > 2048) {
          return res.status(400).json({
            success: false,
            message: "Invalid avatar URL.",
          });
        }

        try {
          const parsedUrl = new URL(avatarUrl);

          if (
            parsedUrl.protocol !== "https:" ||
            parsedUrl.hostname !== "res.cloudinary.com"
          ) {
            return res.status(400).json({
              success: false,
              message: "Avatar must be a valid Cloudinary HTTPS URL.",
            });
          }
        } catch {
          return res.status(400).json({
            success: false,
            message: "Invalid avatar URL.",
          });
        }
      }

      updates.avatarUrl = avatarUrl;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: "Provide a name or avatar URL to update.",
      });
    }

    updates.updatedAt = new Date();

    const database = getDB();
    const users = database.collection("users");

    const userId = new ObjectId(req.user.userId);

    const result = await users.updateOne(
      { _id: userId },
      { $set: updates }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "User account not found.",
      });
    }

    const updatedUser = await users.findOne(
      { _id: userId },
      {
        projection: {
          password: 0,
        },
      }
    );

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      user: {
        id: updatedUser._id,
        name: updatedUser.name,
        email: updatedUser.email,
        role: updatedUser.role,
        avatarUrl: updatedUser.avatarUrl || null,
      },
    });
  } catch (error) {
    console.error("Profile update failed:", error);

    return res.status(500).json({
      success: false,
      message: "Could not update profile.",
    });
  }
});

// GENERATE SECURE CLOUDINARY AVATAR UPLOAD SIGNATURE
router.get("/avatar-signature", authMiddleware, async (req, res) => {
  try {
    const timestamp = Math.round(Date.now() / 1000);

    const folder = "taskflow/avatars";

    const signature = cloudinary.utils.api_sign_request(
      {
        timestamp,
        folder,
      },
      process.env.CLOUDINARY_API_SECRET
    );

    return res.status(200).json({
      success: true,
      signature,
      timestamp,
      apiKey: process.env.CLOUDINARY_API_KEY,
      cloudName: process.env.CLOUDINARY_CLOUD_NAME,
      folder,
    });
  } catch (error) {
    console.error("Avatar signature generation failed:", error);

    return res.status(500).json({
      success: false,
      message: "Could not prepare avatar upload.",
    });
  }
});

// GET ALL TEAM MEMBERS (ADMIN ONLY)
router.get(
  "/users",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const database = getDB();
      const users = database.collection("users");

      const teamMembers = await users
        .find(
          {},
          {
            projection: {
              password: 0,
            },
          }
        )
        .sort({ createdAt: -1 })
        .toArray();

      return res.status(200).json({
        success: true,
        count: teamMembers.length,
        users: teamMembers.map((user) => ({
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          managerId: user.managerId || null,
          createdAt: user.createdAt,
        })),
      });
    } catch (error) {
      console.error("Team members lookup failed:", error);

      return res.status(500).json({
        success: false,
        message: "Could not retrieve team members.",
      });
    }
  }
);

// UPDATE USER ROLE (ADMIN ONLY)
router.patch(
  "/users/:id/role",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { role } = req.body;

      if (!ObjectId.isValid(id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid user ID.",
        });
      }

      if (!["employee", "manager"].includes(role)) {
        return res.status(400).json({
          success: false,
          message: "Role must be employee or manager.",
        });
      }

      const database = getDB();
      const users = database.collection("users");

      const userToUpdate = await users.findOne({
        _id: new ObjectId(id),
      });

      if (!userToUpdate) {
        return res.status(404).json({
          success: false,
          message: "User not found.",
        });
      }

      if (userToUpdate.role === "manager" && role === "employee") {
        await users.updateMany(
          { managerId: new ObjectId(id) },
          {
            $set: {
              managerId: null,
              updatedAt: new Date(),
            },
          }
        );
      }

      await users.updateOne(
        { _id: new ObjectId(id) },
        {
          $set: {
            role,
            updatedAt: new Date(),
          },
        }
      );

      return res.status(200).json({
        success: true,
        message: `User role updated to ${role}.`,
      });
    } catch (error) {
      console.error("Role update failed:", error);

      return res.status(500).json({
        success: false,
        message: "Could not update user role.",
      });
    }
  }
);



// ASSIGN EMPLOYEE TO MANAGER (ADMIN ONLY...)
router.patch(
  "/users/:id/manager",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const { id } = req.params;
      const managerId = req.body.managerId ?? null;

      if (!ObjectId.isValid(id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid employee ID.",
        });
      }

      if (managerId !== null && !ObjectId.isValid(managerId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid manager ID.",
        });
      }

      const database = getDB();
      const users = database.collection("users");
      const notifications = database.collection("notifications");

      const employee = await users.findOne({
        _id: new ObjectId(id),
      });

      if (!employee) {
        return res.status(404).json({
          success: false,
          message: "Employee not found.",
        });
      }

      if (employee.role !== "employee") {
        return res.status(400).json({
          success: false,
          message: "Only employees can be assigned to a manager.",
        });
      }

      const previousManagerId = employee.managerId
        ? employee.managerId.toString()
        : null;

      const newManagerId = managerId
        ? new ObjectId(managerId).toString()
        : null;

      let newManager = null;

      if (newManagerId) {
        newManager = await users.findOne({
          _id: new ObjectId(newManagerId),
          role: "manager",
        });

        if (!newManager) {
          return res.status(404).json({
            success: false,
            message: "Manager not found.",
          });
        }
      }

      // No change: avoid duplicate notifications.
      if (previousManagerId === newManagerId) {
        return res.status(200).json({
          success: true,
          message: "Employee assignment is already up to date.",
        });
      }

      await users.updateOne(
        { _id: new ObjectId(id) },
        {
          $set: {
            managerId: newManagerId
              ? new ObjectId(newManagerId)
              : null,
            updatedAt: new Date(),
          },
        }
      );

      const now = new Date();
      const newNotifications = [];

      // Notify the previous manager when the employee leaves their team.
      if (previousManagerId) {
        newNotifications.push({
          userId: previousManagerId,
          title: "Team Member Removed",
          message: `${employee.name} has been removed from your team.`,
          type: "team_assignment_removed",
          employeeId: employee._id.toString(),
          isRead: false,
          createdAt: now,
        });
      }

      // Notify the new manager when an employee joins their team.
      if (newManagerId && newManager) {
        newNotifications.push({
          userId: newManagerId,
          title: "New Team Assignment",
          message: `${employee.name} has been assigned to you as a team member.`,
          type: "team_assignment",
          employeeId: employee._id.toString(),
          isRead: false,
          createdAt: now,
        });
      }

      // Notify the employee about the assignment change.
      if (newManagerId && newManager) {
        newNotifications.push({
          userId: employee._id.toString(),
          title: "Manager Assigned",
          message: `You have been assigned to ${newManager.name} as your manager.`,
          type: "manager_assigned",
          managerId: newManagerId,
          isRead: false,
          createdAt: now,
        });
      } else if (previousManagerId) {
        newNotifications.push({
          userId: employee._id.toString(),
          title: "Manager Assignment Removed",
          message: "You have been removed from your previous manager's team.",
          type: "manager_removed",
          isRead: false,
          managerId: previousManagerId,
          isRead: false,
          createdAt: now,
        });
      }

      if (newNotifications.length > 0) {
        await notifications.insertMany(newNotifications);
      }

      return res.status(200).json({
        success: true,
        message: newManagerId
          ? "Employee assigned to manager successfully."
          : "Employee removed from manager successfully.",
      });
    } catch (error) {
      console.error("Manager assignment failed:", error);

      return res.status(500).json({
        success: false,
        message: "Could not assign employee to manager.",
      });
    }
  }
);



// GET MANAGER'S TEAM MEMBERS
router.get(
  "/team",
  authMiddleware,
  managerMiddleware,
  async (req, res) => {
    try {
      const database = getDB();
      const users = database.collection("users");

      const teamMembers = await users
        .find(
          {
            role: "employee",
            managerId: new ObjectId(req.user.userId),
          },
          {
            projection: {
              password: 0,
            },
          }
        )
        .sort({ name: 1 })
        .toArray();

      return res.status(200).json({
        success: true,
        count: teamMembers.length,
        users: teamMembers.map((user) => ({
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          managerId: user.managerId,
          createdAt: user.createdAt,
        })),
      });
    } catch (error) {
      console.error("Manager team lookup failed:", error);

      return res.status(500).json({
        success: false,
        message: "Could not retrieve team members.",
      });
    }
  }
);



export default router;
