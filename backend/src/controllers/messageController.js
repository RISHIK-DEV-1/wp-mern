
import mongoose from "mongoose";
import Message from "../models/Message.js";
import ImageUpload from "../models/ImageUpload.js";
import { ioInstance, onlineUsers } from "../config/socket.js";
import Contact from "../models/Contact.js";
import cloudinary from "../config/cloudinary.js";

/* ================= CLOUDINARY IMAGE UPLOAD ================= */

const uploadImageToCloudinary = (file) => {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: "wp-mern-chat-images",
        resource_type: "image",
        transformation: [
          {
            quality: "auto",
            fetch_format: "auto",
          },
        ],
      },
      (error, result) => {
        if (error) {
          return reject(error);
        }

        resolve(result);
      }
    );

    stream.end(file.buffer);
  });
};

/* ================= SEND TEXT MESSAGE ================= */

export const sendMessage = async (req, res) => {
  try {
    const {
      sender,
      receiver,
      text,
      replyTo,
      forwarded = false,
      forwardCount = 0,
    } = req.body;

    if (
      !sender ||
      !receiver ||
      !text?.trim()
    ) {
      return res.status(400).json({
        message: "Sender, receiver and text are required",
      });
    }

    if (
      !mongoose.isValidObjectId(sender) ||
      !mongoose.isValidObjectId(receiver)
    ) {
      return res.status(400).json({
        message: "Invalid sender or receiver",
      });
    }

    const message = await Message.create({
      sender,
      receiver,
      text,
      mediaType: "text",
      replyTo: replyTo || null,
      forwarded,
      forwardCount,
      status: "sent",
    });

    res.status(201).json(message);
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

/* ================= SEND IMAGE MESSAGES ================= */

export const sendImages = async (req, res) => {
  let uploaded = null;
  let savedMessage = null;
  let uploadRecord = null;

  try {
    const {
      sender,
      receiver,
      caption = "",
      replyTo,
      mediaGroupId,
      mediaGroupIndex,
      mediaGroupCount,
      clientUploadId,
    } = req.body;

    if (
      !sender ||
      !receiver ||
      !mongoose.isValidObjectId(sender) ||
      !mongoose.isValidObjectId(receiver)
    ) {
      return res.status(400).json({
        message: "Valid sender and receiver are required",
      });
    }

    if (
      typeof clientUploadId !== "string" ||
      !clientUploadId.trim() ||
      clientUploadId.length > 150
    ) {
      return res.status(400).json({
        message: "A valid upload ID is required",
      });
    }

    if (!req.files || req.files.length !== 1) {
      return res.status(400).json({
        message: "Upload one image per request",
      });
    }

    if (typeof caption !== "string" || caption.length > 4000) {
      return res.status(400).json({
        message: "Caption cannot exceed 4000 characters",
      });
    }

    if (replyTo && !mongoose.isValidObjectId(replyTo)) {
      return res.status(400).json({
        message: "Invalid reply message",
      });
    }

    const groupId =
      typeof mediaGroupId === "string" && mediaGroupId.trim()
        ? mediaGroupId.trim()
        : new mongoose.Types.ObjectId().toString();

    const groupIndex = Number(mediaGroupIndex ?? 0);
    const groupCount = Number(mediaGroupCount ?? 1);

    if (
      groupId.length > 100 ||
      !Number.isInteger(groupIndex) ||
      !Number.isInteger(groupCount) ||
      groupCount < 1 ||
      groupCount > 10 ||
      groupIndex < 0 ||
      groupIndex >= groupCount
    ) {
      return res.status(400).json({
        message: "Invalid image group information",
      });
    }

    // Create the upload record if it does not already exist.
    // A cancellation request may have created it first.
    try {
      uploadRecord = await ImageUpload.findOneAndUpdate(
        { clientUploadId },
        {
          $setOnInsert: {
            clientUploadId,
            sender,
            receiver,
            status: "uploading",
          },
        },
        {
          new: true,
          upsert: true,
          setDefaultsOnInsert: true,
        }
      );
    } catch (error) {
      if (error.code !== 11000) throw error;

      uploadRecord = await ImageUpload.findOne({
        clientUploadId,
      });
    }

    if (
      !uploadRecord ||
      String(uploadRecord.sender) !== String(sender) ||
      String(uploadRecord.receiver) !== String(receiver)
    ) {
      return res.status(409).json({
        message: "Invalid upload session",
      });
    }

    if (uploadRecord.status === "cancelled") {
      return res.status(409).json({
        message: "Image upload was cancelled",
      });
    }

    if (uploadRecord.status === "completed") {
      const existingMessage = uploadRecord.messageIds?.[0]
        ? await Message.findById(uploadRecord.messageIds[0])
        : null;

      if (existingMessage) {
        return res.status(200).json([existingMessage]);
      }

      return res.status(409).json({
        message: "This upload has already been completed",
      });
    }

    if (uploadRecord.status !== "uploading") {
      return res.status(409).json({
        message: "This upload cannot be started",
      });
    }

    uploaded = await uploadImageToCloudinary(req.files[0]);

    // Save the Cloudinary ID even if cancellation happened
    // while Cloudinary was processing the image.
    await ImageUpload.updateOne(
      { clientUploadId },
      {
        $addToSet: {
          cloudinaryPublicIds: uploaded.public_id,
        },
      }
    );

    // Check cancellation before creating a chat message.
    uploadRecord = await ImageUpload.findOne({
      clientUploadId,
    });

    if (!uploadRecord || uploadRecord.status === "cancelled") {
      await cloudinary.uploader.destroy(uploaded.public_id, {
        resource_type: "image",
      });

      return res.status(409).json({
        message: "Image upload was cancelled",
      });
    }

    savedMessage = await Message.create({
      sender,
      receiver,
      text: caption.trim(),
      mediaType: "image",
      mediaUrl: uploaded.secure_url,
      mediaPublicId: uploaded.public_id,
      mediaFormat: uploaded.format,
      mediaBytes: uploaded.bytes,
      mediaWidth: uploaded.width,
      mediaHeight: uploaded.height,
      mediaGroupId: groupId,
      mediaGroupIndex: groupIndex,
      mediaGroupCount: groupCount,
      replyTo: replyTo || null,
      status: "sent",
    });

    // Register the message against this upload.
    await ImageUpload.updateOne(
      { clientUploadId },
      {
        $addToSet: {
          messageIds: savedMessage._id,
        },
      }
    );

    // Cancellation may have arrived while the message was being saved.
    uploadRecord = await ImageUpload.findOne({
      clientUploadId,
    });

    if (!uploadRecord || uploadRecord.status === "cancelled") {
      await Message.deleteOne({ _id: savedMessage._id });

      await cloudinary.uploader.destroy(uploaded.public_id, {
        resource_type: "image",
      });

      return res.status(409).json({
        message: "Image upload was cancelled",
      });
    }

    // Only mark completed if cancellation has not already won.
    const completed = await ImageUpload.updateOne(
      {
        clientUploadId,
        status: "uploading",
      },
      {
        $set: {
          status: "completed",
        },
      }
    );

    if (completed.modifiedCount === 0) {
      await Message.deleteOne({ _id: savedMessage._id });

      await cloudinary.uploader.destroy(uploaded.public_id, {
        resource_type: "image",
      });

      return res.status(409).json({
        message: "Image upload was cancelled",
      });
    }

    return res.status(201).json([savedMessage]);
  } catch (error) {
    if (savedMessage?._id) {
      await Message.deleteOne({ _id: savedMessage._id }).catch(() => null);
    }

    if (uploaded?.public_id) {
      await cloudinary.uploader.destroy(uploaded.public_id, {
        resource_type: "image",
      }).catch(() => null);
    }

    if (uploadRecord?.clientUploadId) {
      await ImageUpload.updateOne(
        {
          clientUploadId: uploadRecord.clientUploadId,
          status: "uploading",
        },
        {
          $set: { status: "failed" },
        }
      ).catch(() => null);
    }

    return res.status(500).json({
      message: error.message,
    });
  }
};


/* ================= CANCEL IMAGE UPLOAD ================= */

export const cancelImageUpload = async (req, res) => {
  try {
    const { clientUploadId, sender, receiver } = req.body;

    if (
      typeof clientUploadId !== "string" ||
      !clientUploadId.trim() ||
      !mongoose.isValidObjectId(sender) ||
      !mongoose.isValidObjectId(receiver)
    ) {
      return res.status(400).json({
        message: "Valid upload ID, sender and receiver are required",
      });
    }

    let uploadRecord;

    try {
      uploadRecord = await ImageUpload.findOneAndUpdate(
        { clientUploadId },
        {
          $set: { status: "cancelled" },
          $setOnInsert: {
            clientUploadId,
            sender,
            receiver,
          },
        },
        {
          new: true,
          upsert: true,
          setDefaultsOnInsert: true,
        }
      );
    } catch (error) {
      if (error.code !== 11000) throw error;

      uploadRecord = await ImageUpload.findOneAndUpdate(
        { clientUploadId },
        { $set: { status: "cancelled" } },
        { new: true }
      );
    }

    if (
      !uploadRecord ||
      String(uploadRecord.sender) !== String(sender) ||
      String(uploadRecord.receiver) !== String(receiver)
    ) {
      return res.status(403).json({
        message: "Not allowed to cancel this upload",
      });
    }

    // Remove any message already created for this upload.
    if (uploadRecord.messageIds?.length) {
      await Message.deleteMany({
        _id: { $in: uploadRecord.messageIds },
        sender,
      });
    }

    // Remove any Cloudinary images already uploaded.
    if (uploadRecord.cloudinaryPublicIds?.length) {
      await Promise.all(
        uploadRecord.cloudinaryPublicIds.map((publicId) =>
          cloudinary.uploader.destroy(publicId, {
            resource_type: "image",
          }).catch(() => null)
        )
      );
    }

    return res.json({
      success: true,
      message: "Image upload cancelled",
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message,
    });
  }
};





/* ================= GET MESSAGES ================= */

export const getMessages = async (req, res) => {
  try {
    const { senderId, receiverId } = req.params;

    const messages = await Message.find({
      $or: [
        {
          sender: senderId,
          receiver: receiverId,
        },
        {
          sender: receiverId,
          receiver: senderId,
        },
      ],
      deletedFor: {
        $ne: senderId,
      },
    })
            .populate(
        "replyTo",
        "text sender mediaType mediaUrl mediaGroupId mediaGroupIndex mediaGroupCount deletedForEveryone"
      )
      .populate("reactions.user", "name email avatar")
      .sort({ createdAt: 1 });

    const firstUnread = messages.find(
      (msg) =>
        String(msg.sender) === String(receiverId) &&
        msg.status !== "read"
    );

    const unreadCount = messages.filter(
      (msg) =>
        String(msg.sender) === String(receiverId) &&
        msg.status !== "read"
    ).length;

    res.json({
      messages,
      unreadCount,
      firstUnreadMessageId: firstUnread?._id || null,
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

/* ================= MARK DELIVERED ================= */

export const markDelivered = async (req, res) => {
  try {
    const { messageId } = req.params;

    const message = await Message.findByIdAndUpdate(
      messageId,
      { status: "delivered" },
      { returnDocument: "after" }
    );

    if (!message) {
      return res.status(404).json({
        message: "Message not found",
      });
    }

    res.json(message);
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

/* ================= MARK READ ================= */

export const markRead = async (req, res) => {
  try {
    const { messageId } = req.params;

    const message = await Message.findByIdAndUpdate(
      messageId,
      { status: "read" },
      { returnDocument: "after" }
    );

    if (!message) {
      return res.status(404).json({
        message: "Message not found",
      });
    }

    res.json(message);
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

/* ================= MARK CONVERSATION READ ================= */

export const markConversationRead = async (req, res) => {
  try {
    const { senderId, receiverId } = req.body;

    await Message.updateMany(
      {
        sender: senderId,
        receiver: receiverId,
        status: { $ne: "read" },
      },
      {
        $set: {
          status: "read",
        },
      }
    );

    res.json({
      success: true,
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

/* ================= GET UNREAD COUNTS ================= */

export const getUnreadCounts = async (req, res) => {
  try {
    const { userId } = req.params;

    const unreadMessages = await Message.aggregate([
      {
        $match: {
          receiver: new mongoose.Types.ObjectId(userId),
          status: { $ne: "read" },
        },
      },
      {
        $group: {
          _id: "$sender",
          count: { $sum: 1 },
        },
      },
    ]);

    const counts = {};

    unreadMessages.forEach((item) => {
      counts[item._id.toString()] = item.count;
    });

    res.json(counts);
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

/* ================= GET CHAT PREVIEWS ================= */

export const getChatPreviews = async (req, res) => {
  try {
    const { userId } = req.params;

    const userContacts = await Contact.find({
      owner: userId,
    }).select("contact name");

    const contactMap = new Map(
      userContacts.map((item) => [
        String(item.contact),
        item.name?.trim() || "",
      ])
    );

    const messages = await Message.find({
      $or: [
        { sender: userId },
        { receiver: userId },
      ],
      deletedFor: {
        $ne: userId,
      },
    })
      .sort({
        createdAt: -1,
      })
      .populate(
        "sender receiver",
        "name email avatar lastSeen"
      );

    const chats = {};

    messages.forEach((message) => {
      const otherUser =
        String(message.sender._id) === String(userId)
          ? message.receiver
          : message.sender;

      const otherUserId = String(otherUser._id);

      if (!chats[otherUserId]) {
        const customName = contactMap.get(otherUserId);

        let lastMessage = message.text;

        if (message.deletedForEveryone) {
          lastMessage =
            String(message.sender._id) === String(userId)
              ? "You deleted this message"
              : "This message was deleted";
        } else if (
          message.mediaType === "image" &&
          !message.text?.trim()
        ) {
          lastMessage = "Photo";
        } else if (
          message.mediaType === "image" &&
          message.text?.trim()
        ) {
          lastMessage = message.text;
        }

        chats[otherUserId] = {
          user: {
            ...otherUser.toObject(),
            contactName: customName || otherUser.name,
            isContact: contactMap.has(otherUserId),
          },

          lastMessage,
          lastMessageType: message.mediaType || "text",
          lastMessageTime: message.createdAt,
          lastSender: String(message.sender._id),
          status: message.status,
        };
      }
    });

    res.json(Object.values(chats));
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

/* ================= TOGGLE REACTION ================= */

export const toggleReaction = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { userId, emoji } = req.body;

    if (!userId || !emoji) {
      return res.status(400).json({
        message: "userId and emoji required",
      });
    }

    const message = await Message.findById(messageId);

    if (!message) {
      return res.status(404).json({
        message: "Message not found",
      });
    }

    const existingIndex = message.reactions.findIndex(
      (r) => String(r.user) === String(userId)
    );

    if (existingIndex !== -1) {
      if (message.reactions[existingIndex].emoji === emoji) {
        message.reactions.splice(existingIndex, 1);
      } else {
        message.reactions[existingIndex].emoji = emoji;
      }
    } else {
      message.reactions.push({
        user: userId,
        emoji,
      });
    }

    await message.save();

    const updatedMessage = await Message.findById(messageId)
      .populate(
  "replyTo",
  "text sender mediaType mediaUrl mediaGroupId mediaGroupIndex mediaGroupCount deletedForEveryone"
);

    res.json(updatedMessage);
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

/* ================= TOGGLE STAR ================= */

export const toggleStar = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { userId } = req.body;

    const message = await Message.findById(messageId);

    if (!message) {
      return res.status(404).json({
        message: "Message not found",
      });
    }

    const alreadyStarred = message.starredBy.some(
      (id) => String(id) === String(userId)
    );

    if (alreadyStarred) {
      message.starredBy = message.starredBy.filter(
        (id) => String(id) !== String(userId)
      );
    } else {
      message.starredBy.push(userId);
    }

    await message.save();

    const updatedMessage = await Message.findById(messageId)
      .populate(
  "replyTo",
  "text sender mediaType mediaUrl mediaGroupId mediaGroupIndex mediaGroupCount deletedForEveryone"
);

    res.json(updatedMessage);
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

/* ================= GET STARRED MESSAGES ================= */


export const getStarredMessages = async (req, res) => {
  try {
    const { userId } = req.params;

    // Fetch messages that are actually starred by this user.
    const starredMessages = await Message.find({
      starredBy: userId,
    });

    // Find the image groups represented in the starred messages.
    const groupIds = [
      ...new Set(
        starredMessages
          .filter(
            (message) =>
              message.mediaType === "image" &&
              message.mediaGroupId
          )
          .map((message) => message.mediaGroupId)
      ),
    ];

    // Fetch the remaining images from those groups.
    // These sibling images are for display only; they are not
    // automatically considered starred.
    const siblingImages = groupIds.length
      ? await Message.find({
          mediaType: "image",
          mediaGroupId: { $in: groupIds },
          deletedFor: { $ne: userId },
        })
      : [];

    // Combine both sets without duplicates.
    const messageMap = new Map();

    [...starredMessages, ...siblingImages].forEach(
      (message) => {
        messageMap.set(String(message._id), message);
      }
    );

    const messages = [...messageMap.values()];

    // Populate the same fields used by the existing starred page.
    await Message.populate(messages, [
      {
        path: "sender",
        select: "name email avatar lastSeen",
      },
      {
        path: "receiver",
        select: "name email avatar lastSeen",
      },
      {
        path: "replyTo",
        select:
          "text sender mediaType mediaUrl mediaGroupId mediaGroupIndex mediaGroupCount deletedForEveryone",
      },
    ]);

    messages.sort(
      (a, b) =>
        new Date(b.createdAt) - new Date(a.createdAt)
    );

    res.json(messages);
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};


/* ================= DELETE FOR ME ================= */

export const deleteForMe = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { userId } = req.body;

    const message = await Message.findById(messageId);

    if (!message) {
      return res.status(404).json({
        message: "Message not found",
      });
    }

    if (
      !message.deletedFor.some(
        (id) => String(id) === String(userId)
      )
    ) {
      message.deletedFor.push(userId);
    }

    await message.save();

    res.json(message);
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

/* ================= DELETE FOR EVERYONE ================= */

export const deleteForEveryone = async (req, res) => {
  try {
    const { userId } = req.body;

    const message = await Message.findById(
      req.params.messageId
    );

    if (!message) {
      return res.status(404).json({
        message: "Message not found",
      });
    }

    if (String(message.sender) !== String(userId)) {
      return res.status(403).json({
        message: "Not allowed",
      });
    }

    const DELETE_WINDOW = 48 * 60 * 60 * 1000;

    const messageAge =
      Date.now() - new Date(message.createdAt).getTime();

    if (messageAge > DELETE_WINDOW) {
      return res.status(400).json({
        message: "Delete for everyone period expired",
      });
    }

    message.deletedForEveryone = true;

    await message.save();

    return res.json(message);
  } catch (error) {
    return res.status(500).json({
      message: error.message,
    });
  }
};

/* ================= FORWARD MESSAGE ================= */

export const forwardMessages = async (req, res) => {
  try {
    const { sender, receiver, messageIds } = req.body;

    if (
      !sender ||
      !receiver ||
      !Array.isArray(messageIds) ||
      messageIds.length === 0
    ) {
      return res.status(400).json({
        message: "Missing data",
      });
    }

    const originalMessages = await Message.find({
      _id: { $in: messageIds },
    });

    if (!originalMessages.length) {
      return res.status(404).json({
        message: "No messages found",
      });
    }

    const forwardedMessages = await Message.insertMany(
      originalMessages.map((msg) => ({
        sender,
        receiver,
        text: msg.text || "",
        mediaType: msg.mediaType || "text",
        mediaUrl: msg.mediaUrl || null,
        mediaPublicId: msg.mediaPublicId || null,
        mediaFormat: msg.mediaFormat || null,
        mediaBytes: msg.mediaBytes || null,
        mediaWidth: msg.mediaWidth || null,
        mediaHeight: msg.mediaHeight || null,
        replyTo: null,
        forwarded: true,
        forwardCount: (msg.forwardCount || 0) + 1,
        status: "sent",
      }))
    );

    const receiverSocketId = onlineUsers.get(String(receiver));
    const senderSocketId = onlineUsers.get(String(sender));

    forwardedMessages.forEach((message) => {
      if (receiverSocketId) {
        ioInstance.to(receiverSocketId).emit(
          "receiveMessage",
          message
        );
      }

      if (senderSocketId) {
        ioInstance.to(senderSocketId).emit(
          "receiveMessage",
          message
        );
      }
    });

    return res.status(201).json(forwardedMessages);
  } catch (error) {
    return res.status(500).json({
      message: error.message,
    });
  }
};

