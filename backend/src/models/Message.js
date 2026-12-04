
import mongoose from "mongoose";

const reactionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    emoji: {
      type: String,
      required: true,
    },
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema(
  {
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    receiver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    text: {
      type: String,
      default: "",
      trim: true,
    },

    mediaType: {
      type: String,
      enum: ["text", "image"],
      default: "text",
    },

    mediaUrl: {
      type: String,
      default: null,
    },

    mediaPublicId: {
      type: String,
      default: null,
    },

    mediaFormat: {
      type: String,
      default: null,
    },

    mediaBytes: {
      type: Number,
      default: null,
    },

    mediaWidth: {
      type: Number,
      default: null,
    },

    mediaHeight: {
      type: Number,
      default: null,
    },
   
    mediaGroupId: {
  type: String,
  default: null,
  index: true,
},

mediaGroupIndex: {
  type: Number,
  default: 0,
  min: 0,
},

mediaGroupCount: {
  type: Number,
  default: 1,
  min: 1,
  max: 10,
},
    replyTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },

    status: {
      type: String,
      enum: ["sent", "delivered", "read"],
      default: "sent",
    },

    reactions: {
      type: [reactionSchema],
      default: [],
    },

    deletedForEveryone: {
      type: Boolean,
      default: false,
    },

    deletedFor: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    forwarded: {
      type: Boolean,
      default: false,
    },

    forwardCount: {
      type: Number,
      default: 0,
    },

    starredBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
  },
  {
    timestamps: true,
  }
);

// Prevent empty messages without text or media.
messageSchema.pre("validate", function () {
  if (this.mediaType === "text" && !this.text?.trim()) {
    throw new Error("Text message cannot be empty");
  }

  if (this.mediaType === "image" && !this.mediaUrl) {
    throw new Error("Image URL is required");
  }
});

export default mongoose.model("Message", messageSchema);

