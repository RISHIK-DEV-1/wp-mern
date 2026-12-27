
import express from "express";
import multer from "multer";

import {
  sendMessage,
  createPoll,
  votePoll,
  sendImages,
  cancelImageUpload,
  getMessages,
  markDelivered,
  markRead,
  markConversationRead,
  getUnreadCounts,
  getChatPreviews,
  toggleReaction,
  toggleStar,
  getStarredMessages,
  deleteForMe,
  deleteForEveryone,
  forwardMessages,
} from "../controllers/messageController.js";

const router = express.Router();

/* ================= IMAGE UPLOAD CONFIG ================= */

const imageUpload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB per image
    files: 10,
  },

  fileFilter: (req, file, callback) => {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
    ];

    if (!allowedTypes.includes(file.mimetype)) {
      return callback(
        new Error("Only JPEG, PNG, WEBP and GIF images are allowed")
      );
    }

    callback(null, true);
  },
});

// Return clean JSON errors for Multer failures.
const handleImageUpload = (req, res, next) => {
  imageUpload.array("images", 10)(req, res, (error) => {
    if (error) {
      return res.status(400).json({
        message: error.message,
      });
    }

    next();
  });
};

/* ================= MESSAGE ROUTES ================= */

router.post("/", sendMessage);
router.post("/poll", createPoll);
router.post("/poll/:messageId/vote", votePoll);
router.post("/images", handleImageUpload, sendImages);
router.post("/images/cancel", cancelImageUpload);

router.get("/unread/:userId", getUnreadCounts);

router.get("/chats/:userId", getChatPreviews);

router.get("/starred/:userId", getStarredMessages);

router.put("/delivered/:messageId", markDelivered);

router.put("/read/:messageId", markRead);

router.put("/read-conversation", markConversationRead);

router.post("/react/:messageId", toggleReaction);

router.post("/star/:messageId", toggleStar);

router.post("/delete-for-me/:messageId", deleteForMe);

router.post("/delete-for-everyone/:messageId", deleteForEveryone);

router.post("/forward", forwardMessages);

/* Keep generic routes LAST */
router.get("/:senderId/:receiverId", getMessages);

export default router;

